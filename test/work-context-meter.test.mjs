// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { afterEach, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root
let container

afterEach(async () => {
  if (root) await act(async () => root.unmount())
  root = undefined
  container?.remove()
  document.body.removeAttribute('data-dsh-work-context-drawer')
  delete document.body.dataset.dshWorkspaceScene
  document.body.innerHTML = ''
})

it('reports real context occupancy and opens the Work drawer from the context chip', async () => {
  const source = await readFile('packages/dtt-desktop-ui/client.js', 'utf8')
  let definition
  const originalLoader = window.__ModuleLoader__
  window.__ModuleLoader__ = { load: value => { definition = value } }
  try {
    new Function(source)()
  } finally {
    window.__ModuleLoader__ = originalLoader
  }
  expect(definition?.id).toBe('dtt-desktop-ui')

  const registrations = []
  const dictionaries = new Map()
  const primitives = new Proxy({}, { get: () => function Primitive() { return null } })
  const plugin = definition.factory(id => {
    if (id === 'react') return React
    if (id === 'react-dom') return { createPortal }
    if (id === '@deepseek-ai/dsh-client-ui-primitives/client' || id === '@deepseek-ai/dsh-client-ui-primitives') return primitives
    return primitives
  })
  const slots = {
    inject: (_name, callback) => {
      const result = callback()
      if (result && typeof result === 'object' && Symbol.iterator in result) for (const _entry of result) void _entry
      return result
    },
    register: (config, component) => {
      registrations.push({ config, component })
      return () => undefined
    }
  }
  plugin.apply({
    theme: { getTheme: () => ({ active: { colorScheme: 'light' } }) },
    on: vi.fn(),
    slots,
    sessions: {
      list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => undefined },
      binding: () => undefined,
      scope: () => undefined
    },
    get: name => name === 'uiWorkspace' ? { deleteSession: vi.fn(async () => {}) } : undefined,
    locale: {
      register: (ns, messages) => { dictionaries.set(ns, messages); return () => dictionaries.delete(ns) },
      bind: ns => (key, params = {}) => {
        const messages = dictionaries.get(ns)
        const value = messages?.zh?.[key] ?? messages?.en?.[key] ?? key
        return value.replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
      }
    },
    remote: { session: { openWorkspacePath: () => Promise.resolve({ ok: true }) } },
    layout: { selectPanel: vi.fn() },
    effect: setup => { const dispose = setup(); if (typeof dispose === 'function') return dispose; return undefined }
  })

  const statusRegistration = registrations.find(({ config }) =>
    config.name === 'conversation.input.dock' && config.id === 'desktop-work-composer-status')
  expect(statusRegistration).toBeTruthy()
  const ComposerStatusTab = statusRegistration.component

  document.body.dataset.dshWorkspaceScene = 'chat'
  const panel = document.body.appendChild(document.createElement('div'))
  panel.id = 'dsh-panel-work'
  const utilities = panel.appendChild(document.createElement('div'))
  utilities.className = 'wSkVaW_headerUtilities'
  const control = utilities.appendChild(document.createElement('button'))
  control.id = 'legacy-header-control'
  container = panel.appendChild(document.createElement('div'))
  root = createRoot(container)

  let pressure = { projectedTokens: 34000, contextWindow: 1000000 }
  const snapshot = { workspacePath: '/chat', mode: 'work' }
  const navigation = { subscribe: () => () => {}, snapshot: () => snapshot }
  const t = (key, params = {}) => {
    if (key === 'workContextAria') return `上下文已用 ${params.percent}`
    if (key === 'workPermissionAuto') return '自动'
    if (key === 'workLocal') return '当前工作区'
    if (key === 'workBranch') return '主分支'
    return key
  }
  const render = () => act(async () => root.render(React.createElement(ComposerStatusTab, {
    navigation,
    t,
    useProjection: key => key === 'contextPressure' ? pressure : undefined
  })))

  await render()
  const meter = container.querySelector('.dshWorkContextMeter')
  expect(meter).not.toBeNull()
  expect(meter.tagName).toBe('BUTTON')
  expect(meter.textContent).toBe('3%')
  expect(meter.getAttribute('aria-label')).toBe('上下文已用 3%')
  expect(meter.querySelector('i').style.getPropertyValue('--dsh-context-percent')).toBe('3%')
  expect(utilities.hasAttribute('inert')).toBe(false)
  expect(utilities.hasAttribute('data-dsh-work-header-disabled')).toBe(false)
  expect(utilities.hasAttribute('aria-disabled')).toBe(false)

  await act(async () => meter.click())
  expect(document.body.hasAttribute('data-dsh-work-context-drawer')).toBe(true)
  expect(meter.getAttribute('aria-expanded')).toBe('true')

  pressure = { projectedTokens: 500000, contextWindow: 1000000 }
  await render()
  expect(container.querySelector('.dshWorkContextMeter').textContent).toBe('50%')
  expect(container.querySelector('.dshWorkContextMeter i').style.getPropertyValue('--dsh-context-percent')).toBe('50%')

  await act(async () => container.querySelector('.dshWorkContextMeter').click())
  expect(document.body.hasAttribute('data-dsh-work-context-drawer')).toBe(false)
  expect(container.querySelector('.dshWorkContextMeter').getAttribute('aria-expanded')).toBe('false')

  // The composer status workspace trigger owns the workspace picker flow.
  const selectWorkspace = vi.fn()
  const renderFactorySlot = vi.fn()
  const useWorkspaces = selector => selector({
    items: [{ workspaceId: 'w1', title: 'Agent Team', sessionIds: ['s1'] }]
  })
  await act(async () => root.render(React.createElement(ComposerStatusTab, {
    navigation,
    t,
    useProjection: key => key === 'contextPressure' ? pressure : undefined,
    session: { sessionId: 's1' },
    useWorkspaces,
    renderFactorySlot,
    selectWorkspace
  })))
  const triggers = container.querySelectorAll('.dshWorkStatusTrigger')
  expect(triggers[1].textContent).toContain('Agent Team')
  await act(async () => triggers[1].click())
  expect(renderFactorySlot).toHaveBeenCalledWith('workspace.picker', expect.objectContaining({
    open: true,
    selectedId: 'w1'
  }))
  const pickerProps = renderFactorySlot.mock.calls.at(-1)[1]
  await act(async () => pickerProps.onPick('w2'))
  expect(selectWorkspace).toHaveBeenCalledWith('w2')
  expect(renderFactorySlot.mock.calls.at(-1)[1].open).toBe(false)
})
