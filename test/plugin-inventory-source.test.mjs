// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { PluginInventorySettingsTab } from '../packages/dsh-client-ui-source/ui-settings-plugin-inventory/src/client/PluginInventorySettingsTab'
import { apply } from '../packages/dsh-client-ui-source/ui-settings-plugin-inventory/src/client/index'
import { en, zh } from '../packages/dsh-client-ui-source/ui-settings-plugin-inventory/src/client/locales'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  IconChevronDownOutlineRegular: () => null,
  IconSearchOutlineRegular: () => null,
  StateDot: ({ state }) => React.createElement('span', { 'data-dot': state }),
  Tag: ({ children }) => React.createElement('span', null, children),
  Menu: ({ anchor, open, items, onSelect }) => React.createElement(React.Fragment, null, anchor,
    open ? React.createElement('div', { role: 'menu' }, items.map(item => React.createElement('button', {
      key: item.id, role: 'menuitem', onClick: () => onSelect(item.id),
    }, item.label))) : null),
}))

const snapshot = {
  entries: [
    { entryId: 'failed-global', moduleName: '@fixture/failed', enabled: true, fiberPhase: 'failed' },
    { entryId: 'timer', moduleName: 'cordis:timer', enabled: true, fiberPhase: 'loading' },
    { entryId: 'shared', moduleName: '@fixture/shared', enabled: false, fiberPhase: null },
  ],
  agentPresets: [
    { id: 'standard', name: 'Standard', isDefault: true, rows: [
      { entryId: 'shared-preset', moduleName: '@fixture/shared', enabled: true, fiberPhase: 'active' },
      { entryId: 'conditional', moduleName: '@fixture/conditional', enabled: 'conditional', condition: 'platform is win32', fiberPhase: null },
    ] },
    { id: 'other', name: 'Other preset', isDefault: false, rows: [
      { entryId: 'unique', moduleName: '@fixture/unique-plugin', enabled: true, fiberPhase: null },
    ] },
  ],
}
let root, host
afterEach(async () => {
  if (root) await act(() => root.unmount())
  root = undefined
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})
function props(overrides = {}) {
  return { list: async () => snapshot, presetName: preset => preset.name ?? preset.id,
    resolveText: text => typeof text === 'string' ? text : text.en,
    t: (key, values = {}) => en[key].replace(/\{(\w+)\}/g, (_, name) => String(values[name])),
    useClientSync: select => select({ syncing: false, failures: [] }), retryClient: vi.fn(), ...overrides }
}
async function render(next) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  if (!root) {
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
  }
  await act(() => root.render(React.createElement(PluginInventorySettingsTab, next)))
  return host
}
const button = text => [...host.querySelectorAll('button')].find(element => element.textContent === text)
async function search(value) {
  await act(() => {
    const input = host.querySelector('input[type=search]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const BoardButton = ({ children, variant, size, ...rest }) => React.createElement('button', { ...rest, 'data-desktop-control': true }, children)

it.each([false, true])('shows loading and retries a host failure with Desktop controls=%s', async desktop => {
  const pending = Promise.withResolvers()
  const list = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValueOnce(snapshot)
  await render(props({ list, controls: desktop ? { Button: BoardButton } : undefined }))
  expect(host.getAttribute('aria-busy')).toBeNull()
  expect(host.firstElementChild.getAttribute('aria-busy')).toBe('true')
  expect(host.textContent).toContain(en.loading)
  await act(async () => { pending.reject(new Error('offline')) })
  expect(host.querySelector('[role=alert]').textContent).toContain(en.error)
  expect(button(en.retry).hasAttribute('data-desktop-control')).toBe(desktop)
  await act(() => button(en.retry).click())
  expect(list).toHaveBeenCalledTimes(2)
  expect(host.querySelector('input[type=search]')).toBeTruthy()
})

it('keeps client synchronization retry separate from host enablement and disables it while syncing', async () => {
  const list = vi.fn(async () => snapshot), retryClient = vi.fn()
  const state = { syncing: false, failures: [{ id: 'module-one', message: 'client failed' }] }
  const next = props({ list, retryClient, controls: { Button: BoardButton }, useClientSync: select => select(state) })
  await render(next)
  expect(host.querySelector('[data-client-sync-failure]').textContent).toContain('module-one: client failed')
  await act(() => button(en.clientSyncRetry).click())
  expect(retryClient).toHaveBeenCalledOnce()
  expect(list).toHaveBeenCalledOnce()
  state.syncing = true
  await render(next)
  expect(button(en.clientSyncRetry).disabled).toBe(true)
  expect(host.textContent).toContain(en.clientSyncing)
})

it('searches across presets, jumps to other matches and returns to the default fold state after clearing', async () => {
  await render(props({ controls: { Button: BoardButton } }))
  expect(host.querySelector('[data-plugin-scope=preset]').dataset.presetId).toBe('standard')
  expect(host.querySelectorAll('[data-plugin-scope=global] [data-plugin-module]')).toHaveLength(0)
  await search('unique-plugin')
  expect(button('Other preset').hasAttribute('data-desktop-control')).toBe(true)
  await act(() => button('Other preset').click())
  expect(host.querySelector('[data-plugin-scope=preset]').dataset.presetId).toBe('other')
  expect(host.querySelector('[data-plugin-entry=unique]')).toBeTruthy()
  await search('missing-7291')
  expect(host.textContent).toContain(en.emptySearch)
  await search('')
  expect(button(en.globalTitle).getAttribute('aria-expanded')).toBe('false')
})

it('preserves failed, conditional, loading and preset-provided states and expands original identities', async () => {
  await render(props())
  expect(host.textContent).toContain(en.conditionalTag)
  await act(() => button(en.globalTitle).click())
  const globals = host.querySelectorAll('[data-plugin-scope=global] [data-plugin-module]')
  expect(globals[0].dataset.failed).toBe('true')
  expect(host.querySelector('[data-dot=ongoing]')).toBeTruthy()
  const shared = host.querySelector('[data-plugin-entry=shared]')
  expect(shared.textContent).toContain(en.presetEnabledTag)
  await act(() => shared.querySelector('button').click())
  expect(shared.querySelector('[data-loader-entry]').textContent).toBe('shared')
  expect(shared.textContent).toContain('@fixture/shared')
  expect(shared.textContent).toContain(en.presetProvidedDetail)
  await act(() => shared.querySelector('button').click())
  expect(shared.querySelector('[data-loader-entry]')).toBeNull()
})

it('shows an empty inventory and keeps the bilingual key sets aligned', async () => {
  await render(props({ list: async () => ({ entries: [], agentPresets: [] }) }))
  expect(host.textContent).toContain(en.empty)
  expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
})

it('ignores a stale host response after a changed request and after unmounting', async () => {
  const old = Promise.withResolvers(), late = Promise.withResolvers()
  await render(props({ list: () => old.promise }))
  await render(props({ list: async () => ({ entries: [], agentPresets: [] }) }))
  await act(async () => { old.resolve(snapshot) })
  expect(host.textContent).toContain(en.empty)
  expect(host.querySelector('[data-plugin-scope=preset]')).toBeNull()
  await render(props({ list: () => late.promise }))
  await act(() => root.unmount())
  root = undefined
  await act(async () => { late.resolve(snapshot) })
  expect(host.textContent).toBe('')
})

it('registers the same lazy inventory tab and preserves remote failure diagnostics', async () => {
  const registrations = [], effects = []
  const ctx = {
    effect: callback => effects.push(callback), logger: { error: vi.fn() },
    locale: { register: vi.fn(), bind: () => key => key, resolveText: text => text },
    remote: { pluginInventory: { list: vi.fn(async () => ({ ok: false, error: { code: 'offline', message: 'host unavailable' } })) } },
    modules: { entries: { state: {}, retry: vi.fn(async () => { throw new Error('sync failed') }) } },
    slots: { inject: (_name, callback) => callback(), register: (entry, Component) => registrations.push({ entry, Component }) },
  }
  apply(ctx)
  effects.forEach(effect => effect())
  expect(ctx.locale.register).toHaveBeenCalledWith('settings.pluginInventory', { zh, en })
  expect(registrations).toHaveLength(1)
  expect(registrations[0].entry).toMatchObject({ name: 'settings.plugins.tab', id: 'all', order: 10 })
  expect(registrations[0].Component).toBe(PluginInventorySettingsTab)
  const injected = registrations[0].entry.inject()
  await expect(injected.list()).rejects.toThrow('pluginInventory.list failed: offline: host unavailable')
  await act(async () => { injected.retryClient() })
  expect(ctx.logger.error).toHaveBeenCalledWith(expect.objectContaining({ message: 'sync failed' }))
})
