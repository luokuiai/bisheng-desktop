import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const handlers = new Map<string, Handler>()
const fetchMock = vi.fn()
const saveDialog = vi.fn()
let downloadsDir = ''

vi.mock('electron', () => ({
  app: { getPath: (name: string) => name === 'downloads' ? downloadsDir : tmpdir() },
  dialog: { showSaveDialog: (...args: unknown[]) => saveDialog(...args) },
  ipcMain: {
    handle: (channel: string, handler: Handler) => { handlers.set(channel, handler) },
    removeHandler: (channel: string) => { handlers.delete(channel) }
  },
  net: { fetch: (...args: unknown[]) => fetchMock(...args) }
}))

import { DESKTOP_IPC } from '../src/main/shell/window/ipc'
import { parseFileSaveRequest, registerFileActionHandlers } from '../packages/dtt-desktop-enterprise/desktop/file-actions'

const temporary: string[] = []
afterEach(async () => {
  handlers.clear()
  fetchMock.mockReset()
  saveDialog.mockReset()
  await Promise.all(temporary.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

const trusted = (event: unknown) => event

describe('DTT desktop file actions', () => {
  it('validates save requests before touching native resources', () => {
    expect(() => parseFileSaveRequest(null)).toThrow('Invalid file save request')
    expect(() => parseFileSaveRequest({ mode: 'print', bytes: new Uint8Array([1]) })).toThrow('Invalid file save mode')
    expect(() => parseFileSaveRequest({ mode: 'download' })).toThrow('Missing file source')
    expect(() => parseFileSaveRequest({ mode: 'download', bytes: 'text' })).toThrow('Invalid file bytes')
    expect(parseFileSaveRequest({ mode: 'saveAs', url: 'https://example.test/a.png', name: 'a.png' })).toEqual({
      mode: 'saveAs', url: 'https://example.test/a.png', name: 'a.png'
    })
  })

  it('reads cross-origin images, downloads unique files and honors the save picker', async () => {
    downloadsDir = await mkdtemp(join(tmpdir(), 'dtt-file-actions-'))
    temporary.push(downloadsDir)
    const picked = join(downloadsDir, 'picked')
    fetchMock.mockImplementation(async () => new Response(new Uint8Array([137, 80, 78, 71]), {
      headers: { 'content-type': 'image/png; charset=binary' }
    }))
    const dispose = registerFileActionHandlers({ assertTrusted: trusted as never, note: vi.fn() })
    try {
      const image = await handlers.get(DESKTOP_IPC.clipboardImageRead)!({}, 'https://cdn.example.test/generated.png')
      expect(image).toEqual({ bytes: new Uint8Array([137, 80, 78, 71]), mediaType: 'image/png' })
      expect(fetchMock).toHaveBeenCalledWith('https://cdn.example.test/generated.png', expect.objectContaining({
        credentials: 'omit', method: 'GET'
      }))

      const first = await handlers.get(DESKTOP_IPC.fileSave)!({}, {
        mode: 'download', bytes: new Uint8Array([1, 2, 3]), name: '../horse', mediaType: 'image/png'
      }) as { status: string; path: string }
      expect(first.status).toBe('saved')
      expect(first.path.startsWith(downloadsDir)).toBe(true)
      expect(await readFile(first.path)).toEqual(Buffer.from([1, 2, 3]))
      const second = await handlers.get(DESKTOP_IPC.fileSave)!({}, {
        mode: 'download', bytes: new Uint8Array([4]), name: '../horse', mediaType: 'image/png'
      }) as { status: string; path: string }
      expect(second.status).toBe('saved')
      expect(second.path).not.toBe(first.path)
      expect(second.path).toContain(' (1).png')
      expect(await readFile(second.path)).toEqual(Buffer.from([4]))

      saveDialog.mockResolvedValue({ canceled: false, filePath: picked })
      const savedAs = await handlers.get(DESKTOP_IPC.fileSave)!({}, {
        mode: 'saveAs', url: 'https://cdn.example.test/generated.png', name: 'generated', mediaType: 'image/png'
      })
      expect(savedAs).toEqual({ status: 'saved', path: picked })
      expect((await stat(picked)).isFile()).toBe(true)

      saveDialog.mockResolvedValue({ canceled: true })
      expect(await handlers.get(DESKTOP_IPC.fileSave)!({}, {
        mode: 'saveAs', bytes: new Uint8Array([1]), name: 'cancelled.png', mediaType: 'image/png'
      })).toEqual({ status: 'cancelled' })
    } finally {
      dispose()
    }
    expect(handlers.size).toBe(0)
  })

  it('rejects unsafe remote URLs before network access', async () => {
    const dispose = registerFileActionHandlers({ assertTrusted: trusted as never, note: vi.fn() })
    try {
      await expect(handlers.get(DESKTOP_IPC.clipboardImageRead)!({}, 'file:///etc/passwd')).rejects.toThrow('Unsupported file URL')
      await expect(handlers.get(DESKTOP_IPC.clipboardImageRead)!({}, 'https://user@example.test/a.png')).rejects.toThrow('Unsupported file URL')
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      dispose()
    }
  })
})
