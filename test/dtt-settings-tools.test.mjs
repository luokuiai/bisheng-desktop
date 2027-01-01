// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SettingsTools } from '../packages/dtt-desktop-ui/workspace/components/application/desktop-settings/settings-tools'

let host, root
const t = key => key
const mount = (load, key) => act(async () => root.render(React.createElement(SettingsTools, { key, load, t })))
const refresh = () => act(async () => host.querySelector('button').click())

beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.body.appendChild(document.createElement('main'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

it('shows actual tools and removes prior grants on a failed refresh, then retries', async () => {
  const load = vi.fn().mockResolvedValueOnce([{ name: 'one', label: 'Granted', description: 'Search' }])
    .mockRejectedValueOnce(new Error('untrusted internal error')).mockResolvedValueOnce([])
  await mount(load, 'a')
  expect(load).toHaveBeenCalledWith(false, expect.any(AbortSignal))
  expect(host.textContent).toContain('Granted')
  await refresh()
  expect(load).toHaveBeenLastCalledWith(true, expect.any(AbortSignal))
  expect(host.querySelector('[role=alert]').textContent).toBe('toolFailed')
  expect(host.textContent).not.toMatch(/Granted|untrusted/)
  await refresh()
  expect(host.querySelector('[role=status]').textContent).toBe('toolEmpty')
})

it('ignores late results after switching accounts', async () => {
  let release
  const pending = new Promise(resolve => { release = resolve })
  const load = vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce([])
  await mount(load, 'a')
  expect(host.querySelector('button').disabled).toBe(true)
  await mount(load, 'b')
  expect(load.mock.calls[0][1].aborted).toBe(true)
  await act(async () => release([{ name: 'old', label: 'Previous tenant' }]))
  expect(host.textContent).not.toContain('Previous tenant')
  expect(host.querySelector('[role=status]').textContent).toBe('toolEmpty')
})
