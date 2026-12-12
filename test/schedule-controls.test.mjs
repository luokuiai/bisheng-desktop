// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import React, { act } from 'react'
import * as ReactDOM from 'react-dom'
import { createRoot } from 'react-dom/client'
import * as jsxRuntime from 'react/jsx-runtime'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { settingsControls } from '../packages/dsh-desktop-client-ui/workspace/settings-controls'

const source = await readFile('node_modules/@deepseek-ai/dsh-client-ui-schedule/lib/client.js', 'utf8')
const { createElement: element } = React
const primitives = new Proxy({
  Button: ({ variant, size, icon, children, ...props }) => element('button', { ...props, 'data-harness-button': '' }, icon, children),
  Input: ({ icon, ...props }) => element('input', props)
}, { get: (entries, name) => entries[name] ?? (() => null) })
const storeStub = {
  defineStore: () => ({ create: () => ({}), getSnapshot: () => ({}), subscribe: () => () => {} }),
  createSnapshotStore: initial => ({ getSnapshot: () => initial, subscribe: () => () => {}, set() {} })
}
const modules = { react: React, 'react-dom': ReactDOM, 'react/jsx-runtime': jsxRuntime, '@deepseek-ai/dsh-client-store': storeStub, '@deepseek-ai/dsh-client-ui-primitives': primitives, '@deepseek-ai/dsh-client-ui-primitives/client': primitives }
let panel, container, root, startSession

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  startSession = vi.fn()
  const loader = { load({ factory }) {
    factory(id => modules[id]).apply({
      effect() {},
      locale: { bind: () => key => key, register() {} },
      sidebarRightTabs: { register() {} },
      remoteAccess: { whenAccess: (_cap, fn) => { const r = fn(); if (r && typeof r[Symbol.iterator] === 'function') for (const _ of r) {} return () => {} } },
      uiWorkspace: { startSession },
      uiConversation: { events: { register() {} } },
      slots: {
        inject(name, register) { if (name === 'main') { const r = register(); if (r && typeof r[Symbol.iterator] === 'function') for (const _ of r) {} } },
        register(options, component) { if (options.name === 'main') panel = { options, component } }
      }
    })
  } }
  runInNewContext(source, { document, window: { __ModuleLoader__: loader }, setInterval, clearInterval })
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

async function mount({ board = true, status = 'ready' } = {}) {
  const onRetry = vi.fn()
  const snapshot = { status, records: [], deleting: [] }
  await act(async () => root.render(element(panel.component, {
    ...panel.options.inject(), t: key => key,
    useStore: select => select({ view: { kind: 'list' }, tab: 'all', filters: {}, search: '' }),
    actions: { setView() {}, setTab() {}, setFilters() {}, setSearch() {} },
    useCatalog: select => select(snapshot), onRetry,
    renderSlot(name, props, options) {
      if (name === 'schedule.controls') return board ? props.render(settingsControls) : options.fallback
      return options?.fallback ?? null
    }
  })))
  return { onRetry }
}

function button(label) {
  return [...container.querySelectorAll('button')].find(node => node.textContent.trim() === label || node.getAttribute('aria-label') === label)
}

it('uses Board UI for both creation actions and keeps the creation callback', async () => {
  await mount()
  expect(panel.options.key).toBe('schedules')
  expect(panel.options.children['schedule.controls']).toEqual({ kind: 'single', scope: 'root' })
  const header = button('new.action')
  const empty = button('empty.action')
  expect(header.classList.contains('bg-button-primary')).toBe(true)
  expect(empty.closest('.dshSettingsControl')).not.toBeNull()
  expect(empty.hasAttribute('data-harness-button')).toBe(false)
  await act(async () => { header.click() })
  expect(startSession).toHaveBeenCalledTimes(1)
})

it('renders one segmented status group and updates the filter without clearing the search', async () => {
  await mount()
  const group = container.querySelector('.dshScheduleStatusFilter')
  expect(group.getAttribute('aria-label')).toBe('statusFilter.label')
  expect([...group.querySelectorAll('button')].map(node => node.textContent)).toEqual(['status.active', 'status.paused', 'status.ended', 'statusFilter.all'])
  expect(button('status.active').getAttribute('aria-checked')).toBe('true')
  const query = container.querySelector('input[type="search"]')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(query, 'test')
    query.dispatchEvent(new Event('input', { bubbles: true }))
  })
  for (const label of ['status.paused', 'status.ended', 'statusFilter.all', 'status.active']) {
    const segment = button(label)
    await act(async () => segment.click())
    expect(Array.from(group.querySelectorAll('[aria-checked="true"]'))).toEqual([segment])
    expect(query.value).toBe('test')
  }
  await act(async () => button('status.paused').click())
  const clear = button('search.clear')
  expect(clear.closest('.dshSettingsControl')).not.toBeNull()
  await act(async () => clear.click())
  expect(query.value).toBe('')
  expect(button('search.clear')).toBeUndefined()
  expect(container.textContent).toContain('list.emptyPaused')
})

it.each([true, false])('keeps retry and new task usable when Board UI is available=%s', async board => {
  const { onRetry } = await mount({ board, status: 'error' })
  const retry = button('list.retry')
  expect(retry.hasAttribute('data-harness-button')).toBe(!board)
  expect(button('new.action').hasAttribute('data-harness-button')).toBe(!board)
  expect(button('status.active').getAttribute(board ? 'aria-checked' : 'aria-pressed')).toBe('true')
  expect(container.querySelector('.dshScheduleStatusFilter') !== null).toBe(board)
  await act(async () => { retry.click(); button('new.action').click() })
  expect(onRetry).toHaveBeenCalledOnce()
  expect(startSession).toHaveBeenCalledOnce()
})
