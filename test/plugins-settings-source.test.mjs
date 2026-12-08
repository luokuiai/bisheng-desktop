// @vitest-environment jsdom
import React, { act, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { PluginsSettingsSection } from '../packages/dsh-client-ui-source/ui-settings-plugins/src/client/PluginsSettingsSection'
import { apply } from '../packages/dsh-client-ui-source/ui-settings-plugins/src/client/index'
import { en, zh } from '../packages/dsh-client-ui-source/ui-settings-plugins/src/client/locales'

let root, host
afterEach(async () => {
  if (root) await act(() => root.unmount())
  root = undefined
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})
async function render(props) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  if (!root) { host = document.body.appendChild(document.createElement('div')); root = createRoot(host) }
  await act(() => root.render(React.createElement(PluginsSettingsSection, props)))
  return host
}
function fixture(initial = [], controls) {
  let rows = initial
  const mounted = vi.fn(), unmounted = vi.fn()
  function Page({ id }) {
    const [draft, setDraft] = useState('')
    useEffect(() => { mounted(id); return () => unmounted(id) }, [id])
    return React.createElement('input', { 'data-plugin-page': id, 'aria-label': id, value: draft, onChange: event => setDraft(event.currentTarget.value) })
  }
  const renderSlot = vi.fn((name, props, options) => name === 'settings.plugins.layout' ? options.fallback
    : React.createElement(Page, { id: options.only }))
  return { mounted, unmounted, renderSlot,
    props: { t: key => en[key], controls, renderSlot, useTabs: select => select(rows) },
    updateRows: next => { rows = next },
  }
}
const rows = ['inventory', 'enterprise', 'tools'].map((id, order) => ({ id, label: id, order }))
const tabs = () => [...host.querySelectorAll('[role=tab]')]
async function key(element, value) { await act(() => element.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }))) }
async function change(input, value) {
  await act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function DesktopTabs({ label, value, items, onChange }) {
  return React.createElement(React.Fragment, null,
    React.createElement('div', { role: 'tablist', 'aria-label': label }, items.map(item => React.createElement('button', {
      key: item.id, role: 'tab', 'aria-selected': item.id === value, onClick: () => onChange(item.id),
    }, item.label))),
    items.filter(item => item.id === value || item.keepMounted).map(item => React.createElement('div', {
      key: item.id, role: 'tabpanel', hidden: item.id !== value,
    }, item.render())))
}

it('shows localized empty and single-contribution states without an unnecessary tab switcher', async () => {
  const f = fixture()
  await render(f.props)
  expect(host.textContent).toContain(en.empty)
  expect(host.querySelector('[role=tablist]')).toBeNull()
  f.updateRows([rows[0]])
  await render(f.props)
  expect(host.querySelector('[data-plugin-page]').dataset.pluginPage).toBe('inventory')
  expect(host.querySelector('[role=tablist]')).toBeNull()
  expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
})

it('supports native arrow, Home and End navigation with focus and lazy page mounting', async () => {
  const f = fixture(rows)
  await render(f.props)
  expect(f.mounted.mock.calls).toEqual([['inventory']])
  await key(tabs()[0], 'ArrowLeft')
  expect(document.activeElement).toBe(tabs()[2])
  expect(tabs()[2].getAttribute('aria-selected')).toBe('true')
  await key(tabs()[2], 'Home')
  expect(document.activeElement).toBe(tabs()[0])
  await key(tabs()[0], 'ArrowRight')
  expect(document.activeElement).toBe(tabs()[1])
  await key(tabs()[1], 'End')
  expect(document.activeElement).toBe(tabs()[2])
  expect(f.mounted.mock.calls).toEqual([['inventory'], ['tools'], ['enterprise']])
  expect(f.unmounted).not.toHaveBeenCalled()
})

it.each([false, true])('preserves drafts and shares controls across plugin contributions with Desktop tabs=%s', async desktop => {
  const controls = desktop ? { Tabs: DesktopTabs } : undefined
  const f = fixture(rows, controls)
  await render(f.props)
  await change(host.querySelector('[data-plugin-page=inventory]'), 'keep my search')
  await act(() => tabs()[1].click())
  expect(f.mounted.mock.calls).toEqual([['inventory'], ['enterprise']])
  await act(() => tabs()[0].click())
  expect(host.querySelector('[data-plugin-page=inventory]').value).toBe('keep my search')
  expect(f.unmounted).not.toHaveBeenCalled()
  for (const [name, props] of f.renderSlot.mock.calls.filter(([name]) => name === 'settings.plugins.tab')) {
    expect(name).toBe('settings.plugins.tab')
    expect(props.controls).toBe(controls)
  }
})

it('falls back to an existing tab when the active contribution disappears and releases its page', async () => {
  const f = fixture(rows)
  await render(f.props)
  await act(() => tabs()[1].click())
  f.updateRows([rows[0], rows[2]])
  await render(f.props)
  expect(tabs()[0].getAttribute('aria-selected')).toBe('true')
  expect(f.unmounted).toHaveBeenCalledWith('enterprise')
})

it('lets a layout contribution replace the chrome without double-mounting feature pages', async () => {
  const f = fixture(rows)
  const delegated = vi.fn((name, props, options) => name === 'settings.plugins.layout'
    ? React.createElement('div', { 'data-custom-layout': true }, props.items.map(item => React.createElement('section', { key: item.id }, item.render())))
    : f.renderSlot(name, props, options))
  await render({ ...f.props, renderSlot: delegated })
  expect(host.querySelector('[data-custom-layout]')).toBeTruthy()
  expect(host.querySelector('[role=tablist]')).toBeNull()
  expect(f.mounted.mock.calls).toEqual([['inventory'], ['enterprise'], ['tools']])
  expect(host.querySelectorAll('[data-plugin-page]')).toHaveLength(3)
})

it('registers the layout and tab contracts and refreshes the cached projection on ledger or locale changes', () => {
  const registrations = [], ledgerOff = vi.fn(), localeOff = vi.fn()
  let version = 0, revision = 0, label = 'Inventory'
  const ctx = {
    effect: callback => callback(),
    locale: { bind: () => key => en[key], register: vi.fn(), getSnapshot: () => ({ revision }), subscribe: vi.fn(() => localeOff) },
    slots: {
      inject: (_name, callback) => callback(), register: entry => registrations.push(entry), getVersion: () => version,
      entries: () => [{ options: { id: 'later', order: 20, label: 'Later' } }, { options: { id: 'all', order: 10, label: () => label } }],
      subscribe: vi.fn(() => ledgerOff),
    },
  }
  apply(ctx)
  expect(registrations[0]).toMatchObject({ name: 'settings.section', id: 'plugins', children: {
    'settings.plugins.layout': { kind: 'single', scope: 'root' }, 'settings.plugins.tab': { kind: 'list', scope: 'root' },
  } })
  const projection = registrations[0].inject().hooks.tabs
  const first = projection.getSnapshot()
  expect(first.map(row => row.id)).toEqual(['all', 'later'])
  expect(projection.getSnapshot()).toBe(first)
  version++
  expect(projection.getSnapshot()).not.toBe(first)
  label = '插件列表'
  revision++
  expect(projection.getSnapshot()[0].label).toBe('插件列表')
  const listener = vi.fn()
  const dispose = projection.subscribe(listener)
  expect(ctx.slots.subscribe).toHaveBeenCalledWith('settings.plugins.tab', listener)
  dispose()
  expect(ledgerOff).toHaveBeenCalledOnce()
  expect(localeOff).toHaveBeenCalledOnce()
})
