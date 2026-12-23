import { ipcRenderer } from 'electron'
import { DESKTOP_IPC } from '../../../../src/main/shell/window/ipc'

export interface DeviceFileActionsBridge {
  save(request: { url: string; name?: string; mediaType?: string; mode: 'download' | 'saveAs' }): Promise<{ status: 'cancelled' } | { status: 'requested' } | { status: 'saved'; path: string }>
  readClipboardImage(url: string): Promise<{ bytes: Uint8Array; mediaType: string }>
}

async function fetchBlobBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Original file unavailable')
  return new Uint8Array(await response.arrayBuffer())
}

/** Desktop file save/clipboard adapter consumed by @deepseek-ai/dsh-client-ui-file-actions. */
export function createFileActionsBridge(): DeviceFileActionsBridge {
  const bridge: DeviceFileActionsBridge = {
    async save(request) {
      if (typeof request !== 'object' || request === null || typeof request.url !== 'string') throw new TypeError('Invalid file save request.')
      const url = request.url
      if (request.mode !== 'download' && request.mode !== 'saveAs') throw new TypeError('Invalid file save mode.')
      const payload: Record<string, unknown> = { mode: request.mode }
      if (typeof request.name === 'string' && request.name) payload.name = request.name
      if (typeof request.mediaType === 'string' && request.mediaType) payload.mediaType = request.mediaType
      if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('dsh-app:')) {
        payload.bytes = await fetchBlobBytes(url)
      } else {
        payload.url = url
      }
      return ipcRenderer.invoke(DESKTOP_IPC.fileSave, payload) as Promise<{ status: 'cancelled' } | { status: 'requested' } | { status: 'saved'; path: string }>
    },
    async readClipboardImage(url) {
      if (typeof url !== 'string') throw new TypeError('Invalid image URL.')
      return ipcRenderer.invoke(DESKTOP_IPC.clipboardImageRead, url) as Promise<{ bytes: Uint8Array; mediaType: string }>
    }
  }
  return Object.freeze(bridge)
}
