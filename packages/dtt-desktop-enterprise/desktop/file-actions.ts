import { app, dialog, ipcMain, net, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { access, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { resolveDragFileName } from '@deepseek-ai/dsh-util-file-drag'
import { DESKTOP_IPC } from '../../../src/main/shell/window/ipc'

const MAX_FILE_BYTES = 256 * 1024 * 1024

export interface DesktopFileSaveRequest {
  readonly url?: string
  readonly bytes?: Uint8Array
  readonly name?: string
  readonly mediaType?: string
  readonly mode: 'download' | 'saveAs'
}

export interface DesktopFileActionOptions {
  assertTrusted(event: IpcMainInvokeEvent): BrowserWindow
  note?(line: string): void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function optionalText(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length > 4096) throw new Error(`Invalid ${field}.`)
  return value
}

/** Validate a renderer save request before it reaches the filesystem. */
export function parseFileSaveRequest(value: unknown): DesktopFileSaveRequest {
  if (!isRecord(value)) throw new Error('Invalid file save request.')
  const mode = value.mode
  if (mode !== 'download' && mode !== 'saveAs') throw new Error('Invalid file save mode.')
  const url = optionalText(value.url, 'file URL')
  const name = optionalText(value.name, 'file name')
  const mediaType = optionalText(value.mediaType, 'media type')
  let bytes: Uint8Array | undefined
  if (value.bytes !== undefined) {
    if (value.bytes instanceof Uint8Array) bytes = value.bytes
    else if (value.bytes instanceof ArrayBuffer) bytes = new Uint8Array(value.bytes)
    else throw new Error('Invalid file bytes.')
    if (bytes.byteLength > MAX_FILE_BYTES) throw new Error('File is too large.')
  }
  if (bytes === undefined && url === undefined) throw new Error('Missing file source.')
  return {
    mode,
    ...(url === undefined ? {} : { url }),
    ...(bytes === undefined ? {} : { bytes }),
    ...(name === undefined ? {} : { name }),
    ...(mediaType === undefined ? {} : { mediaType })
  }
}

function assertRemoteUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('Invalid file URL.')
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username !== '' || url.password !== '') {
    throw new Error('Unsupported file URL.')
  }
  return url
}

async function readRemote(url: string, mediaTypeHint?: string): Promise<{ bytes: Uint8Array; mediaType: string }> {
  const parsed = assertRemoteUrl(url)
  const response = await net.fetch(parsed.href, {
    method: 'GET',
    credentials: 'omit',
    redirect: 'follow',
    headers: { accept: 'image/*,*/*;q=0.8' }
  })
  if (!response.ok) throw new Error(`File request failed (HTTP ${String(response.status)}).`)
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > MAX_FILE_BYTES) throw new Error('File is too large.')
  const buffer = new Uint8Array(await response.arrayBuffer())
  if (buffer.byteLength > MAX_FILE_BYTES) throw new Error('File is too large.')
  const responseType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
  return {
    bytes: buffer,
    mediaType: responseType || mediaTypeHint || 'application/octet-stream'
  }
}

async function uniqueDestination(directory: string, name: string, mediaType: string): Promise<string> {
  const fileName = resolveDragFileName({ name, mediaType })
  const dot = fileName.lastIndexOf('.')
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName
  const extension = dot > 0 ? fileName.slice(dot) : ''
  for (let index = 0; index < 10_000; index += 1) {
    const candidate = join(directory, index === 0 ? fileName : `${stem} (${index})${extension}`)
    try {
      await access(candidate)
    } catch {
      return candidate
    }
  }
  throw new Error('No available download filename.')
}

/** Native file actions for the Work/chat application document. */
export function registerFileActionHandlers(options: DesktopFileActionOptions): () => void {
  const handleClipboardImage = async (event: IpcMainInvokeEvent, rawUrl: unknown): Promise<{ bytes: Uint8Array; mediaType: string }> => {
    options.assertTrusted(event)
    if (typeof rawUrl !== 'string') throw new Error('Invalid image URL.')
    try {
      return await readRemote(rawUrl)
    } catch (error) {
      const origin = (() => { try { return new URL(rawUrl).origin } catch { return 'invalid-url' } })()
      options.note?.(`[file-actions] remote image read failed: ${error instanceof Error ? error.name : 'unknown'} (${origin})`)
      throw error
    }
  }

  const handleSave = async (event: IpcMainInvokeEvent, rawRequest: unknown) => {
    const owner = options.assertTrusted(event)
    const request = parseFileSaveRequest(rawRequest)
    let bytes: Uint8Array
    let mediaType = request.mediaType ?? ''
    if (request.bytes !== undefined) {
      bytes = request.bytes
    } else {
      const fetched = await readRemote(request.url ?? '', request.mediaType)
      bytes = fetched.bytes
      mediaType = fetched.mediaType
    }
    const downloads = app.getPath('downloads')
    await mkdir(downloads, { recursive: true }).catch(() => undefined)
    if (request.mode === 'saveAs') {
      const suggested = resolveDragFileName({ name: request.name ?? 'image', mediaType })
      const result = await dialog.showSaveDialog(owner, { defaultPath: join(downloads, suggested) })
      if (result.canceled || !result.filePath) return { status: 'cancelled' as const }
      await mkdir(dirname(result.filePath), { recursive: true })
      await writeFile(result.filePath, bytes)
      return { status: 'saved' as const, path: result.filePath }
    }
    const destination = await uniqueDestination(downloads, request.name ?? 'image', mediaType)
    await mkdir(dirname(destination), { recursive: true })
    await writeFile(destination, bytes)
    return { status: 'saved' as const, path: destination }
  }

  ipcMain.handle(DESKTOP_IPC.clipboardImageRead, handleClipboardImage)
  ipcMain.handle(DESKTOP_IPC.fileSave, handleSave)
  return () => {
    ipcMain.removeHandler(DESKTOP_IPC.clipboardImageRead)
    ipcMain.removeHandler(DESKTOP_IPC.fileSave)
  }
}
