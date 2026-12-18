// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'

const source = await readFile('packages/dsh-desktop-enterprise/work-ui-client.js', 'utf8')
const implementation = source.slice(source.indexOf('function createChatNavigation('), source.indexOf('function useHistoryTitleMarquee('))

afterEach(() => { delete window.dshEnterpriseChat })

it.each(['before', 'after'])('reveals a blank repair session when its preset arrives %s enterprise state', arrival => {
  const observable = initial => {
    let value = initial
    const listeners = new Set()
    return { getSnapshot: () => value, subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn) },
      set: next => { value = next; listeners.forEach(fn => fn()) }, listeners }
  }
  let onChatState
  window.dshEnterpriseChat = {
    state: () => new Promise(() => {}),
    subscribe: callback => { onChatState = callback; return () => {} },
    history: async () => ({ epoch: 1, items: [], hasMore: false })
  }
  const preset = observable(arrival === 'before' ? 'desktop-repair' : undefined)
  const session = observable({ blank: true, pendingSubmissions: [], running: false })
  session.projections = { faceOf: key => { expect(key).toBe('agentPreset'); return preset } }
  const list = observable({ phase: 'ready', byId: { repair: { id: 'repair', blank: true, retainedBy: { mainView: 1 } } } })
  const projects = { setScope() {}, snapshot: () => ({ revision: 0 }), apply() {} }
  const context = vm.createContext({ window, document, CustomEvent, createChatProjects: () => projects,
    createSessionRequest: () => ({ reset() {} }) })
  vm.runInContext(implementation, context)
  const navigation = context.createChatNavigation({
    uiWorkspace: { startSession: vi.fn(), registerNavigationHandler: () => () => {} },
    layout: { panelInfo: observable({ activePanelId: null }) },
    sessions: { list, binding: () => ({ session }) }
  })
  const dispose = navigation.start()
  try {
    const state = { connected: true, epoch: 1, phase: 'idle', navigation: { entries: [] } }
    onChatState(state)
    if (arrival === 'after') {
      expect(navigation.snapshot().mode).toBe('chat')
      preset.set('desktop-repair')
    }
    expect(navigation.snapshot().mode).toBe('work')
    expect(navigation.snapshot().workLanding).toBe(true)
    onChatState(state)
    expect(navigation.snapshot().mode).toBe('work')
    // Once opened, an explicit user switch still wins over ordinary session updates.
    navigation.select('chat')
    session.set({ blank: false, pendingSubmissions: [], running: true })
    expect(navigation.snapshot().mode).toBe('chat')
  } finally { dispose() }
  expect(preset.listeners.size).toBe(0)
  expect(session.listeners.size).toBe(0)
})

it('reveals the host before the legacy sidebar starts a session and restores the service on disposal', () => {
  let onChatState
  window.dshEnterpriseChat = {
    state: () => new Promise(() => {}),
    subscribe: callback => { onChatState = callback; return () => {} },
    history: async () => ({ epoch: 1, items: [], hasMore: false }),
  }
  const projects = { setScope() {}, snapshot: () => ({ revision: 0 }), apply() {} }
  const context = vm.createContext({ window, document, CustomEvent, createChatProjects: () => projects,
    createSessionRequest: () => ({ reset() {} }) })
  vm.runInContext(implementation, context)
  const start = vi.fn(function (...args) { return { receiver: this, args, mode: navigation.snapshot().mode } })
  const uiWorkspace = { startSession: start, openSession() {} }
  const store = snapshot => ({ getSnapshot: () => snapshot, subscribe: () => () => {} })
  const ctx = { uiWorkspace, layout: { panelInfo: store({ activePanelId: null }) },
    sessions: { list: store({ phase: 'ready', byId: {} }) } }
  const navigation = context.createChatNavigation(ctx)
  const dispose = navigation.start()
  onChatState({ connected: true, epoch: 1, phase: 'idle', navigation: { entries: [] } })
  expect(navigation.snapshot().mode).toBe('chat')
  const result = uiWorkspace.startSession('workspace', { prompt: 'hello' })
  expect(result.mode).toBe('work')
  expect(result.receiver).toBe(uiWorkspace)
  expect(result.args).toEqual(['workspace', { prompt: 'hello' }])
  expect(navigation.snapshot().pageId).toBeUndefined()
  dispose()
  expect(uiWorkspace.startSession).toBe(start)
  delete window.dshEnterpriseChat
})

it('uses the modern session starter to open a new cloud chat from Chat mode', () => {
  let onChatState, starter
  window.dshEnterpriseChat = {
    state: () => new Promise(() => {}),
    subscribe: callback => { onChatState = callback; return () => {} },
    history: async () => ({ epoch: 1, items: [], hasMore: false }),
    open: vi.fn(async () => {})
  }
  const projects = { setScope() {}, snapshot: () => ({ revision: 0 }), apply() {} }
  const context = vm.createContext({ window, document, CustomEvent, createChatProjects: () => projects,
    createSessionRequest: () => ({ reset() {} }) })
  vm.runInContext(implementation, context)
  const store = snapshot => ({ getSnapshot: () => snapshot, subscribe: () => () => {} })
  const uiWorkspace = {
    startSession: vi.fn(), openSession() {},
    registerSessionStarter: handler => { starter = handler; return () => { starter = undefined } }
  }
  const navigation = context.createChatNavigation({
    uiWorkspace, layout: { panelInfo: store({ activePanelId: null }) },
    sessions: { list: store({ phase: 'ready', byId: {} }), binding: () => undefined }
  })
  const dispose = navigation.start()
  try {
    onChatState({ connected: true, epoch: 1, phase: 'idle', navigation: { entries: [] } })
    expect(navigation.snapshot().mode).toBe('chat')
    expect(starter()).toBe(true)
    expect(window.dshEnterpriseChat.open).toHaveBeenCalledWith('new')
    expect(uiWorkspace.startSession).not.toHaveBeenCalled()
    expect(navigation.snapshot().mode).toBe('chat')
    navigation.select('work')
    expect(starter()).toBe(false)
    expect(uiWorkspace.startSession).not.toHaveBeenCalled()
  } finally {
    dispose()
  }
  expect(starter).toBeUndefined()
  delete window.dshEnterpriseChat
})
