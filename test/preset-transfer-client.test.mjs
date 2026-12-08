// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installPresetImport, previewPresetImport } from '../packages/dsh-client-ui-source/ui-agent-preset/src/client/preset-transfer'
import { usePresetTransfer } from '../packages/dsh-client-ui-source/ui-agent-preset/src/client/use-preset-transfer'
import { en } from '../packages/dsh-client-ui-source/ui-agent-preset/src/client/locales'

const draft = { ok: true, agentPreset: 'writer', name: 'Writer', fileCount: 1, conflict: false, warnings: [] }
const messages = { invalidResponse: 'Invalid response', httpError: status => `HTTP ${status}` }
const file = () => new File(['archive'], 'writer.dshpreset')
const t = (key, params = {}) => en[key].replace(/\{(\w+)\}/g, (_, name) => String(params[name]))
const response = (body, status = 200) => new Response(JSON.stringify(body), { status })
let root, transfer
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(async () => {
  if (root) await act(() => root.unmount())
  root = undefined
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})
async function mount() {
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  function Probe() { transfer = usePresetTransfer(t); return null }
  await act(() => root.render(React.createElement(Probe)))
}

it('previews the original archive and installs only under a normalized requested ID', async () => {
  fetch.mockResolvedValueOnce(response(draft)).mockResolvedValueOnce(response({ ok: true, installed: true, agentPreset: 'writer-copy' }))
  const archive = file()
  expect(await previewPresetImport(archive, new AbortController().signal, messages)).toMatchObject({ agentPreset: 'writer', conflict: false })
  await installPresetImport(archive, ' WRITER-COPY ', new AbortController().signal, messages)
  expect(fetch.mock.calls[0][0]).toBe('/api/agent-preset.import')
  expect(fetch.mock.calls[1][0]).toBe('/api/agent-preset.import?agentPreset=writer-copy&install=1')
  expect(fetch.mock.calls[1][1].body).toBe(archive)
})

it.each([{ ...draft, fileCount: -1 }, { ...draft, warnings: [42] }, { ...draft, agentPreset: '../writer' }, { ok: true }])('rejects invalid preview metadata', async payload => {
  fetch.mockResolvedValue(response(payload))
  await expect(previewPresetImport(file(), new AbortController().signal, messages)).rejects.toThrow('Invalid response')
})

it('preserves the host error and rejects a success response that did not install the requested preset', async () => {
  fetch.mockResolvedValueOnce(response({ error: 'Preset ID already exists' }, 409))
    .mockResolvedValueOnce(response({ ok: true, installed: true, agentPreset: 'wrong-id' }))
  await expect(previewPresetImport(file(), new AbortController().signal, messages)).rejects.toThrow('Preset ID already exists')
  await expect(installPresetImport(file(), 'writer', new AbortController().signal, messages)).rejects.toThrow('Invalid response')
})

it('keeps a conflict for rename and publishes the restart notice only after installation completes', async () => {
  fetch.mockResolvedValueOnce(response({ ...draft, conflict: true }))
    .mockResolvedValueOnce(response({ ok: true, installed: true, agentPreset: 'writer-copy' }))
  await mount()
  await act(() => transfer.previewImport(file()))
  await act(() => transfer.confirmImport())
  expect(fetch).toHaveBeenCalledTimes(1)
  await act(() => transfer.setId('writer-copy'))
  await act(() => transfer.confirmImport())
  expect(transfer.draft).toBeNull()
  expect(transfer.notice).toBe(en.transferRestart)
})

it('ignores a late preview and aborts its replacement when the settings page unmounts', async () => {
  const first = Promise.withResolvers(), second = Promise.withResolvers()
  fetch.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
  await mount()
  let firstRequest, secondRequest
  await act(() => { firstRequest = transfer.previewImport(file()) })
  const firstSignal = fetch.mock.calls[0][1].signal
  await act(() => { secondRequest = transfer.previewImport(file()) })
  expect(firstSignal.aborted).toBe(true)
  await act(async () => { first.resolve(response(draft)); await firstRequest })
  expect(transfer.draft).toBeNull()
  const secondSignal = fetch.mock.calls[1][1].signal
  await act(() => root.unmount())
  root = undefined
  expect(secondSignal.aborted).toBe(true)
  second.resolve(response(draft))
  await secondRequest
  expect(transfer.draft).toBeNull()
})

it('keeps the import dialog open and disables cancellation while an install is pending', async () => {
  const installed = Promise.withResolvers()
  fetch.mockResolvedValueOnce(response(draft)).mockReturnValueOnce(installed.promise)
  await mount()
  await act(() => transfer.previewImport(file()))
  let request
  await act(() => { request = transfer.confirmImport() })
  await act(() => transfer.closeImport())
  expect(transfer.busy).toBe(true)
  expect(transfer.draft.agentPreset).toBe('writer')
  await act(async () => { installed.resolve(response({ ok: true, installed: true, agentPreset: 'writer' })); await request })
  expect(transfer.busy).toBe(false)
  expect(transfer.draft).toBeNull()
})
