import { expect, it, vi } from 'vitest'
import { retryUpdateDownload } from '../src/main/update/download-retry'

function context() {
  return { cancelled: vi.fn(() => false), closeConnections: vi.fn(async () => {}), retrying: vi.fn() }
}

it.each(['net::ERR_HTTP2_PROTOCOL_ERROR', 'net::ERR_CONNECTION_RESET'])('reconnects once after %s and returns only the successful download', async message => {
  const events: string[] = []
  const state = context()
  state.closeConnections.mockImplementation(async () => { events.push('close') })
  const download = vi.fn(async (retry: boolean) => {
    events.push(retry ? 'retry' : 'initial')
    if (!retry) throw new Error(message)
    return ['verified-installer.exe']
  })
  await expect(retryUpdateDownload(download, state)).resolves.toEqual(['verified-installer.exe'])
  expect(events).toEqual(['initial', 'close', 'retry'])
  expect(state.retrying).toHaveBeenCalledOnce()
})

it.each(['ERR_CHECKSUM_MISMATCH', 'ERR_UPDATER_INVALID_SIGNATURE', 'HTTP 403', 'cancelled'])('does not retry %s failures', async message => {
  const state = context()
  const failure = new Error(message)
  const download = vi.fn(async () => { throw failure })
  await expect(retryUpdateDownload(download, state)).rejects.toBe(failure)
  expect(download).toHaveBeenCalledOnce()
  expect(state.closeConnections).not.toHaveBeenCalled()
})

it('returns the final transport failure after one retry', async () => {
  const state = context()
  const first = new Error('net::ERR_HTTP2_PROTOCOL_ERROR')
  const last = new Error('net::ERR_HTTP2_PROTOCOL_ERROR')
  const download = vi.fn<() => Promise<string[]>>().mockRejectedValueOnce(first).mockRejectedValueOnce(last)
  await expect(retryUpdateDownload(download, state)).rejects.toBe(last)
  expect(download).toHaveBeenCalledTimes(2)
  expect(state.closeConnections).toHaveBeenCalledOnce()
})

it('does not retry a cancelled transfer or a cancellation while reconnecting', async () => {
  for (const beforeReset of [true, false]) {
    const state = context()
    let cancelled = beforeReset
    state.cancelled.mockImplementation(() => cancelled)
    state.closeConnections.mockImplementation(async () => { cancelled = true })
    const failure = new Error('net::ERR_HTTP2_PROTOCOL_ERROR')
    const download = vi.fn(async () => { throw failure })
    await expect(retryUpdateDownload(download, state)).rejects.toBe(failure)
    expect(download).toHaveBeenCalledOnce()
    expect(state.closeConnections).toHaveBeenCalledTimes(beforeReset ? 0 : 1)
    expect(state.retrying).not.toHaveBeenCalled()
  }
})
