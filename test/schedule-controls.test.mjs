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
const modules = { react: React, 'react-dom': ReactDOM, 'react/jsx-runtime': jsxRuntime, '@deepseek-ai/dsh-client-ui-primitives': primitives }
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
      locale: { bind: () => key => key },
      uiWorkspace: { startSession },
      uiConversation: { events: { register() {} } },
      slots: {
        inject(name, register) { if (name === 'main') register() },
        register(options, component) { panel = { options, component } }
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

async function mount({ board = true, status = 'ready', records = [] } = {}) {
  const onRetry = vi.fn()
  const snapshot = { status, records, deleting: [] }
  await act(async () => root.render(element(panel.component, {
    ...panel.options.inject(), t: key => key === 'time.locale' ? 'en-US' : key,
    useCatalog: select => select(snapshot), onRetry,
    renderSlot(name, props, options) {
      expect(name).toBe('schedule.controls')
      return board ? props.render(settingsControls) : options.fallback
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
  await act(async () => { header.click(); empty.click() })
  expect(startSession).toHaveBeenCalledTimes(2)
})

it('filters real catalog rows by status, title, prompt and session without treating markup as HTML', async () => {
  await mount({ records: [
    { id: 'task-a', sessionId: 'session-alpha', kind: 'at', status: 'active', title: '<img src=x onerror=alert(1)>', prompt: 'Release audit', scheduledAt: '2099-10-01T09:00:00.000Z' },
    { id: 'task-b', sessionId: 'session-beta', kind: 'at', status: 'inactive', title: 'Completed audit', prompt: 'Summarize metrics', scheduledAt: '2099-10-02T09:00:00.000Z' },
  ] })
  const rows = () => [...container.querySelectorAll('ul[aria-label="list.label"] > li')]
  expect(rows()).toHaveLength(2)
  expect(container.querySelector('img')).toBeNull()
  await act(async () => button('status.inactive').click())
  expect(rows()).toHaveLength(1)
  expect(rows()[0].textContent).toContain('Completed audit')
  await act(async () => button('statusFilter.all').click())
  const query = container.querySelector('input[type="search"]')
  for (const [text, expected] of [['session-alpha', '<img'], ['metrics', 'Completed audit'], ['release', '<img']]) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(query, text)
      query.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(rows()).toHaveLength(1)
    expect(rows()[0].textContent).toContain(expected)
  }
})

it('renders one segmented status group and updates the filter without clearing the search', async () => {
  await mount()
  const group = container.querySelector('.dshScheduleStatusFilter')
  expect(group.getAttribute('aria-label')).toBe('statusFilter.label')
  expect([...group.querySelectorAll('button')].map(node => node.textContent)).toEqual(['statusFilter.all', 'status.active', 'status.inactive'])
  expect(button('statusFilter.all').getAttribute('aria-checked')).toBe('true')
  const query = container.querySelector('input[type="search"]')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(query, 'test')
    query.dispatchEvent(new Event('input', { bubbles: true }))
  })
  for (const label of ['status.active', 'status.inactive', 'statusFilter.all']) {
    const segment = button(label)
    await act(async () => segment.click())
    expect(Array.from(group.querySelectorAll('[aria-checked="true"]'))).toEqual([segment])
    expect(query.value).toBe('test')
  }
  await act(async () => button('status.inactive').click())
  const clear = button('search.clear')
  expect(clear.closest('.dshSettingsControl')).not.toBeNull()
  await act(async () => clear.click())
  expect(query.value).toBe('')
  expect(button('search.clear')).toBeUndefined()
  expect(container.textContent).toContain('list.emptyInactive')
})

it.each([true, false])('keeps retry and new task usable when Board UI is available=%s', async board => {
  const { onRetry } = await mount({ board, status: 'error' })
  const retry = button('list.retry')
  expect(retry.hasAttribute('data-harness-button')).toBe(!board)
  expect(button('new.action').hasAttribute('data-harness-button')).toBe(!board)
  expect(button('statusFilter.all').getAttribute(board ? 'aria-checked' : 'aria-pressed')).toBe('true')
  expect(container.querySelector('.dshScheduleStatusFilter') !== null).toBe(board)
  await act(async () => { retry.click(); button('new.action').click() })
  expect(onRetry).toHaveBeenCalledOnce()
  expect(startSession).toHaveBeenCalledOnce()
})
