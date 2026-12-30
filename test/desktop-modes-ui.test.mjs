// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import * as jsx from 'react/jsx-runtime'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { shippedFixture } from './enterprise-harness-fixture.mjs'
import { installedWorkspaceTooltip } from './helpers/workspace-tooltip-fixture.mjs'
import * as workspaceChrome from '../packages/dtt-desktop-ui/workspace/static/workspace-chrome.js'
import * as workConversation from '../packages/dtt-desktop-ui/workspace/static/work-conversation.js'

// The package root is a Host plugin. Test the SlotCore from the published renderer bundle.
const slotSource = await readFile('node_modules/@deepseek-ai/dsh-client-ui-slots/lib/client.js', 'utf8')
let slots
runInNewContext(slotSource, {
  window: { __ModuleLoader__: { load({ factory }) {
    slots = factory(name => { throw new Error(`Unexpected SlotCore dependency: ${name}`) })
  } } },
  queueMicrotask
})
const { SlotCore, resolveSlotLabel } = slots

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, container
const disposers = []
beforeEach(() => {
  let frame = 0
  const pending = new Map()
  vi.stubGlobal('requestAnimationFrame', callback => {
    const id = ++frame
    pending.set(id, callback)
    const timestamp = id * 16
    queueMicrotask(() => {
      const run = pending.get(id)
      if (!run) return
      pending.delete(id)
      run(timestamp)
    })
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', id => { pending.delete(id) })
  vi.stubGlobal('localStorage', globalThis.jsdom.window.localStorage)
  window.localStorage.removeItem('dsh-desktop-navigation-order')
  window.localStorage.removeItem('dsh-desktop:workspace:compact')
  // jsdom supplies DOM state; the Electron fixture verifies native visibility/layout.
  const original = Element.prototype.checkVisibility
  Element.prototype.checkVisibility = function () {
    return !this.closest('[hidden], [style="display: none;"], [style="visibility: hidden;"]')
  }
  disposers.push(() => {
    if (original) Element.prototype.checkVisibility = original
    else delete Element.prototype.checkVisibility
    document.querySelectorAll('[data-host-dialog-fixture]').forEach(element => element.remove())
  })
})
afterEach(async () => {
  if (root) await act(async () => root.unmount())
  root = undefined
  container?.remove()
  document.documentElement.removeAttribute('data-dsh-safe-mode-page')
  document.documentElement.removeAttribute('data-dsh-about-open')
  document.documentElement.removeAttribute('data-platform')
  document.documentElement.removeAttribute('data-fullscreen')
  document.documentElement.removeAttribute('data-windows-titlebar')
  document.body.removeAttribute('data-ds-dark-theme')
  disposers.splice(0).reverse().forEach(dispose => dispose())
  delete window.dshEnterpriseChat
  delete window.dshDesktop
  delete window.__ModuleLoader__
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
async function mount(connected = false, collection = {}, inert = false, workbench, desktop = false, navigationOptions = {}) {
  if (navigationOptions.workspaceRoutes) {
    const stylesheet = document.createElement('link')
    stylesheet.href = '/desktop-workspace/workspace.css'
    document.head.append(stylesheet)
    disposers.push(() => stylesheet.remove())
  }
  if (desktop) window.dshDesktop = { restartHarness: vi.fn() }
  let workbenchSnapshot = workbench
  let bindWorkbench, disposeWorkbench
  const workbenchListeners = new Set()
  const attachWorkbench = () => bindWorkbench({
    desktopWorkbenches: {
      getSnapshot: () => workbenchSnapshot,
      subscribe: fn => { workbenchListeners.add(fn); return () => workbenchListeners.delete(fn) }
    },
    effect(fn) { disposeWorkbench = fn() }
  })
  disposers.push(() => disposeWorkbench?.())
  let snapshot = { connected, phase: 'ready', epoch: 1, conversationId: 'new', settingsProtocolVersion: 1 }
  let chatListener
  const dismissHostedApp = async () => {
    if (!snapshot.hostedApp) return
    snapshot = { ...snapshot, hostedApp: undefined }
    chatListener(snapshot)
  }
  window.dshEnterpriseChat = {
    subscribe: fn => { chatListener = fn; return () => { chatListener = undefined } },
    state: vi.fn(async () => ({ ...snapshot })),
    present: vi.fn(async () => ({ ...snapshot })),
    retry: vi.fn(async () => {}),
    history: vi.fn(async () => ({ epoch: 1, items: [{ id: 'cloud-a', title: 'Cloud chat', updatedAt: '2026-10-16' }], hasMore: false })),
    openPage: vi.fn(dismissHostedApp),
    open: vi.fn(dismissHostedApp),
    closeHostedApp: vi.fn(dismissHostedApp),
    retryHostedApp: vi.fn(async () => {
      snapshot = { ...snapshot, hostedApp: { ...snapshot.hostedApp, phase: 'loading' } }
      chatListener(snapshot)
    })
  }
  const resizeObservers = new Set()
  vi.stubGlobal('ResizeObserver', class {
    targets = new Set()
    constructor(callback) { this.callback = callback }
    observe(target) {
      this.targets.add(target)
      resizeObservers.add(this)
    }
    unobserve(target) { this.targets.delete(target) }
    disconnect() {
      this.targets.clear()
      resizeObservers.delete(this)
    }
  })
  let plugin, sessionStarter = navigationOptions.sessionStarter, sessionOpener
  const navigate = (intent, workspaceId) => {
    if (intent === 'new') return sessionStarter?.(workspaceId)
    if (intent === 'open') sessionOpener?.('local-a', 'explicit-session')
    return undefined
  }
  let sessionList = navigationOptions.sessionList ?? { phase: 'ready', byId: { draft: { id: 'draft', blank: true, retainedBy: { mainView: 1 } } } }
  let liveState = { blank: true, pendingSubmissions: [], running: false, awaitingFirstTurn: false }
  const liveListeners = new Set()
  const liveSession = { getSnapshot: () => liveState, subscribe: fn => { liveListeners.add(fn); return () => liveListeners.delete(fn) } }
  let panelState = { activePanelId: null }
  const sessionListeners = new Set(), panelListeners = new Set()
  const localeListeners = new Set()
  const dictionaries = new Map()
  let activeLocale = 'en'
  const setSessions = value => { sessionList = value; sessionListeners.forEach(fn => fn()) }
  const setPanel = id => { panelState = { activePanelId: id }; panelListeners.forEach(fn => fn()) }
  const registrations = new Map()
  let sidebarEntries = []
  const sidebarListeners = new Set()
  const Menu = ({ anchor, open, items = [], onSelect, portal, side, getAnchorRect, listClassName, children }) => {
    const list = open && React.createElement('div', { className: listClassName, role: 'menu', 'data-side': side, 'data-anchor-right': getAnchorRect?.()?.right },
      children,
      items.map(item => React.createElement('button', { key: item.id, role: 'menuitem', onClick: () => onSelect(item.id) }, item.icon, item.label)))
    return React.createElement('div', null, anchor, list && (portal ? createPortal(list, document.body) : list))
  }
  const footerSlot = 'sidebar.footer.action'
  const panelListSlot = 'sidebar.panellist'
  const slotCore = new SlotCore()
  slotCore.register({ name: 'root', children: {
    [footerSlot]: { kind: 'list', scope: 'root' }, [panelListSlot]: { kind: 'list', scope: 'root' },
    main: { kind: 'keyed', scope: 'root' }
  } }, () => null)
  function SidebarFooter() {
    React.useSyncExternalStore(listener => slotCore.subscribe(footerSlot, listener), () => slotCore.getVersion(footerSlot))
    return React.createElement('footer', null, slotCore.entriesOfSlot(footerSlot).map(entry =>
      React.createElement(entry.component, { key: entry.options.id })))
  }
  window.__ModuleLoader__ = { load({ factory }) {
    plugin = factory(name => {
      if (name === 'react') return React
      if (name === 'react-dom') return { createPortal }
      if (name === '@deepseek-ai/dsh-client-ui-primitives/client') return {
        Button: ({ variant, size, ...props }) => React.createElement('button', props),
        Modal: ({ children, title, footer, onClose, closeLabel }) => createPortal(React.createElement('div', { role: 'dialog', 'aria-modal': true, 'aria-label': title }, React.createElement('button', { onClick: onClose, 'aria-label': closeLabel }, closeLabel), children, footer), document.body),
        IconUsersOutlineRegular: () => null, IconChevronLeftOutlineRegular: () => null,
        Menu, Tooltip: navigationOptions.Tooltip, IconPanelLeftOutlineRegular: () => React.createElement('svg'),
        IconNewChatOutlineRegular: () => React.createElement('svg'), IconSearchOutlineRegular: () => React.createElement('svg'),
        MenuItemButton: ({ children, onSelect }) => React.createElement('button', { role: 'menuitem', onClick: onSelect }, children)
      }
      throw new Error(name)
    })
  } }
  const source = await readFile(process.env.DSH_TEST_HOST_DIALOG_CLIENT_SOURCE || 'packages/dtt-desktop-ui/client.js', 'utf8')
  const client = source.replace("import('/desktop-workspace/workspace-chrome.js')", 'loadWorkspaceChrome()')
    .replace("import('/desktop-workspace/chat-controls.js')", 'loadChatControls()')
    .replace("import('/desktop-workspace/work-conversation.js')", 'loadWorkConversation()')
    .replaceAll("import('/desktop-workspace/host-runtime.js')", 'Promise.resolve(hostRuntime)')
    .replace("import('/desktop-workspace/work-model-picker.js')", 'loadWorkModelPicker()')
    .replace("import('/desktop-workspace/pages.js')", 'getWorkspacePages()')
    .replace("import('/desktop-workspace/xel.js')", 'Promise.resolve(null)')
  let hostBound = false
  new Function('hostRuntime', 'loadWorkspaceChrome', 'loadChatControls', 'loadWorkConversation', 'loadWorkModelPicker', 'getWorkspacePages', client)(
    { bindHost() { hostBound = true } },
    navigationOptions.loadWorkspaceChrome ?? (async () => workspaceChrome),
    async () => {
      if (!hostBound) throw new Error('Chat controls require the Harness React runtime')
      return navigationOptions.chatControls ?? null
    },
    async () => workConversation,
    navigationOptions.loadWorkModelPicker ?? (async () => null),
    navigationOptions.loadWorkspacePages ?? (async () => ({ WorkspacePages: () => React.createElement('main', { 'data-template-page': true }) }))
  )
  const uiWorkspaceStart = workspaceId => {
    const decision = sessionStarter ? sessionStarter(workspaceId) : navigate('new', workspaceId)
    navigationOptions.onNewDecision?.(decision)
    if (decision === true) return decision
    navigationOptions.startSession?.(workspaceId)
    liveState = { blank: true, pendingSubmissions: [], running: false, awaitingFirstTurn: false }
    setSessions({ phase: 'ready', byId: { draft: { id: 'draft', blank: true, retainedBy: { mainView: 1 } } } })
    setPanel(null)
    return decision
  }
  const uiWorkspace = {
    openWorkspace: navigationOptions.openWorkspace,
    openSession: navigationOptions.openSession,
    registerSessionStarter: (fn) => {
      if (sessionStarter !== undefined) throw new Error('uiWorkspace session starter already registered')
      sessionStarter = fn
      return () => { if (sessionStarter === fn) sessionStarter = undefined }
    },
    registerSessionOpener: (fn) => { sessionOpener = fn; return () => { if (sessionOpener === fn) sessionOpener = undefined } },
    startSession: (...args) => uiWorkspaceStart(...args)
  }
  plugin.apply({
    theme: { getTheme: () => ({ active: { colorScheme: 'light' } }) },
    on: () => () => {},
    get: name => name === 'workspaces' ? { list: { getSnapshot: () => ({ items: navigationOptions.folders ?? [{ workspaceId: 'work', sessionIds: ['draft'] }] }) } } : name === 'conversation' ? { input: { requestDraftInitialization: navigationOptions.initializeDraft } } : name === 'shortcuts' ? { catalog: { getSnapshot: () => [{ id: 'sidebar.left.toggle', binding: { code: 'KeyB', modifiers: ['meta'] } }] } } : undefined,
    inject(names, callback) {
      if (names.includes('desktopWorkbenches')) {
        bindWorkbench = callback
        if (workbenchSnapshot) attachWorkbench()
      }

    },
    uiWorkspace,
    sessions: {
      ...(navigationOptions.createSession ? { create: (...args) => navigationOptions.createSession(...args) } : {}),
      binding: id => id === 'draft' ? { session: liveSession } : undefined,
      list: { getSnapshot: () => sessionList, subscribe: fn => { sessionListeners.add(fn); return () => sessionListeners.delete(fn) } }
    },
    layout: { selectPanel: setPanel, panelInfo: { getSnapshot: () => panelState, subscribe: fn => { panelListeners.add(fn); return () => panelListeners.delete(fn) } } },
    locale: { register: (ns, copy) => dictionaries.set(ns, copy), bind: ns => key => navigationOptions.localized || key.startsWith('hostedApp') || key.startsWith('hostedFile') || key.startsWith('navigation') || key === 'reorderNavigation' || key === 'multiAgentCollaboration' || key === 'blankSessionTitle' ? dictionaries.get(ns)?.[activeLocale]?.[key] : key, getSnapshot: () => ({ active: activeLocale }), subscribe: fn => { localeListeners.add(fn); return () => localeListeners.delete(fn) }, resolveText: text => typeof text === 'string' ? text : text[activeLocale] ?? text.en },
    effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose) },
    slots: {
      inject(name, fn) { if ([footerSlot, 'shell.overlay', 'desktop.mode.content', 'sidebar.session.action', 'sidebar.workspaces.collection', 'sidebar.primaryNavigation', 'conversation.session.header.toolbar', 'conversation.input.model', 'conversation.input.activity', 'conversation.hero.brand.title'].includes(name)) return fn() },
      register(options, component) {
        if (options.name === footerSlot) return slotCore.register(options, component)
        if (options.name === 'shell.overlay' && !['desktop-bot-sidebar-back', 'desktop-workspace-chrome'].includes(options.id)) return
        registrations.set(options.name === 'shell.overlay' ? options.id : options.name, { component, props: options.inject?.() })
      },
      entries: name => name === 'sidebar.workspaces' ? sidebarEntries : slotCore.entries(name),
      entriesOfSlot: name => name === 'sidebar.workspaces' ? sidebarEntries : slotCore.entriesOfSlot(name),
      subscribe(name, listener) {
        if (name !== 'sidebar.workspaces') return slotCore.subscribe(name, listener)
        sidebarListeners.add(listener)
        return () => sidebarListeners.delete(listener)
      }
    }
  })
  async function registerBot(mode) {
    const listeners = new Set()
    const surface = {
      getSnapshot: () => ({ mode }),
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) }
    }
    const setSurface = vi.fn(next => {
      if (mode === next) return
      mode = next
      listeners.forEach(listener => listener())
    })
    let unregister
    await act(async () => {
      unregister = slotCore.register({ name: footerSlot, id: 'bot-return', inject: () => ({ hooks: { surface }, actions: { setSurface } }) }, () => null)
    })
    return { setSurface, remove: () => act(async () => unregister()), surface }
  }
  if (navigationOptions.workspaceRoutes && !navigationOptions.renderWorkspace) {
    const { navigation } = registrations.get('desktop.mode.content').props
    disposers.push(navigation.start())
    return {
      navigation,
      uiWorkspace,
      modelPickerSeat: registrations.get('conversation.input.model'),
      composerDecoration: registrations.get('conversation.input.activity'),
      brandTitle: registrations.get('conversation.hero.brand.title'),
      registerPanel: key => slotCore.register({ name: 'main', key }, () => null),
      registerBot,
      selectPanel: setPanel
    }
  }
  container = document.createElement('div')
  container.id = 'root'
  if (navigationOptions.renderWork) container.className = 'pI_x6G_frame'
  // jsdom reflects the host interaction boundary through this browser property.
  Object.defineProperty(container, 'inert', { get() { return this.hasAttribute('inert') }, set(value) { this.toggleAttribute('inert', value) } })
  container.inert = inert
  document.body.append(container)
  root = createRoot(container)
  const content = registrations.get('desktop.mode.content'), history = registrations.get('sidebar.workspaces.collection'), primary = registrations.get('sidebar.primaryNavigation')
  const newSession = React.createElement('button', { 'data-navigation-id': 'new', 'aria-label': 'Start a new session', 'aria-keyshortcuts': 'Meta+N', onClick: () => uiWorkspace.startSession() }, 'New session')
  const sessionActionOptions = navigationOptions.wrappedSession
    ? { children: React.createElement('span', { 'data-tooltip': '' }, newSession) }
    : { fallback: navigationOptions.tooltipSessionAction
      ? React.createElement('span', { 'data-session-tooltip': '' }, newSession)
      : newSession }
  const sidebar = registrations.get('sidebar.session.action')
  const botBack = registrations.get('desktop-bot-sidebar-back')
  const chrome = registrations.get('desktop-workspace-chrome')
  const sessionToolbar = registrations.get('conversation.session.header.toolbar') ?? { component: ({ row }) => row }
  const workBody = React.createElement(React.Fragment, null,
    navigationOptions.sessionToolbar && React.createElement(sessionToolbar.component, { row: React.createElement('button', { 'data-test-session-action': '', onClick: navigationOptions.sessionToolbar }, 'Session action') }),
    React.createElement('textarea', { 'aria-label': 'work draft', defaultValue: 'retained draft' }))
  const work = navigationOptions.renderWork?.(workBody, sessionToolbar.component) ?? workBody
  const workspaces = () => React.createElement(history.component, {
    ...history.props, mode: 'projects', query: '', archivedOnly: false,
    projects: () => React.createElement('div', { 'data-project': true }, 'Project task'),
    items: [{ id: 'local-a', updatedAt: Date.parse('2026-10-17'), render: active => React.createElement('button', {
      'data-local-row': true, 'aria-current': active ? 'page' : undefined, onClick: () => navigate('open')
    }, 'Local task') }], ...collection
  })
  const subscribePanelRows = fn => {
    const unsubscribe = slotCore.subscribe(panelListSlot, fn)
    localeListeners.add(fn)
    return () => { unsubscribe(); localeListeners.delete(fn) }
  }
  function SidebarContent(props) {
    const getSnapshot = () => `${slotCore.getVersion(panelListSlot)}:${activeLocale}`
    const revision = React.useSyncExternalStore(subscribePanelRows, getSnapshot)
    const panels = React.useMemo(() => slotCore.entriesOfSlot(panelListSlot)
      .map(({ options }) => ({ id: options.id, label: resolveSlotLabel(options.label) ?? options.id })), [revision])
    const renderPanelIcon = id => {
      const entry = slotCore.entriesOfSlot(panelListSlot).find(row => row.options.id === id)
      return entry && React.createElement(entry.component)
    }
    return React.createElement(React.Fragment, null,
      React.createElement(sidebar.component, {
        ...props, wide: navigationOptions.wide ?? true, shortcutKeys: ['⌘', 'N'],
        ...sessionActionOptions
      }),
      React.createElement(primary.component, {
        ...primary.props, wide: navigationOptions.wide ?? true, expandSidebar: navigationOptions.expandSidebar,
        renderAction: ({ id, label, onClick, expanded, active }) => React.createElement('button', { 'data-navigation-id': id, 'aria-expanded': expanded, 'aria-current': active ? 'page' : undefined, 'aria-label': label, onClick }, label),
        panels, startSession: (...args) => { expect(args).toHaveLength(0); uiWorkspace.startSession() },
        selectPanel: setPanel, renderPanelIcon
      }),
      workspaces(), React.createElement(SidebarFooter),
      (navigationOptions.renderSettings ?? (() => React.createElement('button', null, 'Account')))())
  }
  await act(async () => root.render(React.createElement(React.Fragment, null,
    botBack && React.createElement(botBack.component, { ...botBack.props, t: key => dictionaries.get('desktop.chatWork')[activeLocale][key] }),
    chrome && React.createElement(chrome.component, chrome.props),
    React.createElement('aside', { className: navigationOptions.wide === false ? 'pI_x6G_sidebarCol' : undefined, 'data-dsh-sidebar-root': navigationOptions.wide === false ? '' : undefined },
      navigationOptions.workspaceRoutes
        ? React.createElement(SidebarContent, { ...sidebar.props })
        : React.createElement(React.Fragment, null,
            React.createElement(sidebar.component, {
              ...sidebar.props, wide: navigationOptions.wide ?? true, shortcutKeys: ['⌘', 'N'],
              ...sessionActionOptions
            }),
            React.createElement(primary.component, { ...primary.props, wide: navigationOptions.wide ?? true, expandSidebar: navigationOptions.expandSidebar, renderAction: ({ id, label, onClick, expanded, active }) => React.createElement('button', { 'data-navigation-id': id, 'aria-expanded': expanded, 'aria-current': active ? 'page' : undefined, 'aria-label': label, onClick }, label), panels: [{ id: 'plugins', label: 'Plugins' }, ...(navigationOptions.panels || [])], startSession: (...args) => { expect(args).toHaveLength(0); uiWorkspace.startSession() }, selectPanel: setPanel, renderPanelIcon: () => null }),
            workspaces(), React.createElement(SidebarFooter),
            (navigationOptions.renderSettings ?? (() => React.createElement('button', null, 'Account')))())),
    React.createElement(content.component, { ...content.props,
      ...(navigationOptions.omitRightbarWidth ? {} : { rightbarWidth: 420 }),
      ...(navigationOptions.columns ? { columns: navigationOptions.columns } : {}),
      resizeHandle: React.createElement('div', { 'data-workspace-resize': '' }),
      work,
      fallback: React.createElement(React.Fragment, null, work,
        React.createElement('aside', { 'data-native-rightbar': '' }),
        React.createElement('div', { 'data-native-resize': '' })) })
  )))
  return {
    registerBot,
    registerPanel: key => slotCore.register({ name: 'main', key }, () => null),
    async registerPanelMenu(id, registrant) {
      let removeMenu, removePanel
      await act(async () => {
        removeMenu = slotCore.register({ name: panelListSlot, id, label: () => activeLocale === 'en' ? 'Extension board' : '扩展看板' },
          () => React.createElement('svg', { 'data-plugin-icon': id }))
      })
      return {
        async enable() { await act(async () => { removePanel = slotCore.register({ name: 'main', key: id, registrant }, () => null) }) },
        async disable() { await act(async () => removePanel()) },
        async remove() { await act(async () => removeMenu()) }
      }
    },
    async sidebarEntry(face) {
      await act(async () => {
        sidebarEntries = face ? [{ inject: () => face }] : []
        sidebarListeners.forEach(listener => listener())
      })
    },
    async footerAction(options, component) {
      let dispose
      await act(async () => { dispose = slotCore.register({ name: footerSlot, ...options }, component) })
      return () => act(async () => dispose())
    },
    async resize(element) {
      await act(async () => {
        for (const observer of [...resizeObservers]) {
          if (observer.targets.has(element)) observer.callback([{ target: element, contentRect: element.getBoundingClientRect() }], observer)
        }
      })
    },
    async workbench(active, enabled = true) {
      await act(async () => {
        workbenchSnapshot = { state: { active }, enabled }
        if (disposeWorkbench) workbenchListeners.forEach(fn => fn())
        else attachWorkbench()
      })
    },
    async unloadWorkbench() { await act(async () => { disposeWorkbench(); disposeWorkbench = undefined }) },
    workbenchListenerCount: () => workbenchListeners.size,
    async locale(value) { await act(async () => { activeLocale = value; localeListeners.forEach(fn => fn()) }) },
    localeListenerCount: () => localeListeners.size,
    async navigation(entries, path = '/skills') { snapshot = { ...snapshot, navigation: { entries, homeLabel: 'Welcome' }, path, conversationId: undefined }; await act(async () => chatListener(snapshot)) },
    navigate: (...args) => navigate(...args),
    startSession: async (...args) => { let result; await act(async () => { result = uiWorkspace.startSession(...args) }); return result },
    controller: registrations.get('desktop.mode.content')?.props.navigation,
    async click(mode) { await act(async () => container.querySelector(`#dsh-mode-${mode}`).click()) },
    async account(next, epoch = 1) {
      snapshot = { connected: next, phase: 'ready', epoch, conversationId: 'new', settingsProtocolVersion: 1 }
      await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:enterprise-account-changed')))
    },
    async pushState(patch) { snapshot = { ...snapshot, ...patch }; await act(async () => chatListener(snapshot)) },
    selected: () => container.querySelector('#dsh-panel-chat').hidden ? 'work' : 'chat',
    picker: () => container.querySelector('[role=tablist]'),
    async panel(id) { await act(async () => setPanel(id)) },
    async workSession(blank) { await act(async () => setSessions({ phase: 'ready', byId: { current: { id: 'current', blank, retainedBy: { mainView: 1 } } } })) },
    async cloudSession(id) { snapshot = { ...snapshot, conversationId: id }; await act(async () => window.dispatchEvent(new Event('focus'))) },
    async workLive(patch) { await act(async () => { liveState = { ...liveState, ...patch }; liveListeners.forEach(fn => fn()) }) },
    liveListenerCount: () => liveListeners.size,
    async cloudLanding(landing) { snapshot = { ...snapshot, landing }; await act(async () => chatListener(snapshot)) },
    async chatState(patch) { snapshot = { ...snapshot, ...patch }; await act(async () => chatListener(snapshot)) },
    draft: () => container.querySelector('textarea')
  }
}
const mountWorkspaceRoutes = (connected = false) => mount(connected, {}, false, undefined, false, { workspaceRoutes: true })

it('opens the command palette from the upstream sidebar search icon without expanding the inline field', async () => {
  await mountWorkspaceRoutes(false)
  const header = document.createElement('div')
  header.setAttribute('data-sidebar-workspace-header', '')
  header.innerHTML = '<div class="fixture_searchSlot"><button type="button" class="fixture_searchButton" aria-expanded="false"></button></div>'
  document.body.append(header)
  disposers.push(() => header.remove())
  const button = header.querySelector('button')
  let expanded = false
  button.addEventListener('click', () => { expanded = true })
  const opened = vi.fn()
  window.addEventListener('dtt:open-command-palette', opened)
  disposers.push(() => window.removeEventListener('dtt:open-command-palette', opened))
  await act(async () => { button.click() })
  expect(opened).toHaveBeenCalledOnce()
  expect(expanded).toBe(false)
  expect(button.getAttribute('aria-expanded')).toBe('false')
})

it('closes transient overlays before the workspace destination changes', async () => {
  const close = vi.fn()
  window.addEventListener('luokui:close-transient-overlays', close)
  disposers.push(() => window.removeEventListener('luokui:close-transient-overlays', close))
  const { navigation } = await mountWorkspaceRoutes()
  close.mockClear()
  navigation.navigate('/model')
  expect(close).toHaveBeenCalledOnce()
  expect(close.mock.calls[0][0].detail).toEqual({ source: 'desktop-navigation' })
  close.mockClear()
  navigation.select('chat')
  expect(close).toHaveBeenCalledOnce()
})

it('renders the shared agents above the Work welcome only on a blank Harness conversation', async () => {
  const { HeroAgents } = await vi.importActual('../packages/dtt-desktop-ui/workspace/components/workspace/hero-agents')
  const { navigation, brandTitle } = await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true, localized: true, chatControls: { HeroAgents }
  })
  navigation.navigate('/chat')
  const motion = new EventTarget()
  motion.matches = true
  vi.stubGlobal('matchMedia', () => motion)
  const animate = vi.fn()
  vi.stubGlobal('requestAnimationFrame', animate)
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  const draw = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const harness = await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const noop = () => null
  const primitives = new Proxy({
    FISH_LOGO_VIEWBOX: { width: 34, height: 34 },
    FISH_LOGO_PATH: ''
  }, { get: (target, name) => name in target ? target[name] : noop })
  const { ConversationMainPanel, ConversationContent } = runInNewContext(
    shippedFixture(harness).declarations('ConversationMainPanel', 'ConversationContent') + '\n;({ConversationMainPanel, ConversationContent})', {
      react: React,
      react_jsx_runtime: {
        ...jsx, jsxs: (tag, props) => (Array.isArray(props.children) ? jsx.jsxs : jsx.jsx)(tag, props)
      },
      ResizeObserver,
      _deepseek_ai_dsh_client_ui_primitives_client: primitives
    })
  const render = blank => {
    const session = { blank, openState: 'open' }
    const props = {
      sessionId: 'work', useSession: select => select(session), useSessions: select => select({ byId: { work: session } }),
      useConversation: select => select({ activeTargets: new Set() }), useSessionStatus: select => select(new Map()),
      useWorkspaces: select => select({ items: [] }), useInput: select => select({}), useComposerBlock: select => select(undefined),
      useFactorySlot: () => noop, t: key => key, renderSlotChain: (_name, _owner, { fallback }) => fallback,
      renderSlot: (name, _owner, options) => {
        if (name === 'conversation.hero.frame') return options.children
        if (name === 'conversation.hero.brand.title') return React.createElement(brandTitle.component, brandTitle.props)
        if (name === 'conversation.composer.bar') return React.createElement('textarea', { 'aria-label': 'Message' })
        return null
      }
    }
    return act(async () => root.render(React.createElement(ConversationMainPanel, {
      ...props, renderFactorySlot: (_name, owner) => React.createElement(ConversationContent, { ...props, ...owner })
    })))
  }
  container = document.body.appendChild(document.createElement('main'))
  root = createRoot(container)
  await render(true)
  const art = container.querySelector('.dshWorkWelcomeArt')
  expect(art).not.toBeNull()
  expect(art.getAttribute('aria-hidden')).toBe('true')
  expect(art.querySelector('[data-variant="standalone"]')).not.toBeNull()
  expect(art.querySelectorAll('canvas')).toHaveLength(3)
  expect(art.querySelector('button, a, [tabindex]')).toBeNull()
  const title = container.querySelector('[data-dsh-welcome-title]')
  expect(title.textContent).toBe("Hi, I'm TanTan-AI")
  expect(title.closest('[aria-hidden=true], [inert], [hidden]')).toBeNull()
  expect(art.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  const prompts = container.querySelectorAll('.dshWorkPrompts button')
  expect(prompts).toHaveLength(3)
  expect(prompts[0].textContent).toBe('What can this workspace do?')
  prompts[0].focus()
  expect(document.activeElement).toBe(prompts[0])
  expect(draw).toHaveBeenCalled()
  expect(animate).not.toHaveBeenCalled()

  motion.matches = false
  motion.dispatchEvent(new Event('change'))
  const frames = animate.mock.calls.map(([callback]) => callback)
  expect(frames).toHaveLength(3)
  frames.forEach(callback => callback(100))
  const pendingFrames = animate.mock.calls.slice(3)
  expect(pendingFrames).toHaveLength(3)
  // A renderer can deliver already queued frames before the change listener runs.
  motion.matches = true
  animate.mockClear()
  draw.mockClear()
  pendingFrames.forEach(([callback]) => callback(150))
  expect(animate).not.toHaveBeenCalled()
  expect(draw).not.toHaveBeenCalled()
  motion.dispatchEvent(new Event('change'))
  expect(draw).toHaveBeenCalledTimes(3)
  expect(animate).not.toHaveBeenCalled()

  const composer = container.querySelector('textarea')
  composer.value = 'Keep this draft'
  await render(false)
  expect(container.querySelector('[data-phase=active]')).not.toBeNull()
  expect(container.querySelector('.dshWorkWelcome, [data-variant=standalone]')).toBeNull()
  expect(container.querySelector('textarea')).toBe(composer)
  expect(composer.value).toBe('Keep this draft')
  await render(true)
  expect(container.querySelectorAll('.dshWorkWelcomeArt canvas')).toHaveLength(3)
  await act(async () => navigation.navigate('/model'))
  expect(container.querySelector('.dshWorkWelcomeArt')).toBeNull()
})

it('lights the Work composer loader from the active session running state', async () => {
  const seen = []
  function Loader({ running }) {
    seen.push(running)
    return React.createElement('span', { 'data-composer-loader-running': String(running) })
  }
  const { navigation, composerDecoration } = await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true,
    chatControls: { ChatComposerLoader: Loader }
  })
  await act(async () => navigation.navigate('/chat'))
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  const render = running => act(async () => {
    root.render(React.createElement(composerDecoration.component, {
      ...composerDecoration.props,
      useSession: select => select({ running }),
      locked: false,
      onActiveChange: () => {}
    }))
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  await render(true)
  expect(container.querySelector('[data-composer-loader-running]')?.getAttribute('data-composer-loader-running')).toBe('true')
  expect(seen.at(-1)).toBe(true)
  await render(false)
  expect(container.querySelector('[data-composer-loader-running]')?.getAttribute('data-composer-loader-running')).toBe('false')
  expect(seen.at(-1)).toBe(false)
})

it('uses the Board UI in Work and keeps CLI agent routes out without hiding configured local providers', async () => {
  let resolvePicker
  const loadWorkModelPicker = vi.fn(() => new Promise(resolve => { resolvePicker = resolve }))
  const { navigation, modelPickerSeat } = await mount(false, {}, false, undefined, false, { workspaceRoutes: true, loadWorkModelPicker, localized: true })
  navigation.navigate('/model')
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  const readers = new Set()
  const groups = [
    { id: 'bisheng-enterprise', name: 'Bisheng', models: [
      { id: 'server-model', name: 'DeepSeek / deepseek/deepseek-flash' }
    ] },
    { id: 'local-ollama', name: 'Ollama', models: [{ id: 'default', name: 'Local model' }] }
  ]
  let directoryState = {
    current: { provider: 'bisheng-enterprise', model: 'server-model' },
    routable: true, groups, failures: [], status: 'ready', pending: null, error: null
  }
  const directory = {
    subscribe(listener) { readers.add(listener); return () => readers.delete(listener) },
    getSnapshot: () => directoryState
  }
  const updateDirectory = next => act(async () => {
    directoryState = { ...directoryState, ...next }
    readers.forEach(listener => listener())
  })
  const load = vi.fn()
  const select = vi.fn(async () => ({ ok: true, value: undefined }))
  const agents = ['local-claude-code', 'local-codex-cli'].map(id => ({
    id, name: id, models: [{ id: 'default', name: 'CLI default' }]
  }))
  const render = () => act(async () => root.render(React.createElement(modelPickerSeat.component, {
    ...modelPickerSeat.props, directory, available: true, load, select, locked: false
  })))
  await render()
  expect(load).not.toHaveBeenCalled()
  expect(loadWorkModelPicker).not.toHaveBeenCalled()
  await act(async () => navigation.navigate('/chat'))
  await render()
  expect(load).toHaveBeenCalled()
  await updateDirectory({ groups: [...agents, ...groups] })
  expect(container.textContent).toBe('')
  await act(async () => resolvePicker({
    WorkModelPicker: ({ groups, caption, enterpriseModelsLabel }) => {
      expect(enterpriseModelsLabel).toBe('Enterprise models')
      return `Board UI picker: ${groups.map(group => group.id).join(', ')} | ${caption}`
    }
  }))
  expect(container.textContent).toBe('Board UI picker: bisheng-enterprise, local-ollama | DeepSeek / deepseek/deepseek-flash')
  await updateDirectory({ groups: agents })
  expect(container.textContent).toBe('')
  await updateDirectory({ groups: [] })
  expect(container.textContent).toBe('Board UI picker:  | Select model')
  await updateDirectory({ groups })
  await act(async () => navigation.navigate('/model'))
  expect(container.textContent).toBe('')
  expect(loadWorkModelPicker).toHaveBeenCalledOnce()
})

it('shows the workspace loading state until the chrome is ready and opens AI chat in Work mode', async () => {
  const chrome = Promise.withResolvers()
  await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true, loadWorkspaceChrome: () => chrome.promise
  })
  expect(container.querySelector('.dshWorkspaceStartup [role="status"]')).not.toBeNull()
  expect(container.querySelector('.dshWorkspaceToolbar')).toBeNull()
  expect(container.querySelector('[data-native-rightbar]')).toBeNull()

  await act(async () => chrome.resolve(workspaceChrome))
  expect(container.querySelector('.dshWorkspaceStartup')).toBeNull()
  expect(container.querySelector('.dshWorkspaceToolbar')).not.toBeNull()
  expect(container.querySelector('.dshWorkspaceRail [data-workspace-route="/chat"]').getAttribute('aria-current')).toBe('page')
  expect(container.querySelector('.dshChatSidebarNew button')).not.toBeNull()
})

it('recovers from a workspace chrome load failure with the native content and resize handle', async () => {
  const error = new Error('workspace chrome unavailable')
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true, loadWorkspaceChrome: async () => { throw error }
  })
  expect(report).toHaveBeenCalledWith('[desktop-workspace] Loading navigation failed', error)
  const recovery = container.querySelector('.dshWorkspaceStartup')
  expect(recovery.querySelector('[role="alert"]')).not.toBeNull()

  await act(async () => recovery.querySelector('button').click())
  expect(container.querySelector('.dshWorkspaceStartup, .dshModes, [data-workspace-resize]')).toBeNull()
  expect(container.querySelector('[data-native-rightbar]')).not.toBeNull()
  expect(container.querySelector('[data-native-resize]')).not.toBeNull()
  expect(container.querySelector('[aria-label="work draft"]')).not.toBeNull()
})

it('routes the plugin entry to the existing plugins main panel', async () => {
  const { navigation, registerPanel } = await mountWorkspaceRoutes()
  registerPanel('plugins')
  await Promise.resolve()
  navigation.navigate('/plugins')
  expect(navigation.snapshot().workspacePath).toBe('/plugins')
  expect(navigation.snapshot().workspaceNative).toBe(true)
  expect(navigation.snapshot().activePanelId).toBe('plugins')
  navigation.navigate('/')
  expect(navigation.snapshot().workspacePath).toBe('/chat')
  expect(navigation.snapshot().workspaceNative).toBe(false)
})

it('animates the settled workspace content per route without remounting the navigation', async () => {
  const view = await mount(false, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  const panel = await view.registerPanelMenu('plugins')
  await panel.enable()
  const rail = container.querySelector('.dshWorkspaceRail')
  const current = container.querySelector('#dsh-panel-work')
  const marker = 'data-dsh-workspace-arriving'
  expect(current.hasAttribute(marker)).toBe(false)
  const plugins = rail.querySelector('[data-workspace-route="/plugins"]')
  await act(async () => plugins.click())
  expect(current.hasAttribute(marker)).toBe(true)
  expect(rail.hasAttribute(marker)).toBe(false)
  const finish = new Event('animationend')
  Object.defineProperty(finish, 'animationName', { value: 'dsh-workspace-content-arrival' })
  current.dispatchEvent(finish)
  expect(current.hasAttribute(marker)).toBe(false)
  await act(async () => plugins.click())
  expect(current.hasAttribute(marker)).toBe(false)
  await act(async () => rail.querySelector('[data-workspace-route="/chat"]').click())
  expect(current.hasAttribute(marker)).toBe(true)
  expect(container.querySelector('.dshWorkspaceRail')).toBe(rail)
})

it('keeps a lazy workspace loading state still and animates only the latest rendered page', async () => {
  const pages = Promise.withResolvers()
  const view = await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true, loadWorkspacePages: () => pages.promise
  })
  const marker = 'data-dsh-workspace-arriving'
  await act(async () => view.controller.navigate('/templates'))
  expect(container.querySelector('.dshWorkspacePages [role=status]')).not.toBeNull()
  expect(container.querySelector('.dshWorkspacePages').hasAttribute(marker)).toBe(false)
  await act(async () => view.controller.navigate('/templates/finance'))
  await act(async () => pages.resolve({ WorkspacePages: ({ path }) => React.createElement('main', null, path) }))
  const content = container.querySelector('.dshWorkspacePages')
  expect(content.textContent).toBe('/templates/finance')
  expect(content.hasAttribute(marker)).toBe(true)
})

it('keeps navigation mounted and operable across native plugins, enterprise apps and chat', async () => {
  const view = await mount(true, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  await view.navigation([{ id: 'apps', label: 'Apps', path: '/apps', primary: true, active: false }], '/')
  for (const panelId of ['plugins', 'schedules']) {
    const panel = await view.registerPanelMenu(panelId)
    await panel.enable()
  }
  const rail = container.querySelector('.dshWorkspaceRail')
  const account = container.querySelector('[data-workspace-account-slot=compact]')
  expect(rail).not.toBeNull()
  expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  expect(container.querySelector('.dshWorkspaceDirectory')).toBeNull()
  expect(account).not.toBeNull()
  for (const [panelId, path] of [['plugins', '/plugins'], ['schedules', '/panel/schedules']]) {
    const entry = rail.querySelector(`[data-workspace-route="${path}"]`)
    expect(entry).not.toBeNull()
    await act(async () => entry.click())
    expect(view.controller.snapshot()).toMatchObject({ workspacePath: path, workspaceNative: true, activePanelId: panelId })
    expect(container.querySelector('.dshWorkspaceRail')).toBe(rail)
    expect(container.querySelector('[data-workspace-account-slot=compact]')).toBe(account)
    expect(entry.getAttribute('aria-current')).toBe('page')
    expect(document.body.hasAttribute('data-dsh-workspace-native')).toBe(false)
  }
  expect(rail.querySelector('[data-workspace-route="/panel/schedules"]').getAttribute('aria-current')).toBe('page')
  const open = async path => {
    const entry = rail.querySelector(`[data-workspace-route="${path}"]`)
    await act(async () => entry.click())
    expect(container.querySelector('.dshWorkspaceRail')).toBe(rail)
    expect(rail.hasAttribute('inert')).toBe(false)
    expect(container.querySelector('[data-workspace-account-slot=compact]')).toBe(account)
    expect(entry.getAttribute('aria-current')).toBe('page')
  }
  await open('/apps')
  expect(window.dshEnterpriseChat.openPage).toHaveBeenLastCalledWith('apps')
  const remote = container.querySelector('#dsh-panel-remote')
  expect(remote.dataset.dshRemoteModule).toBe('apps')
  const app = { kind: 'app', slug: 'fixture-app' }
  await view.pushState({ path: '/apps', hostedApp: { ...app, phase: 'loading' } })
  const hostedHeader = remote.querySelector('.dshHostedAppHeader')
  const back = hostedHeader.querySelector('.dshHostedAppBack')
  expect(back.textContent).toBe('Back to App Center')
  expect(back.disabled).toBe(false)
  expect(remote.querySelector('[role=status]').textContent).toBe('Opening app…')
  expect(hostedHeader.style.getPropertyValue('--dsh-hosted-content-inset')).toBe('')
  await view.pushState({ hostedApp: { ...app, phase: 'ready' } })
  await view.pushState({ hostedApp: { ...app, phase: 'ready', contentInset: 263 } })
  expect(remote.querySelector('.dshHostedAppBack')).toBe(back)
  expect(remote.querySelector('[role=status]')).toBeNull()
  expect(hostedHeader.style.getPropertyValue('--dsh-hosted-content-inset')).toBe('')
  await open('/apps')
  expect(window.dshEnterpriseChat.closeHostedApp).toHaveBeenCalledOnce()
  expect(container.querySelector('#dsh-panel-remote .dshHostedAppHeader')).toBeNull()
  await open('/chat')
  expect(container.querySelector('.dshChatSidebarNew button').textContent).toBe('New session')
  await act(async () => view.controller.open('cloud-a'))
  expect(window.dshEnterpriseChat.open).toHaveBeenLastCalledWith('cloud-a')
  expect(rail.querySelector('[data-workspace-route="/chat"]').getAttribute('aria-current')).toBe('page')
  await open('/plugins')
  expect(view.controller.snapshot().activePanelId).toBe('plugins')
  await open('/chat')
  expect(container.querySelector('.dshWorkspaceRail [data-workspace-route="/chat"]').getAttribute('aria-current')).toBe('page')
  expect(container.querySelector('.dshChatSidebarNew button')).not.toBeNull()
})

it('tracks registered panels, localized names and active routes in the global sidebar', async () => {
  const view = await mount(false, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  const id = 'extension.board'
  const route = `/panel/${id}`
  const side = () => container.querySelector(`.dshWorkspaceRail [data-workspace-route="${route}"]`)
  const plugin = await view.registerPanelMenu(id)
  expect(side()).toBeNull()
  await plugin.enable()
  expect(side().textContent).toBe('Extension board')
  expect(side().querySelector('[data-plugin-icon]').dataset.pluginIcon).toBe(id)
  await view.locale('zh')
  expect(side().textContent).toBe('扩展看板')
  await act(async () => side().click())
  expect(view.controller.snapshot()).toMatchObject({ workspacePath: route, workspaceNative: true, activePanelId: id })
  expect(side().getAttribute('aria-current')).toBe('page')
  await plugin.disable()
  expect(view.controller.snapshot()).toMatchObject({ workspacePath: '/chat', workspaceNative: false, activePanelId: null })
  expect(side()).toBeNull()
  await plugin.enable()
  expect(side()).not.toBeNull()
  await plugin.remove()
  expect(side()).toBeNull()
})

it.each([
  { order: 'before', locale: 'zh', chatLabel: '对话' },
  { order: 'after', locale: 'en', chatLabel: 'Chat' }
])('puts Bot second when it registers $order other plugins ($locale)', async ({ order, locale, chatLabel }) => {
  const view = await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true, localized: true,
    chatControls: {
      ChatNewSession: () => null, ChatSegment: () => null,
      MultiAgentNavIcon: () => React.createElement('canvas', { 'data-test-agent-avatar': '' })
    }
  })
  await view.locale(locale)
  const activeNav = () => container.querySelector('.dshWorkspaceRail:not([inert]), .dshWorkspaceDirectory:not([inert])')
  const routes = () => [...activeNav().querySelectorAll('[data-workspace-route]')].map(button => button.dataset.workspaceRoute)
  const baseRoutes = ['/chat', '/knowledge', '/channel', '/apps', '/capabilities']
  const pluginRoutesWithoutBot = ['/chat', '/project-board', '/ai-image-generation', '/ai-chat', '/knowledge', '/channel', '/plugins', '/apps', '/capabilities']
  const menuRoutes = ['/chat', '/multi-agent-chat', '/project-board', '/ai-image-generation', '/ai-chat', '/knowledge', '/channel', '/plugins', '/apps', '/capabilities']
  const botRoute = '/multi-agent-chat'
  const botButton = () => activeNav().querySelector(`[data-workspace-route="${botRoute}"]`)
  const avatars = () => container.querySelectorAll('[data-test-agent-avatar]')
  // A footer contribution must actually expose the plugin's surface actions.
  const removeIncompatible = await view.footerAction({ id: 'bot-return', inject: () => ({}) }, () => null)
  expect(routes()).toEqual(baseRoutes)
  expect(avatars()).toHaveLength(0)
  await removeIncompatible()
  let bot
  if (order === 'before') bot = await view.registerBot('agent')
  for (const id of ['plugins', 'super-kanban', 'copylee-image-gen.paintings', 'code-workbench-layout']) {
    const panel = await view.registerPanelMenu(id)
    await panel.enable()
  }
  if (order === 'after') {
    expect(routes()).toEqual(pluginRoutesWithoutBot)
    bot = await view.registerBot('agent')
  }
  expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
  expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  expect(routes()).toEqual(menuRoutes)
  expect(activeNav().querySelector('[data-workspace-route="/chat"]').getAttribute('aria-label')).toBe(chatLabel)
  expect(botButton().getAttribute('aria-label')).toBe('Bot')
  expect(botButton().textContent).toContain('Bot')
  expect(avatars()).toHaveLength(1)
  expect(botButton().contains(avatars()[0])).toBe(true)
  await act(async () => botButton().click())
  expect(bot.setSurface).toHaveBeenLastCalledWith('bot')
  expect(view.controller.snapshot()).toMatchObject({ workspacePath: botRoute, workspaceNative: true })
  expect(botButton().getAttribute('aria-current')).toBe('page')
  await act(async () => activeNav().querySelector('[data-workspace-route="/chat"]').click())
  expect(bot.surface.getSnapshot().mode).toBe('agent')
  await act(async () => botButton().click())
  await bot.remove()
  expect(routes()).toEqual(pluginRoutesWithoutBot)
  expect(avatars()).toHaveLength(0)
  expect(view.controller.snapshot()).toMatchObject({ workspacePath: '/chat', workspaceNative: false })
})

it('places the AI Chat switch in the conversation area and keeps login gating and the original sidebar lists', async () => {
  const view = await mount(false, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  expect(container.querySelector('.dshWorkspaceModePicker')).not.toBeNull()
  await act(async () => view.controller.navigate('/chat'))
  expect(view.selected()).toBe('work')
  expect(container.querySelector('.dshWorkspaceToolbar .dshWorkspaceModePicker')).toBeNull()
  expect(container.querySelectorAll('.dshModes .dshWorkspaceModePicker button')).toHaveLength(2)
  expect(container.querySelector('.dshWorkspaceModePicker [data-dsh-picker-title]').textContent).toBe('New session')
  expect(container.querySelector('.dshModesHeader')).toBeNull()
  const newSession = container.querySelector('.dshChatSidebarNew button')
  expect(newSession.textContent).toBe('New session')
  expect(container.querySelector('.dshChatSidebarNew')).not.toBeNull()
  expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  expect(container.querySelector('.dshModes .dshWorkspaceModePicker')).not.toBeNull()
  expect(container.querySelector('[data-project]')).not.toBeNull()
  expect(container.querySelector('[data-local-row]')).not.toBeNull()
  expect(container.querySelector('.dshRecentHistory')).not.toBeNull()
  expect(container.querySelector('.dshSidebarBotRow')).toBeNull()
  expect(container.querySelector('aside nav [data-navigation-id]')).toBeNull()
  expect([...container.querySelectorAll('aside')].map(el => el.textContent).join('')).toContain('Account')
  expect(container.querySelector('aside [data-workspace-account-slot]')).toBeNull()
  expect(container.querySelector('.dshWorkHistoryDock')).toBeNull()
  const draft = view.draft()
  await view.click('chat')
  expect(document.querySelector('[aria-modal=true]')).not.toBeNull()
  expect(view.selected()).toBe('work')
  await view.account(true)
  expect(view.selected()).toBe('chat')
  expect(view.controller.snapshot().workspacePath).toBe('/chat')
  expect(container.querySelector('.dshRecentHistory').textContent).toContain('Cloud chat')
  await act(async () => newSession.click())
  expect(window.dshEnterpriseChat.open).toHaveBeenLastCalledWith('new')
  expect(container.querySelector('.dshRecentHistory [data-local-row]')).not.toBeNull()
  await view.click('work')
  expect(view.draft()).toBe(draft)
  await act(async () => view.controller.open('cloud-a'))
  expect(window.dshEnterpriseChat.open).toHaveBeenLastCalledWith('cloud-a')
  expect(view.selected()).toBe('chat')
  expect(container.querySelector('.dshWorkspaceModePicker')).not.toBeNull()
  await act(async () => container.querySelector('[data-local-row]').click())
  expect(view.selected()).toBe('work')
  await view.click('chat')
  await view.account(false, 2)
  expect(view.selected()).toBe('work')
  expect(view.controller.snapshot().workspacePath).toBe('/chat')
  expect(container.querySelector('.dshRecentHistory')).not.toBeNull()
})

it('keeps the native dock and draft mounted while left navigation, the right control and route owners change', async () => {
  // Model Harness's owner nodes. Its collapsed control is portalled through
  // the real session toolbar; its close control lives in the open extension.
  function HarnessWork({ content, SessionToolbar }) {
    const [open, setOpen] = React.useState(false)
    const center = React.useRef(null)
    React.useLayoutEffect(() => {
      center.current.closest('.pI_x6G_frame')?.toggleAttribute('data-rightbar-collapsed', !open)
    }, [open])
    return React.createElement(React.Fragment, null,
      React.createElement('div', { className: 'pI_x6G_centerCol', ref: center },
        React.createElement(SessionToolbar, { row: !open && React.createElement('button', {
          'data-sidebar-right-expand': '', onClick: () => setOpen(true)
        }, 'Open extension') }), content),
      React.createElement('aside', { 'data-rightbar-col': '' },
        React.createElement('div', { 'data-sidebar-right-session': 'draft' },
          React.createElement('div', { 'data-sidebar-right-session': 'draft', 'data-sidebar-right-panel': 'push', 'data-sidebar-right-open': open ? '' : undefined },
            open && React.createElement('button', { onClick: () => setOpen(false) }, 'Close extension')))))
  }
  const view = await mount(true, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true,
    renderWork: (content, SessionToolbar) => React.createElement(HarnessWork, { content, SessionToolbar })
  })
  const frame = container
  expect(frame.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  const modes = frame.querySelector('.dshModes')
  const dock = frame.querySelector('[data-rightbar-col]')
  const nativeDock = () => modes.hasAttribute('data-workspace-native-dock')
  const draft = view.draft()
  draft.value = 'Unsaved text'
  expect(nativeDock()).toBe(true)
  const panel = await view.registerPanelMenu('plugins')
  await panel.enable()
  await view.navigation([{ id: 'apps', label: 'Apps', path: '/apps' }], '/')
  await act(async () => view.controller.navigate('/chat'))
  expect(nativeDock()).toBe(true)
  const workPanel = frame.querySelector('#dsh-panel-work')
  let workWidth = 920
  modes.getBoundingClientRect = () => new DOMRect(200, 48, workWidth, 700)
  const narrowDock = () => modes.hasAttribute('data-workspace-narrow-dock')
  await view.resize(modes)
  expect(narrowDock()).toBe(false)
  expect(frame.querySelectorAll('[data-sidebar-right-expand]')).toHaveLength(1)
  expect(frame.style.getPropertyValue('--dsh-workspace-dock-preference')).toBe('420px')
  await act(async () => workPanel.querySelector('[data-sidebar-right-expand]').click())
  expect(frame.hasAttribute('data-rightbar-collapsed')).toBe(false)
  expect(dock.querySelector('[data-sidebar-right-open]')).not.toBeNull()
  expect(workPanel.querySelector('[data-sidebar-right-expand]')).toBeNull()
  const close = dock.querySelector('button')
  close.focus()
  // At the macOS minimum window width the two left rails leave about 704px.
  // The old threshold left barely 100px for the entire dock.
  for (const width of [639, 640, 704, 919, 920, 1060, 580]) {
    workWidth = width
    await view.resize(modes)
    expect(narrowDock()).toBe(width < 920)
    expect(document.activeElement).toBe(close)
    expect(dock.querySelector('[data-sidebar-right-open]')).not.toBeNull()
  }
  expect(dock.querySelector('[data-sidebar-right-open]')).not.toBeNull()
  for (const route of ['/plugins', '/apps']) {
    await act(async () => frame.querySelector(`.dshWorkspaceRail [data-workspace-route="${route}"]`).click())
    expect(nativeDock()).toBe(false)
    expect(narrowDock()).toBe(false)
    expect(frame.style.getPropertyValue('--dsh-workspace-dock-preference')).toBe('')
    expect(view.draft()).toBe(draft)
    expect(frame.querySelector('[data-rightbar-col]')).toBe(dock)
  }
  await act(async () => view.controller.navigate('/chat'))
  expect(nativeDock()).toBe(true)
  expect(draft.value).toBe('Unsaved text')
  await act(async () => dock.querySelector('button').click())
  expect(dock.querySelector('[data-sidebar-right-open]')).toBeNull()
  expect(frame.hasAttribute('data-rightbar-collapsed')).toBe(true)
  expect(frame.querySelectorAll('[data-sidebar-right-expand]')).toHaveLength(1)
  await view.click('chat')
  expect(nativeDock()).toBe(false)
  expect(frame.style.getPropertyValue('--dsh-workspace-dock-preference')).toBe('')
})

it('derives the Work dock width from AppFrame columns when the slot omits rightbarWidth', async () => {
  const view = await mount(true, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true,
    omitRightbarWidth: true,
    columns: 'minmax(400px, 1fr) minmax(0px, 756px)',
    renderWork: content => React.createElement('div', { className: 'pI_x6G_centerCol' }, content),
  })
  const frame = container
  expect(frame.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  const modes = frame.querySelector('.dshModes')
  const workPanel = frame.querySelector('#dsh-panel-work')
  expect(modes.hasAttribute('data-workspace-native-dock')).toBe(true)
  expect(frame.style.getPropertyValue('--dsh-workspace-dock-preference')).toBe('756px')
  expect(workPanel.style.getPropertyValue('--dsh-work-rightbar-width')).toBe('756px')
  await act(async () => view.click('chat'))
  expect(frame.style.getPropertyValue('--dsh-workspace-dock-preference')).toBe('')
})

it('keeps the session actions inside the Work panel instead of the caption toolbar', async () => {
  const action = vi.fn()
  const view = await mount(false, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true, sessionToolbar: action })
  const inlineAction = () => container.querySelector('#dsh-panel-work [data-test-session-action]')
  expect(container.querySelector('[data-workspace-session-toolbar]')).toBeNull()
  expect(inlineAction()?.textContent).toBe('Session action')
  await act(async () => inlineAction().click())
  expect(action).toHaveBeenCalledOnce()
  await act(async () => view.controller.navigate('/model'))
  expect(container.querySelector('[data-workspace-session-toolbar]')).toBeNull()
  expect(inlineAction()?.textContent).toBe('Session action')
})

it.each([false, true])('keeps macOS session actions in the Work panel with fullscreen=%s', async fullscreen => {
  document.documentElement.dataset.platform = 'darwin'
  if (fullscreen) document.documentElement.dataset.fullscreen = 'true'
  const action = vi.fn()
  const view = await mount(false, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true, sessionToolbar: action })
  const inlineAction = () => container.querySelector('#dsh-panel-work [data-test-session-action]')
  expect(container.querySelector('[data-workspace-session-toolbar]')).toBeNull()
  expect(inlineAction()?.textContent).toBe('Session action')
  expect(container.querySelectorAll('[data-test-session-action]')).toHaveLength(1)
  await act(async () => inlineAction().click())
  expect(action).toHaveBeenCalledOnce()
  await act(async () => view.controller.navigate('/model'))
  expect(container.querySelector('[data-workspace-session-toolbar]')).toBeNull()
  expect(inlineAction()?.textContent).toBe('Session action')
})

it.each([false, true])('opens a new cloud chat in Chat mode when another starter is already registered (%s)', async existingDecision => {
  const startSession = vi.fn()
  const existingStarter = vi.fn(() => existingDecision)
  const view = await mount(true, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true, startSession, sessionStarter: existingStarter
  })
  await view.click('chat')
  expect(view.selected()).toBe('chat')
  window.dshEnterpriseChat.open.mockClear()
  const button = container.querySelector('.dshChatSidebarNew button')
  expect(button).not.toBeNull()
  await act(async () => button.click())
  expect(window.dshEnterpriseChat.open).toHaveBeenLastCalledWith('new')
  expect(existingStarter).not.toHaveBeenCalled()
  expect(startSession).not.toHaveBeenCalled()
})

it('passes the native new session action and shortcut to the sidebar compose row', async () => {
  const startSession = vi.fn()
  const view = await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true, startSession, chatControls: { ChatSegment: () => null }
  })
  await act(async () => view.controller.navigate('/chat'))
  await view.workSession(false)
  const button = container.querySelector('.dshChatSidebarNew button')
  expect(button.textContent).toBe('New session')
  expect(button.getAttribute('aria-label')).toBe('Start a new session')
  expect(button.getAttribute('aria-keyshortcuts')).toBe('Meta+N')
  startSession.mockClear()
  await act(async () => button.click())
  expect(startSession).toHaveBeenCalledTimes(1)
})

it('opens a work session when the sidebar slot passes a tooltip as its child', async () => {
  const startSession = vi.fn()
  const view = await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true, wrappedSession: true, startSession
  })
  await act(async () => view.controller.navigate('/chat'))
  await view.workSession(false)
  const button = container.querySelector('.dshChatSidebarNew button')
  startSession.mockClear()
  await act(async () => button.click())
  expect(startSession).toHaveBeenCalledOnce()
  expect(button.getAttribute('aria-keyshortcuts')).toBe('Meta+N')
  await act(async () => view.controller.navigate('/lab'))
  expect(container.querySelector('[data-tooltip] [data-navigation-id="new"]')).not.toBeNull()
})

it('starts a new Work session when the sidebar wraps its native action in a tooltip element', async () => {
  const startSession = vi.fn()
  const view = await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true, startSession, tooltipSessionAction: true,
    chatControls: { ChatSegment: () => null }
  })
  await act(async () => view.controller.navigate('/chat'))
  await view.workSession(false)
  const button = container.querySelector('.dshChatSidebarNew button')
  expect(button?.textContent).toBe('New session')
  await act(async () => button.click())
  expect(startSession).toHaveBeenCalledTimes(1)
})

it('creates a fresh Work session for every New Session action even when a blank session is open', async () => {
  const createSession = vi.fn(async () => `fresh-${createSession.mock.calls.length}`)
  const openSession = vi.fn()
  const startSession = vi.fn()
  const view = await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true, startSession, createSession, openSession
  })
  const draft = view.draft()
  draft.value = 'Unsent draft'
  const clickNew = () => container.querySelector('.dshChatSidebarNew button').click()
  await act(async () => { clickNew(); clickNew() })
  await view.startSession()
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
  expect(startSession).not.toHaveBeenCalled()
  expect(createSession).toHaveBeenCalledTimes(3)
  expect(createSession.mock.calls).toEqual([[{ workspaceId: 'work' }], [{ workspaceId: 'work' }], [{ workspaceId: 'work' }]])
  expect(openSession.mock.calls).toEqual([
    ['fresh-1', 'explicit-session'],
    ['fresh-2', 'explicit-session'],
    ['fresh-3', 'explicit-session']
  ])

  await view.startSession('another-workspace')
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
  expect(createSession).toHaveBeenLastCalledWith({ workspaceId: 'another-workspace' })
  expect(openSession).toHaveBeenLastCalledWith('fresh-4', 'explicit-session')
})

it.each([
  { pendingSubmissions: [{ requestId: 'sending' }] },
  { awaitingFirstTurn: true },
  { running: true }
])('starts a fresh Work session when a blank summary has activity %j', async activity => {
  const startSession = vi.fn()
  const view = await mount(false, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true, startSession })
  await view.workLive(activity)
  await view.startSession()
  expect(startSession).toHaveBeenCalledOnce()
})

it('allows New Session when Work has no selected session', async () => {
  const startSession = vi.fn()
  const view = await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true, startSession, sessionList: { phase: 'ready', byId: {} }
  })
  await view.startSession()
  expect(startSession).toHaveBeenCalledOnce()
})

it('keeps the conversation mode switch available on the AI Chat route', async () => {
  const view = await mount(true, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  const picker = () => container.querySelector('.dshModes .dshWorkspaceModePicker')
  await act(async () => view.controller.navigate('/chat'))
  expect(picker()).not.toBeNull()
  await view.workLive({ pendingSubmissions: [{ requestId: 'sending' }] })
  expect(picker()).not.toBeNull()
  await view.workLive({ pendingSubmissions: [], blank: false })
  expect(picker()).not.toBeNull()
  await act(async () => container.querySelector('.dshChatSidebarNew button').click())
  await view.workLive({ blank: true })
  expect(picker()).not.toBeNull()
  await view.click('chat')
  expect(picker()).not.toBeNull()
  await view.cloudLanding(false)
  expect(picker()).not.toBeNull()
  await view.cloudLanding(true)
  expect(picker()).not.toBeNull()
})

it('keeps native Chat below the mode switch after the landing screen is replaced', async () => {
  let switchHeight = 48
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const x = document.body.dataset.dshWorkspaceNavDensity === 'compact' ? 152 : 368
    const card = new DOMRect(x, 60, 1248 - x, 680)
    if (this.id === 'dsh-panel-chat') return card
    if (this.classList.contains('dshWorkspaceModePicker')) return new DOMRect(card.x, card.y, card.width, switchHeight)
    return new DOMRect()
  })
  const view = await mount(true, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  await act(async () => view.controller.navigate('/chat'))
  const picker = container.querySelector('.dshModes > .dshWorkspaceModePicker')
  const chatTab = picker.querySelector('#dsh-mode-chat')
  chatTab.focus()
  await view.click('chat')
  expect(document.activeElement).toBe(chatTab)
  expect(container.querySelector('.dshModes > .dshWorkspaceModePicker')).toBe(picker)
  const bounds = () => {
    const presentation = window.dshEnterpriseChat.present.mock.lastCall[0]
    expect(presentation.radius).toBe(0)
    return presentation.bounds
  }
  expect(bounds()).toEqual({ x: 152, y: 108, width: 1096, height: 632 })
  expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  expect(bounds()).toEqual({ x: 152, y: 108, width: 1096, height: 632 })
  switchHeight = 56
  await view.resize(picker)
  expect(bounds()).toEqual({ x: 152, y: 116, width: 1096, height: 624 })
  await view.cloudLanding(false)
  expect(container.querySelector('.dshWorkspaceModePicker')).toBe(picker)
  expect(bounds()).toEqual({ x: 152, y: 116, width: 1096, height: 624 })
})

it('matches Chat and Subscriptions to the workspace canvas across navigation and theme changes and keeps the settings palette', async () => {
  const computedStyle = globalThis.getComputedStyle
  vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(element => {
    const token = /^var\((--[\w-]+), rgb\(1, 2, 3\)\)$/.exec(element.style?.color)?.[1]
    if (!token) return computedStyle(element)
    const dark = document.body.hasAttribute('data-ds-dark-theme')
    return { color: token === '--dsh-workspace-main-surface'
      ? (dark ? 'rgb(53, 54, 56)' : 'rgb(245, 246, 247)')
      : (dark ? 'rgb(44, 44, 46)' : 'rgb(255, 255, 255)') }
  })
  const view = await mount(true, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  const present = window.dshEnterpriseChat.present
  await act(async () => view.controller.navigate('/chat'))
  await view.click('chat')
  expect(present.mock.lastCall[0]).toMatchObject({ workspaceCard: true, palette: { surface: [245, 246, 247] } })
  await view.navigation([{ id: 'channel', label: 'Subscriptions', path: '/channel' }], '/c/new')
  const openSubscriptions = () => act(async () => view.controller.openRemoteModule('channel'))
  await openSubscriptions()
  expect(window.dshEnterpriseChat.openPage).toHaveBeenLastCalledWith('channel')
  expect(container.querySelector('#dsh-panel-remote').dataset.dshRemoteModule).toBe('channel')
  expect(present.mock.lastCall[0]).toMatchObject({ visible: true, theme: 'light', palette: { surface: [245, 246, 247] } })
  expect(present.mock.lastCall[0]).not.toHaveProperty('workspaceCard')
  await act(async () => document.body.setAttribute('data-ds-dark-theme', ''))
  expect(present.mock.lastCall[0]).toMatchObject({ theme: 'dark', palette: { surface: [53, 54, 56] } })
  await act(async () => view.controller.navigate('/chat'))
  expect(container.querySelector('#dsh-panel-remote')).toBeNull()
  await view.click('chat')
  expect(present.mock.lastCall[0]).toMatchObject({ workspaceCard: true, palette: { surface: [53, 54, 56] } })
  await openSubscriptions()
  expect(present.mock.lastCall[0]).toMatchObject({ visible: true, theme: 'dark', palette: { surface: [53, 54, 56] } })
  await act(async () => {
    window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: true } }))
    window.dispatchEvent(new CustomEvent('dsh-desktop:settings-surface', { detail: { section: 'tools', bounds: { x: 200, y: 80, width: 500, height: 400 } } }))
  })
  expect(present.mock.lastCall[0]).toMatchObject({ settings: 'tools', palette: { surface: [44, 44, 46] } })
  expect(present.mock.lastCall[0]).not.toHaveProperty('workspaceCard')
})

it('rejects removed page links and keeps registered panels accessible through native selection', async () => {
  const { navigation, registerPanel, selectPanel } = await mountWorkspaceRoutes()
  for (const [path, panel] of [
    ['/ai-chat', 'code-workbench-layout'],
    ['/ai-image-generation', 'copylee-image-gen.paintings'],
    ['/project-board', 'super-kanban']
  ]) {
    navigation.navigate(path)
    expect(navigation.snapshot()).toMatchObject({ workspacePath: '/chat', activePanelId: null })
    const remove = registerPanel(panel)
    navigation.navigate(path)
    navigation.navigate(path + '?preview=1')
    expect(navigation.snapshot()).toMatchObject({ workspacePath: '/chat', activePanelId: null })
    selectPanel(panel)
    expect(navigation.snapshot()).toMatchObject({ workspacePath: path, workspaceNative: true, activePanelId: panel })
    selectPanel(null)
    expect(navigation.snapshot()).toMatchObject({ workspacePath: '/chat', workspaceNative: false, activePanelId: null })
    remove()
  }
})

it('preserves the global navigation when a plugin selects an unlisted detail panel', async () => {
  const view = await mount(false, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  const rail = container.querySelector('.dshWorkspaceRail')
  const panelId = 'extension/detail'
  await act(async () => { view.registerPanel(panelId) })
  await view.panel(panelId)
  expect(view.controller.snapshot()).toMatchObject({ activePanelId: panelId, workspaceNative: true })
  expect(container.querySelector('.dshWorkspaceRail')).toBe(rail)
  expect(rail.hasAttribute('inert')).toBe(false)
  expect(container.querySelector('#dsh-panel-work').hidden).toBe(false)
  await act(async () => rail.querySelector('[data-workspace-route="/chat"]').click())
  expect(view.controller.snapshot()).toMatchObject({ workspacePath: '/chat', activePanelId: null })
})

it('stays on the selected chat when an earlier enterprise navigation report arrives', async () => {
  const view = await mount(true, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  await act(async () => view.controller.openRemoteModule('knowledge'))
  expect(view.controller.snapshot().workspacePath).toBe('/knowledge')
  expect(window.dshEnterpriseChat.openPage).toHaveBeenCalledTimes(1)
  expect(window.dshEnterpriseChat.openPage).toHaveBeenLastCalledWith('knowledge')
  await act(async () => view.controller.navigate('/chat'))
  window.dshEnterpriseChat.openPage.mockClear()
  await view.navigation([{ id: 'knowledge', label: 'Knowledge', path: '/knowledge' }])
  expect(view.controller.snapshot().workspacePath).toBe('/chat')
  expect(window.dshEnterpriseChat.openPage).not.toHaveBeenCalled()
})

it('opens the fixed web menu entries even when the account report omits them', async () => {
  const view = await mount(true, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  const rail = container.querySelector('.dshWorkspaceRail')
  for (const [route, moduleId] of [['/knowledge', 'knowledge'], ['/channel', 'channel'], ['/apps', 'apps'], ['/capabilities', 'capabilities']]) {
    await act(async () => rail.querySelector(`[data-workspace-route="${route}"]`).click())
    expect(view.controller.snapshot()).toMatchObject({ workspacePath: route, remotePageId: moduleId, mode: 'chat' })
    expect(window.dshEnterpriseChat.openPage).toHaveBeenLastCalledWith(moduleId)
  }
  await view.navigation([{ id: 'knowledge', label: 'Knowledge', path: '/knowledge', primary: true, active: false }])
  expect(view.controller.snapshot()).toMatchObject({ workspacePath: '/capabilities', remotePageId: 'capabilities' })
})

it('keeps workspace routes until the user explicitly enters the Bot and releases it on exit or unload', async () => {
  const { navigation, registerBot } = await mountWorkspaceRoutes()
  const initial = await registerBot('bot')
  expect(initial.setSurface).toHaveBeenCalledWith('agent')
  expect(navigation.snapshot().workspacePath).toBe('/chat')
  await initial.remove()
  navigation.navigate('/multi-agent-chat?preview=1')
  const reloaded = await registerBot('bot')
  expect(navigation.snapshot().workspacePath).toBe('/chat')
  expect(reloaded.surface.getSnapshot().mode).toBe('agent')
  navigation.navigate('/multi-agent-chat')
  expect(reloaded.surface.getSnapshot().mode).toBe('agent')
  expect(navigation.snapshot().workspacePath).toBe('/chat')
  reloaded.setSurface('bot')
  expect(navigation.snapshot()).toMatchObject({ workspacePath: '/multi-agent-chat', workspaceNative: true })
  navigation.navigate('/chat')
  expect(reloaded.surface.getSnapshot().mode).toBe('agent')
  expect(navigation.snapshot()).toMatchObject({ workspacePath: '/chat', workspaceNative: false })
  reloaded.setSurface('bot')
  reloaded.setSurface('agent')
  expect(navigation.snapshot()).toMatchObject({ workspacePath: '/chat', workspaceNative: false })
  reloaded.setSurface('bot')
  await reloaded.remove()
  expect(navigation.snapshot()).toMatchObject({ workspacePath: '/chat', workspaceNative: false })
})

it('switches exclusively between workspace panels and the Bot for external host actions', async () => {
  const { navigation, registerBot, registerPanel, selectPanel } = await mountWorkspaceRoutes()
  registerPanel('code-workbench-layout')
  const bot = await registerBot('agent')
  selectPanel('code-workbench-layout')
  bot.setSurface('bot')
  expect(navigation.snapshot()).toMatchObject({ workspacePath: '/multi-agent-chat', workspaceNative: true, activePanelId: null })
  selectPanel('code-workbench-layout')
  expect(bot.surface.getSnapshot().mode).toBe('agent')
  expect(navigation.snapshot()).toMatchObject({ workspacePath: '/ai-chat', workspaceNative: true, activePanelId: 'code-workbench-layout' })
  navigation.openDesktop()
  expect(navigation.snapshot()).toMatchObject({ workspacePath: undefined, workspaceNative: false, activePanelId: null })
  bot.setSurface('bot')
  navigation.openDesktop()
  expect(bot.surface.getSnapshot().mode).toBe('agent')
  expect(navigation.snapshot()).toMatchObject({ workspacePath: undefined, workspaceNative: false, activePanelId: null })
})

it('keeps a newly selected workspace panel when an earlier workbench exit rejects', async () => {
  const { navigation, registerPanel, selectPanel } = await mountWorkspaceRoutes()
  registerPanel('super-kanban')
  const leaving = Promise.withResolvers()
  const workbench = {
    getSnapshot: () => ({ enabled: true, state: { active: 'writer' } }),
    subscribe: () => () => {},
    leave: vi.fn(() => leaving.promise),
    run: vi.fn(report => report.catch(() => {}))
  }
  disposers.push(navigation.bindWorkbench(workbench))
  navigation.navigate('/chat')
  expect(workbench.leave).toHaveBeenCalledOnce()
  selectPanel('super-kanban')
  leaving.reject(new Error('workbench save failed'))
  await Promise.resolve()
  expect(navigation.snapshot()).toMatchObject({ workspacePath: '/project-board', workspaceNative: true, activePanelId: 'super-kanban' })
  expect(workbench.run).not.toHaveBeenCalled()
})

it('opens only the latest session after a superseded workbench exit', async () => {
  const openSession = vi.fn()
  const { navigation } = await mount(false, {}, false, undefined, false, { workspaceRoutes: true, openSession })
  const leaving = Promise.withResolvers()
  const workbench = {
    getSnapshot: () => ({ enabled: true, state: { active: 'writer' } }),
    subscribe: () => () => {},
    leave: () => leaving.promise,
    run: vi.fn()
  }
  const unbind = navigation.bindWorkbench(workbench)
  try {
    const abandoned = navigation.host.openTask('old-session')
    navigation.navigate('/model')
    const current = navigation.host.openTask('current-session')
    expect(openSession).not.toHaveBeenCalled()
    openSession.mockImplementation(() => {
      expect(navigation.snapshot().workspacePath).toBe('/chat')
    })
    leaving.resolve()
    await Promise.all([abandoned, current])
    expect(openSession).toHaveBeenCalledExactlyOnceWith('current-session')
  } finally { unbind() }
})

it('switches from Chat to Work when a workspace session is opened', async () => {
  const openSession = vi.fn()
  const { navigation, uiWorkspace } = await mount(true, {}, false, undefined, false, { workspaceRoutes: true, openSession })
  navigation.select('chat')
  expect(navigation.snapshot()).toMatchObject({ mode: 'chat' })
  uiWorkspace.openSession('local-session')
  expect(openSession).toHaveBeenCalledExactlyOnceWith('local-session')
  expect(navigation.snapshot()).toMatchObject({ mode: 'work', workspacePath: '/chat' })
})

it('lands in AI chat in Work mode on enterprise startup and releases the Bot for explicit enterprise Chat', async () => {
  const { navigation, registerBot } = await mountWorkspaceRoutes(true)
  expect(navigation.snapshot()).toMatchObject({ connected: true, workspacePath: '/chat', mode: 'work' })
  const bot = await registerBot('agent')
  bot.setSurface('bot')
  navigation.select('chat')
  expect(bot.surface.getSnapshot().mode).toBe('agent')
  expect(navigation.snapshot()).toMatchObject({ mode: 'chat', workspacePath: '/chat', workspaceNative: false })
})

it('opens /settings in settings without pushing a page', async () => {
  const { navigation } = await mountWorkspaceRoutes()
  const open = vi.fn()
  window.addEventListener('dsh-desktop:open-settings-section', open)
  disposers.push(() => window.removeEventListener('dsh-desktop:open-settings-section', open))
  navigation.navigate('/model')
  navigation.navigate('/settings')
  expect(open).toHaveBeenCalledOnce()
  expect(open.mock.calls[0][0].detail).toEqual({ id: 'general' })
  expect(navigation.snapshot().workspacePath).toBe('/model')
  navigation.goBack()
  expect(navigation.snapshot().workspacePath).toBe('/chat')
})

it('opens the activity profile page on /ai-profile without opening settings', async () => {
  const { navigation } = await mountWorkspaceRoutes()
  const open = vi.fn()
  window.addEventListener('dsh-desktop:open-settings-section', open)
  disposers.push(() => window.removeEventListener('dsh-desktop:open-settings-section', open))
  navigation.navigate('/model')
  navigation.navigate('/ai-profile')
  expect(open).not.toHaveBeenCalled()
  expect(navigation.snapshot().workspacePath).toBe('/ai-profile')
  navigation.goBack()
  expect(navigation.snapshot().workspacePath).toBe('/model')
})

it('opens General from a settings request without replacing the current conversation', async () => {
  function SettingsSeat() {
    const [section, setSection] = React.useState()
    React.useEffect(() => {
      if (!section) return
      const publish = open => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open } }))
      publish(true)
      return () => publish(false)
    }, [section])
    React.useEffect(() => {
      const open = event => setSection(event.detail.id)
      window.addEventListener('dsh-desktop:open-settings-section', open)
      return () => window.removeEventListener('dsh-desktop:open-settings-section', open)
    }, [])
    return React.createElement(React.Fragment, null,
      React.createElement('button', { 'data-test-account-launcher': '' }, 'Account'),
      section && createPortal(React.createElement('button', {
        role: 'dialog', 'aria-label': section, onClick: () => setSection(undefined)
      }, 'Close'), document.body))
  }
  const view = await mount(false, {}, false, undefined, false, {
    workspaceRoutes: true, renderWorkspace: true, renderSettings: () => React.createElement(SettingsSeat)
  })
  await act(async () => view.controller.navigate('/chat'))
  const toolbar = container.querySelector('.dshWorkspaceToolbar')
  const draft = view.draft()
  const picker = container.querySelector('.dshModes .dshWorkspaceModePicker')
  expect(picker.querySelectorAll('button')).toHaveLength(2)
  expect(toolbar.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  expect(container.querySelector('[data-workspace-account-slot]').dataset.workspaceAccountSlot).toBe('compact')
  await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:open-settings-section', { detail: { id: 'general' } })))
  const dialog = document.body.querySelector('[role="dialog"][aria-label="general"]')
  expect(dialog).not.toBeNull()
  expect(container.querySelector('[data-test-account-launcher]')).not.toBeNull()
  expect(view.controller.snapshot().workspacePath).toBe('/chat')
  expect(view.controller.snapshot().settingsOpen).toBe(true)
  expect(container.querySelector('.dshModes .dshWorkspaceModePicker')).toBe(picker)
  expect(view.draft()).toBe(draft)
  await act(async () => dialog.click())
  expect(document.body.querySelector('[role="dialog"][aria-label="general"]')).toBeNull()
  expect(view.controller.snapshot().settingsOpen).toBe(false)
  expect(container.querySelector('.dshModes .dshWorkspaceModePicker')).toBe(picker)
})

it('shows mode selection on the native landing page and restores it after leaving a workbench', async () => {
  const ui = await mount()
  const draft = ui.draft()
  expect(ui.picker()).not.toBeNull()
  await ui.workbench('writer')
  expect(container.querySelector('.dshModesHeader')).toBeNull()
  await ui.workSession(false)
  await ui.workSession(true)
  expect(ui.picker()).toBeNull()
  await ui.workbench('research')
  expect(ui.picker()).toBeNull()
  await ui.workbench(null)
  expect(ui.picker()).not.toBeNull()
  expect(ui.draft()).toBe(draft)
  expect(draft.value).toBe('retained draft')
})

it('respects a restored workbench, the feature switch and optional service unload/reload', async () => {
  const ui = await mount(false, {}, false, { enabled: true, state: { active: 'writer' } })
  expect(ui.picker()).toBeNull()
  await ui.workbench('writer', false)
  expect(ui.picker()).not.toBeNull()
  await ui.workbench('writer')
  expect(ui.picker()).toBeNull()
  expect(ui.workbenchListenerCount()).toBe(1)
  await ui.unloadWorkbench()
  expect(ui.picker()).not.toBeNull()
  expect(ui.workbenchListenerCount()).toBe(0)
  await ui.workbench('writer')
  expect(ui.picker()).toBeNull()
  expect(ui.workbenchListenerCount()).toBe(1)
})

it('keeps Chat landing navigation available while a workbench is retained in Work', async () => {
  const ui = await mount(true, {}, false, { enabled: true, state: { active: 'writer' } })
  expect(ui.selected()).toBe('chat')
  expect(ui.picker()).not.toBeNull()
  await ui.click('work')
  expect(ui.selected()).toBe('work')
  expect(ui.picker()).toBeNull()
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
})

it.each(['continue', 'dismiss', 'navigate'])('returns to the requested module only after sign-in without cancellation (%s)', async action => {
  const view = await mount(false, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  await act(async () => view.controller.navigate('/knowledge'))
  const dialog = document.querySelector('[role=dialog]')
  expect(dialog.getAttribute('aria-label')).toBe('moduleSignInTitle')
  expect(dialog.textContent).toContain('moduleSignInDescription')
  await act(async () => {
    const key = action === 'dismiss' ? 'continueWork' : 'signIn'
    Array.from(dialog.querySelectorAll('button')).find(button => button.textContent === key).click()
  })
  if (action === 'navigate') await act(async () => view.controller.navigate('/chat'))
  await view.account(true)
  if (action === 'continue') {
    expect(view.controller.snapshot().workspacePath).toBe('/knowledge')
    expect(window.dshEnterpriseChat.openPage).toHaveBeenCalledExactlyOnceWith('knowledge')
  } else {
    expect(window.dshEnterpriseChat.openPage).not.toHaveBeenCalled()
  }
})

it('explains Chat sign-in before opening account settings while keeping the Work draft mounted', async () => {
  const ui = await mount(false, { items: [] })
  expect(ui.selected()).toBe('work')
  const history = container.querySelector('.dshRecentHistory')
  expect(history.textContent).toBe('sidebarLocalWorkProject taskrecentEmpty')
  expect(history.querySelectorAll('button')).toHaveLength(0)
  const draft = ui.draft()
  const open = vi.fn()
  window.addEventListener('dsh-desktop:open-settings-section', open)
  disposers.push(() => window.removeEventListener('dsh-desktop:open-settings-section', open))
  await ui.click('chat')
  expect(open).toHaveBeenCalledTimes(0)
  const dialog = document.querySelector('[role=dialog]')
  expect(dialog.getAttribute('aria-label')).toBe('signInTitle')
  expect(dialog.textContent).toContain('signInDescription')
  await act(async () => [...dialog.querySelectorAll('button')].find(button => button.textContent === 'signIn').click())
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(open.mock.calls[0][0].detail).toEqual({ id: 'enterprise-account' })
  expect(ui.selected()).toBe('work')
  expect(ui.draft()).toBe(draft)
  expect(container.querySelector('#dsh-panel-chat').hidden).toBe(true)
  expect(container.querySelector('#dsh-panel-chat button')).toBeNull()
})
it('opens Chat after enterprise sign-in, respects Work selection on refresh, and returns to Work after logout', async () => {
  const ui = await mount()
  const draft = ui.draft()
  await ui.account(true)
  expect(ui.selected()).toBe('chat')
  await ui.click('work')
  await ui.account(true)
  expect(ui.selected()).toBe('work')
  await ui.click('chat')
  await ui.account(false)
  expect(ui.selected()).toBe('work')
  expect(ui.draft()).toBe(draft)
  expect(draft.value).toBe('retained draft')
})
it('restores the existing enterprise login directly into Chat', async () => {
  const ui = await mount(true)
  expect(ui.selected()).toBe('chat')
  expect(window.dshEnterpriseChat.present).toHaveBeenCalledWith(expect.objectContaining({ visible: true }))
})

it('delivers the active Harness language while settings hides Chat and cleans up its subscription', async () => {
  const ui = await mount(true)
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ locale: 'en' }))
  await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: true } })))
  await ui.locale('zh')
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false, locale: 'zh' }))
  await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: false } })))
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true, locale: 'zh' }))
  expect(ui.localeListenerCount()).toBe(1)
  await act(async () => root.unmount())
  root = undefined
  expect(ui.localeListenerCount()).toBe(0)
  const calls = window.dshEnterpriseChat.present.mock.calls.length
  await ui.locale('en')
  expect(window.dshEnterpriseChat.present).toHaveBeenCalledTimes(calls)
})

it('hides Chat while a sidebar account dialog is open and restores it afterwards', async () => {
  await mount(true)
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:account-dialog-visibility', { detail: { open: true } })))
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:account-dialog-visibility', { detail: { open: false } })))
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
})

it('keeps one shared history across modes and routes records to their owner', async () => {
  const ui = await mount(true)
  const sidebar = container.querySelector('aside')
  expect(sidebar.textContent).toContain('Cloud chat')
  expect(sidebar.textContent).toContain('Local task')
  await act(async () => container.querySelector('[data-local-row]').click())
  expect(ui.selected()).toBe('work')
  expect(container.querySelector('aside')).toBe(sidebar)
  await act(async () => container.querySelector('.dshHistoryRow').click())
  expect(ui.selected()).toBe('chat')
  expect(window.dshEnterpriseChat.open).toHaveBeenLastCalledWith('cloud-a')
  expect(container.querySelector('aside')).toBe(sidebar)
  await ui.account(false)
  expect(sidebar.textContent).not.toContain('Cloud chat')
  expect(sidebar.textContent).toContain('Local task')
  expect([...sidebar.querySelectorAll('.dshRecentHistory button')].map(button => button.textContent)).toEqual(['Local task'])
})
it('creates cloud chats through the shared New Session action and clears the view for settings', async () => {
  const ui = await mount(true)
  let handled
  await act(async () => { handled = ui.navigate('new') })
  expect(handled).toBe(true)
  expect(window.dshEnterpriseChat.open).toHaveBeenCalledWith('new')
  await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: true } })))
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: false } })))
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  await ui.click('work')
  await act(async () => { handled = ui.navigate('new') })
  expect(handled).toBe(false)
  expect(ui.selected()).toBe('work')
})

it('starts a new cloud chat when the shared New Session action runs in Chat mode', async () => {
  const ui = await mount(true)
  expect(ui.selected()).toBe('chat')
  window.dshEnterpriseChat.open.mockClear()
  const handled = await ui.startSession()
  expect(handled).toBe(true)
  expect(window.dshEnterpriseChat.open).toHaveBeenCalledWith('new')
  expect(ui.selected()).toBe('chat')
})

it('interleaves recent cloud and unassigned local rows while projects appear once', async () => {
  const ui = await mount(true)
  const rows = [...container.querySelectorAll('[data-history-kind]')]
  expect(rows.map(row => row.dataset.historyKind)).toEqual(['work', 'chat'])
  expect(container.querySelectorAll('[data-project]')).toHaveLength(1)
  expect(container.querySelector('.dshRecentHistory').textContent).toContain('Project task')
  expect(container.querySelector('[data-local-row]').getAttribute('aria-current')).toBeNull()
  await act(async () => container.querySelector('[data-local-row]').click())
  expect(container.querySelector('[data-local-row]').getAttribute('aria-current')).toBe('page')
  expect(ui.selected()).toBe('work')
})

it('returns focus to the session search button only when Escape leaves the collapsed input focused', async () => {
  await mount(false)
  const sidebar = container.querySelector('aside')
  sidebar.setAttribute('data-dsh-sidebar-root', '')
  const header = document.createElement('div')
  header.setAttribute('data-sidebar-workspace-header', '')
  header.innerHTML = '<button aria-expanded="true">Search</button><input type="text" tabindex="0">'
  sidebar.prepend(header)
  const input = header.querySelector('input')
  const button = header.querySelector('button')
  const draft = container.querySelector('textarea')
  const escape = () => act(async () => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
  input.focus()
  await escape()
  expect(document.activeElement).toBe(input)

  // Harness keeps its search input mounted when closing the search.
  input.addEventListener('keydown', () => {
    button.setAttribute('aria-expanded', 'false')
    input.tabIndex = -1
  })
  await escape()
  expect(document.activeElement).toBe(button)

  button.setAttribute('aria-expanded', 'true')
  input.tabIndex = 0
  input.focus()
  input.addEventListener('keydown', () => draft.focus(), { once: true })
  await escape()
  expect(document.activeElement).toBe(draft)

  header.removeAttribute('data-sidebar-workspace-header')
  button.setAttribute('aria-expanded', 'true')
  input.tabIndex = 0
  input.focus()
  await escape()
  expect(document.activeElement).toBe(input)
})

it('searches cloud titles with local results and keeps archived-only views local', async () => {
  await mount(true, { mode: 'search', query: 'missing phrase', projects: () => null, items: [] })
  expect(container.querySelectorAll('[data-history-kind]')).toHaveLength(0)
  expect(container.textContent).toContain('recentSearchEmpty')
})
it('includes cloud search matches in the shared search collection', async () => {
  await mount(true, { mode: 'search', query: 'CLOUD', projects: () => null, items: [] })
  expect(container.querySelectorAll('[data-history-kind=chat]')).toHaveLength(1)
})
it('preserves archive filtering when cloud history has no archive metadata', async () => {
  await mount(true, { archivedOnly: true })
  expect(container.querySelectorAll('[data-history-kind=chat]')).toHaveLength(0)
  expect(container.querySelectorAll('[data-history-kind=work]')).toHaveLength(1)
})

it('switches modes without a transient light zero-sized presentation', async () => {
  const ui = await mount(true)
  window.dshEnterpriseChat.present.mockClear()
  await ui.click('work')
  expect(window.dshEnterpriseChat.present).toHaveBeenCalledTimes(1)
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  window.dshEnterpriseChat.present.mockClear()
  await ui.click('chat')
  expect(window.dshEnterpriseChat.present).toHaveBeenCalledTimes(1)
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  expect(window.dshEnterpriseChat.open).not.toHaveBeenCalled()
})

it('removes the shared host card only while the enterprise workspace is docked in Chat', async () => {
  const ui = await mount(true)
  const modes = container.querySelector('.dshModes')
  expect(modes.hasAttribute('data-dsh-workspace-dock')).toBe(false)
  await ui.pushState({ workspaceDockOpen: true })
  expect(modes.hasAttribute('data-dsh-workspace-dock')).toBe(true)
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ radius: 0 }))
  await ui.click('work')
  expect(modes.hasAttribute('data-dsh-workspace-dock')).toBe(false)
  await ui.click('chat')
  expect(modes.hasAttribute('data-dsh-workspace-dock')).toBe(true)
  await ui.pushState({ workspaceDockOpen: false })
  expect(modes.hasAttribute('data-dsh-workspace-dock')).toBe(false)
})

it('keeps Chat and Work clear of the dynamically mounted DS Bot column', async () => {
  let tick = 0
  const frames = new Map()
  vi.stubGlobal('requestAnimationFrame', callback => { frames.set(++tick, callback); return tick })
  vi.stubGlobal('cancelAnimationFrame', id => frames.delete(id))
  const advanceFrame = async () => act(async () => {
    const timestamp = ++tick * 16
    for (const [id, callback] of [...frames]) { frames.delete(id); callback(timestamp) }
  })
  const ui = await mount(true)
  const modes = container.querySelector('.dshModes')
  const chat = container.querySelector('#dsh-panel-chat')
  const inset = () => Number.parseFloat(modes.style.getPropertyValue('--dsh-plugin-rail-inset')) || 0
  modes.getBoundingClientRect = () => ({ left: 24 + inset() })
  chat.getBoundingClientRect = () => ({ x: 25 + inset(), y: 100, right: 1000, height: 500 })
  const rail = document.createElement('div')
  rail.className = 'bt-leftcol'
  let width = 280
  let translate = 0
  const motion = { playState: 'finished' }
  rail.getAnimations = () => [motion]
  rail.getBoundingClientRect = () => ({ width, height: 600, right: 12 + width + translate })
  const check = (expectedInset, x) => {
    expect(inset()).toBe(expectedInset)
    expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({
      visible: true, bounds: { x, y: 100, width: 1000 - x, height: 500 }
    }))
  }
  await act(async () => document.body.append(rail))
  await advanceFrame()
  try {
    check(280, 305)
    width = 72
    await ui.resize(rail)
    await advanceFrame()
    check(72, 97)
    await ui.click('work')
    await advanceFrame()
    expect(inset()).toBe(72)
    expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
    width = 280
    await ui.resize(rail)
    await advanceFrame()
    expect(inset()).toBe(280)
    expect(modes.hasAttribute('data-dsh-plugin-rail-inset')).toBe(true)
    motion.playState = 'running'
    rail.dispatchEvent(new Event('transitionrun'))
    translate = -100
    await advanceFrame()
    expect(inset()).toBe(180)
    await ui.click('chat')
    await advanceFrame()
    check(180, 205)
    translate = -200
    await advanceFrame()
    check(80, 105)
    translate = -280
    motion.playState = 'finished'
    await advanceFrame()
    check(0, 25)
    expect(modes.hasAttribute('data-dsh-plugin-rail-inset')).toBe(true)
    expect(frames.size).toBe(0)
  } finally {
    await act(async () => rail.remove())
    await advanceFrame()
  }
  check(0, 25)
  expect(modes.hasAttribute('data-dsh-plugin-rail-inset')).toBe(false)
})

it('coalesces presentation measurements into one animation frame', async () => {
  let tick = 0
  const frames = new Map()
  vi.stubGlobal('requestAnimationFrame', callback => { frames.set(++tick, callback); return tick })
  vi.stubGlobal('cancelAnimationFrame', id => frames.delete(id))
  const advanceFrame = async (timestamp) => act(async () => {
    for (const [id, callback] of [...frames]) { frames.delete(id); callback(timestamp) }
  })
  await mount(true)
  await advanceFrame(0)
  window.dshEnterpriseChat.present.mockClear()
  await act(async () => {
    document.body.setAttribute('data-ds-dark-theme', '')
    document.body.setAttribute('data-dsh-workspace-nav-density', 'compact')
    window.dispatchEvent(new Event('resize'))
  })
  await advanceFrame(16)
  expect(window.dshEnterpriseChat.present).toHaveBeenCalledTimes(1)
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ theme: 'dark' }))
})


it('shows the picker only on the Work landing page and releases the header space on panels and active sessions', async () => {
  const ui = await mount()
  expect(ui.picker()).not.toBeNull()
  await ui.panel('plugins')
  expect(ui.picker()).toBeNull()
  expect(container.querySelector('.dshModesHeader')).toBeNull()
  await ui.panel(null)
  expect(ui.picker()).not.toBeNull()
  await ui.workSession(false)
  expect(ui.picker()).toBeNull()
  await ui.workSession(true)
  expect(ui.picker()).not.toBeNull()
})

it('hides the picker after cloud submission or history navigation and restores it for New Session', async () => {
  const ui = await mount(true)
  expect(ui.picker()).not.toBeNull()
  await ui.cloudSession('cloud-created')
  expect(ui.picker()).toBeNull()
  await act(async () => ui.navigate('new'))
  expect(ui.picker()).not.toBeNull()
  await act(async () => container.querySelector('.dshHistoryRow').click())
  expect(ui.picker()).toBeNull()
})

it('chooses a new Work session when the previously selected local session is active', async () => {
  const ui = await mount(true)
  await ui.workSession(false)
  await ui.click('work')
  expect(ui.selected()).toBe('work')
  expect(ui.picker()).not.toBeNull()
})

it('hides Work mode selection on the local submission echo before catalog admission and restores after rejected send', async () => {
  const ui = await mount()
  expect(ui.picker()).not.toBeNull()
  await ui.workLive({ pendingSubmissions: [{ requestId: 'pending' }] })
  expect(ui.picker()).toBeNull()
  await ui.workLive({ pendingSubmissions: [], blank: false, awaitingFirstTurn: true })
  expect(ui.picker()).toBeNull()
  await ui.workLive({ blank: true, awaitingFirstTurn: false })
  expect(ui.picker()).not.toBeNull()
  await ui.workSession(false)
  expect(ui.liveListenerCount()).toBe(0)
})

it('hides Chat mode selection on pushed local state while the URL is still new', async () => {
  const ui = await mount(true)
  expect(ui.picker()).not.toBeNull()
  await ui.cloudLanding(false)
  expect(ui.picker()).toBeNull()
  await ui.cloudLanding(true)
  expect(ui.picker()).not.toBeNull()
})

it('shares account navigation across Chat and Work and keeps Plugins directly accessible alongside More', async () => {
  const ui = await mount(true)
  await ui.navigation([
    { id: 'knowledge', label: 'Knowledge', path: '/knowledge', primary: true, active: false },
    { id: 'skills', label: 'Skills', path: '/skills', primary: false, active: true }
  ])
  expect(ui.picker()).toBeNull()
  const sidebar = container.querySelector('aside')
  expect(sidebar.textContent).not.toContain('Welcome')
  expect(sidebar.querySelector('[data-navigation-id="web:knowledge"]')).not.toBeNull()
  expect(sidebar.querySelector('[data-navigation-id="web:skills"]').getAttribute('aria-current')).toBe('page')
  const openMore = () => act(async () => sidebar.querySelector('[data-navigation-id=more]').click())
  await openMore()
  expect([...sidebar.querySelectorAll('[role=menuitem]')].map(node => node.textContent)).toEqual(['Reorder navigation'])
  expect(sidebar.querySelector('[role=menuitem] svg[aria-hidden=true]')).not.toBeNull()
  await act(async () => sidebar.querySelector('[data-navigation-id="web:knowledge"]').click())
  expect(window.dshEnterpriseChat.openPage).toHaveBeenLastCalledWith('knowledge')
  await act(async () => sidebar.querySelector('[data-navigation-id=plugins]').click())
  expect(sidebar.querySelector('[data-navigation-id=plugins]').getAttribute('aria-current')).toBe('page')
  expect(sidebar.querySelector('[data-navigation-id=more]').getAttribute('aria-current')).toBeNull()
  expect(ui.selected()).toBe('work')
  expect(ui.picker()).toBeNull()
  await act(async () => sidebar.querySelector('[data-navigation-id="web:skills"]').click())
  expect(window.dshEnterpriseChat.openPage).toHaveBeenLastCalledWith('skills')
  expect(ui.selected()).toBe('chat')
  await ui.account(false)
  expect(sidebar.querySelector('[data-navigation-id=plugins]')).not.toBeNull()
  expect(sidebar.querySelector('[data-navigation-id=more]')).toBeNull()
})

it('opens an enterprise module inside the workspace chrome without unmounting the flat menu', async () => {
  const ui = await mount(true)
  await ui.navigation([
    { id: 'knowledge', label: '知识点', path: '/knowledge', primary: true, active: true }
  ], '/knowledge')
  await act(async () => { await ui.controller.openRemoteModule('knowledge') })
  const state = ui.controller.snapshot()
  expect(state.remotePageId).toBe('knowledge')
  expect(state.workspacePath).toBe('/knowledge')
  expect(state.mode).toBe('chat')
  expect(window.dshEnterpriseChat.openPage).toHaveBeenLastCalledWith('knowledge')
  expect(container.querySelector('#dsh-panel-work').hidden).toBe(true)
  expect(container.querySelector('#dsh-panel-chat').hidden).toBe(true)
  expect(container.querySelector('#dsh-panel-remote').dataset.dshRemoteModule).toBe('knowledge')
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true, workspaceModule: 'knowledge' }))

  await act(async () => { ui.controller.navigate('/') })
  expect(ui.controller.snapshot().remotePageId).toBeUndefined()
  expect(container.querySelector('#dsh-panel-remote')).toBeNull()
  expect(ui.controller.snapshot().workspacePath).toBe('/chat')
})

it('presents a windowed macOS remote module from the rail edge and flush with the window top', async () => {
  document.documentElement.dataset.platform = 'darwin'
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    if (this.id === 'dsh-panel-remote') return new DOMRect(80, 0, 960, 700)
    return new DOMRect()
  })
  const ui = await mount(true, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  await ui.navigation([{ id: 'square', label: 'Discover', path: '/square', primary: true, active: false }])
  await act(async () => { await ui.controller.openRemoteModule('square') })
  expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({
    visible: true, workspaceModule: 'square', bounds: { x: 80, y: 0, width: 960, height: 700 }
  }))
})

it('opens the tools-and-skills module reported as capabilities or legacy skills', async () => {
  const ui = await mount(true)
  await ui.navigation([
    { id: 'capabilities', label: '工具与技能', path: '/capabilities', primary: true, active: true }
  ], '/capabilities')
  await act(async () => { await ui.controller.openRemoteModule('capabilities') })
  expect(ui.controller.snapshot().remotePageId).toBe('capabilities')
  expect(ui.controller.snapshot().workspacePath).toBe('/capabilities')
  expect(window.dshEnterpriseChat.openPage).toHaveBeenLastCalledWith('capabilities')

  await ui.navigation([
    { id: 'skills', label: '工具与技能', path: '/skills', primary: true, active: true }
  ], '/skills')
  await act(async () => { await ui.controller.openRemoteModule('capabilities') })
  expect(ui.controller.snapshot().remotePageId).toBe('skills')
  expect(ui.controller.snapshot().workspacePath).toBe('/skills')
  expect(window.dshEnterpriseChat.openPage).toHaveBeenLastCalledWith('skills')
})

it('keeps an embedded enterprise module through report refreshes and removes it with the account identity', async () => {
  const ui = await mount(true)
  await ui.navigation([
    { id: 'knowledge', label: '知识点', path: '/knowledge', primary: true, active: true }
  ], '/knowledge')
  await act(async () => { await ui.controller.openRemoteModule('knowledge') })
  expect(ui.controller.snapshot().remotePageId).toBe('knowledge')

  await ui.navigation([
    { id: 'skills', label: 'Skills', path: '/skills', primary: true, active: true }
  ], '/skills')
  expect(ui.controller.snapshot().remotePageId).toBe('knowledge')
  expect(ui.controller.snapshot().workspacePath).toBe('/knowledge')

  await act(async () => { await ui.controller.openRemoteModule('skills') })
  expect(ui.controller.snapshot().remotePageId).toBe('skills')
  await ui.account(true, 2)
  expect(ui.controller.snapshot().remotePageId).toBeUndefined()
  expect(ui.controller.snapshot().workspacePath).toBe('/chat')

  await act(async () => { await ui.controller.openRemoteModule('skills') })
  expect(ui.controller.snapshot().remotePageId).toBe('skills')
  await ui.account(false)
  expect(ui.controller.snapshot().remotePageId).toBeUndefined()
  expect(ui.controller.snapshot().workspacePath).toBe('/chat')
})

it('bounds the embedded enterprise view by the workspace content seat', async () => {
  const seat = { x: 240, y: 48, left: 240, top: 48, right: 1240, bottom: 848, width: 1000, height: 800, toJSON: () => ({}) }
  const empty = { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) }
  const original = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    return this.id === 'dsh-panel-remote' ? seat : empty
  }
  try {
    const ui = await mount(true)
    await ui.navigation([
      { id: 'knowledge', label: '知识点', path: '/knowledge', primary: true, active: true }
    ], '/knowledge')
    await act(async () => { await ui.controller.openRemoteModule('knowledge') })
    expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({
      visible: true,
      bounds: expect.objectContaining({ x: 240, y: 48, width: 1000, height: 800 })
    }))
  } finally {
    HTMLElement.prototype.getBoundingClientRect = original
  }
})

const navigationEntries = count => Array.from({ length: count }, (_, index) => ({ id: `page-${index + 1}`, label: `Page ${index + 1}`, active: false }))
const directNavigation = () => [...container.querySelectorAll('nav [data-navigation-id]')].map(node => node.dataset.navigationId)
const orderedNavigation = () => [...document.querySelectorAll('[data-navigation-order-id]')].map(node => node.dataset.navigationOrderId)
async function navigationMenu(label) {
  await act(async () => container.querySelector('[data-navigation-id=more]').click())
  if (label) await act(async () => [...document.querySelectorAll('[role=menuitem]')].find(node => node.textContent === label).click())
}
async function dialogButton(label) {
  await act(async () => [...document.querySelectorAll('[role=dialog] button')].find(node => node.textContent === label).click())
}
async function dragNavigation(from, to) {
  const row = id => document.querySelector(`[data-navigation-order-id="${id}"]`)
  const dataTransfer = { setData: vi.fn() }
  const fire = async (node, type) => act(async () => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
    node.dispatchEvent(event)
  })
  await fire(row(from), 'dragstart')
  await fire(row(to), 'dragover')
  expect(row(to).dataset.dropTarget).toBe('true')
  await fire(row(to), 'drop')
  await fire(row(from), 'dragend')
  expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', from)
}

it('shows five mixed entries directly and highlights More only for an overflow entry', async () => {
  const ui = await mount(true, {}, false, undefined, false, { panels: [{ id: 'files', label: 'Files' }, { id: 'tasks', label: 'Tasks' }] })
  const pages = navigationEntries(4)
  await ui.navigation(pages)
  expect(directNavigation()).toEqual(['plugins', 'web:page-1', 'web:page-2', 'web:page-3', 'web:page-4', 'local:files', 'more'])
  await act(async () => container.querySelector('[data-navigation-id="local:files"]').click())
  expect(ui.selected()).toBe('work')
  expect(container.querySelector('[data-navigation-id="local:files"]').getAttribute('aria-current')).toBe('page')
  expect(container.querySelector('[data-navigation-id=more]').getAttribute('aria-current')).toBeNull()
  await navigationMenu('Tasks')
  expect(container.querySelector('[data-navigation-id=more]').getAttribute('aria-current')).toBe('page')
  await ui.navigation([...pages, { id: 'extra', label: 'Extra', active: true }])
  await act(async () => container.querySelector('[data-navigation-id="web:extra"]').click())
  expect(container.querySelector('[data-navigation-id="web:extra"]').getAttribute('aria-current')).toBe('page')
  expect(container.querySelector('[data-navigation-id=more]').getAttribute('aria-current')).toBeNull()
  await ui.navigation([...pages, { id: 'extra', label: 'Extra' }, { id: 'hidden', label: 'Hidden', active: true }])
  expect(container.querySelector('[data-navigation-id=more]').getAttribute('aria-current')).toBe('page')
  await navigationMenu()
  expect([...container.querySelectorAll('[role=menuitem]')].map(node => node.textContent)).toEqual(['Hidden', 'Files', 'Tasks', 'Reorder navigation'])
  await act(async () => [...container.querySelectorAll('[role=menuitem]')].find(node => node.textContent === 'Hidden').click())
  expect(window.dshEnterpriseChat.openPage).toHaveBeenLastCalledWith('hidden')
})

it('saves drag ordering, promotes a hidden item and restores the order after remount', async () => {
  let ui = await mount(true)
  const pages = navigationEntries(6)
  await ui.navigation(pages)
  await navigationMenu('Reorder navigation')
  await dragNavigation('web:page-6', 'web:page-1')
  expect(orderedNavigation()).toEqual(['web:page-6', 'web:page-1', 'web:page-2', 'web:page-3', 'web:page-4', 'web:page-5'])
  expect(directNavigation()).toContain('web:page-5')
  await dialogButton('Save')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(directNavigation()).toEqual(['plugins', 'web:page-6', 'web:page-1', 'web:page-2', 'web:page-3', 'web:page-4', 'more'])
  await act(async () => root.unmount())
  container.remove()
  disposers.splice(0).reverse().forEach(dispose => dispose())
  ui = await mount(true)
  await ui.navigation([...pages.slice(1), { id: 'new', label: 'New' }])
  expect(directNavigation()).toEqual(['plugins', 'web:page-6', 'web:page-2', 'web:page-3', 'web:page-4', 'web:page-5', 'more'])
  await navigationMenu()
  expect([...container.querySelectorAll('[role=menuitem]')].map(node => node.textContent)).toEqual(['New', 'Reorder navigation'])
  await ui.account(false, 2)
  expect(directNavigation()).toEqual(['plugins'])
  await ui.account(true, 3)
  await ui.navigation(pages)
  expect(directNavigation()[1]).toBe('web:page-6')
})

it('supports keyboard movement and cancel, and keeps unsaved changes available after a storage failure', async () => {
  const ui = await mount(true)
  await ui.navigation(navigationEntries(2))
  await navigationMenu('Reorder navigation')
  expect(document.querySelector('[aria-label="Move up: Page 1"]').disabled).toBe(true)
  expect(document.querySelector('[aria-label="Move down: Page 2"]').disabled).toBe(true)
  await act(async () => document.querySelector('[aria-label="Move down: Page 1"]').click())
  expect(orderedNavigation()).toEqual(['web:page-2', 'web:page-1'])
  await dialogButton('Cancel')
  expect(directNavigation()).toEqual(['plugins', 'web:page-1', 'web:page-2', 'more'])
  expect(window.localStorage.getItem('dsh-desktop-navigation-order')).toBeNull()
  await navigationMenu('Reorder navigation')
  await act(async () => document.querySelector('[aria-label="Move up: Page 2"]').click())
  const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable') })
  await dialogButton('Save')
  expect(document.querySelector('[role=alert]').textContent).toBe('Could not save the order. Try again.')
  expect(orderedNavigation()).toEqual(['web:page-2', 'web:page-1'])
  expect(directNavigation()[1]).toBe('web:page-1')
  storage.mockRestore()
  await dialogButton('Save')
  expect(directNavigation()[1]).toBe('web:page-2')
  await navigationMenu('Reorder navigation')
  await ui.account(false, 2)
  expect(document.querySelector('[role=dialog]')).toBeNull()
})

it.each(['invalid json', '{}', '[null, 5, "web:page-2", "web:page-2", "local:missing"]'])('handles stored order %s and keeps the collapsed navigation usable', async stored => {
  window.localStorage.setItem('dsh-desktop-navigation-order', stored)
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const expandSidebar = vi.fn()
  const ui = await mount(true, {}, false, undefined, false, { wide: false, expandSidebar })
  await ui.navigation(navigationEntries(2))
  expect(directNavigation()).toEqual(stored.startsWith('[') ? ['plugins', 'web:page-2', 'web:page-1', 'more'] : ['plugins', 'web:page-1', 'web:page-2', 'more'])
  await ui.locale('zh')
  await navigationMenu('调整顺序')
  expect(expandSidebar).not.toHaveBeenCalled()
  expect(document.querySelector('[role=dialog]').getAttribute('aria-label')).toBe('调整顺序')
  await ui.navigation([{ id: 'new', label: 'New' }])
  expect(orderedNavigation()).toEqual(['web:new'])
  await dialogButton('保存')
  expect(directNavigation()).toEqual(['plugins', 'web:new', 'more'])
  if (stored === 'invalid json') expect(warning).toHaveBeenCalled()
})

it('opens More beside the collapsed rail and keeps native Chat visible', async () => {
  const expandSidebar = vi.fn()
  const ui = await mount(true, {}, false, undefined, false, { wide: false, expandSidebar })
  await ui.navigation(navigationEntries(6))
  const sidebar = container.querySelector('aside')
  const trigger = sidebar.querySelector('[data-navigation-id=more]')
  sidebar.getBoundingClientRect = () => new DOMRect(12, 12, 56, 700)
  trigger.getBoundingClientRect = () => new DOMRect(20, 120, 40, 30)
  const panel = container.querySelector('#dsh-panel-chat')
  panel.getBoundingClientRect = () => new DOMRect(80, 80, 880, 640)
  await ui.resize(panel)

  await navigationMenu()
  const menu = document.body.querySelector(':scope > [role=menu]')
  expect(menu.dataset.side).toBe('right')
  expect(menu.dataset.anchorRight).toBe('68')
  expect([...menu.querySelectorAll('[role=menuitem]')].map(row => row.textContent)).toEqual(['Page 6', 'Reorder navigation'])
  menu.getBoundingClientRect = () => new DOMRect(72, 120, 144, 60)
  await ui.resize(menu)
  const present = window.dshEnterpriseChat.present
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true, bounds: { x: 224, y: 80, width: 736, height: 640 } }))

  await act(async () => menu.querySelector('[role=menuitem]').click())
  expect(expandSidebar).not.toHaveBeenCalled()
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(window.dshEnterpriseChat.openPage).toHaveBeenLastCalledWith('page-6')
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true, bounds: { x: 80, y: 80, width: 880, height: 640 } }))
})

it('floats the native More menu over Chat without changing its presentation', async () => {
  const ui = await mount(true, {}, false, undefined, false, { wide: false })
  await ui.navigation(navigationEntries(6))
  const sidebar = container.querySelector('aside')
  const trigger = sidebar.querySelector('[data-navigation-id=more]')
  sidebar.getBoundingClientRect = () => new DOMRect(12, 12, 56, 700)
  trigger.getBoundingClientRect = () => new DOMRect(20, 120, 40, 30)
  const panel = container.querySelector('#dsh-panel-chat')
  panel.getBoundingClientRect = () => new DOMRect(80, 80, 880, 640)
  await ui.resize(panel)
  const bridge = window.dshEnterpriseChat
  const initial = bridge.present.mock.lastCall[0]
  let closeMenu
  bridge.popupSidebarMenu = vi.fn(() => new Promise(resolve => { closeMenu = resolve }))
  await ui.navigation(navigationEntries(6))
  bridge.present.mockClear()

  await navigationMenu()
  expect(bridge.popupSidebarMenu).toHaveBeenCalledWith({ x: 72, y: 120, labels: ['Page 6', 'Reorder navigation'] })
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  expect(document.querySelector('[role=menu]')).toBeNull()
  await ui.resize(panel)
  expect(bridge.present).toHaveBeenLastCalledWith(initial)

  await act(async () => closeMenu(null))
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(bridge.openPage).not.toHaveBeenCalled()
  await navigationMenu()
  await act(async () => closeMenu(0))
  expect(bridge.openPage).toHaveBeenLastCalledWith('page-6')
  expect(bridge.present.mock.calls.every(([presentation]) => presentation.visible && presentation.bounds.x === 80 && presentation.bounds.width === 880)).toBe(true)

  await navigationMenu()
  await act(async () => closeMenu(1))
  expect(document.querySelector('[role=dialog]').getAttribute('aria-label')).toBe('Reorder navigation')
})

it('moves a compatible DS Bot return action into primary navigation and releases it with the plugin', async () => {
  const ui = await mount()
  const rows = () => [...container.querySelectorAll('[data-navigation-id]')].map(node => node.dataset.navigationId)
  const entry = () => container.querySelector('nav [data-navigation-id=bot-return]')
  const footer = container.querySelector('footer')
  expect(rows()).toEqual(['new', 'plugins'])
  await ui.locale('zh')
  await ui.footerAction({ id: 'bot-account' }, () => React.createElement('button', null, 'Bot account'))
  const removeOldReturn = await ui.footerAction({ id: 'bot-return', inject: () => ({}) }, () => React.createElement('button', null, 'Back to DS Bot'))
  expect(entry()).toBeNull()
  expect(footer.textContent).toBe('Bot accountBack to DS Bot')
  await removeOldReturn()

  let mode = 'agent'
  const listeners = new Set()
  const surface = {
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    getSnapshot: () => ({ mode })
  }
  const setSurface = vi.fn(next => {
    mode = next
    listeners.forEach(listener => listener())
  })
  function NativeBotReturn() {
    const current = React.useSyncExternalStore(surface.subscribe, () => surface.getSnapshot().mode)
    return current === 'agent' ? React.createElement('button', null, 'Back to DS Bot') : null
  }
  const uninstall = await ui.footerAction({ id: 'bot-return', order: -300, inject: () => ({ hooks: { surface }, actions: { setSurface } }) }, NativeBotReturn)
  expect(rows()).toEqual(['new', 'plugins', 'bot-return', 'more'])
  expect(entry().textContent).toBe('Bot')
  expect(entry().getAttribute('aria-label')).toBe('Bot')
  expect(footer.textContent).toBe('Bot account')
  await act(async () => entry().click())
  expect(setSurface).toHaveBeenCalledTimes(1)
  expect(setSurface).toHaveBeenCalledWith('bot')
  expect(entry()).toBeNull()
  expect(footer.textContent).toBe('Bot account')
  await act(async () => setSurface('agent'))
  expect(entry()).not.toBeNull()
  expect(footer.textContent).toBe('Bot account')
  await uninstall()
  expect(entry()).toBeNull()
  expect(listeners.size).toBe(0)
  const removeReplacement = await ui.footerAction({ id: 'bot-return', order: -300 }, () => React.createElement('button', null, 'Updated plugin'))
  expect(footer.textContent).toBe('Updated pluginBot account')
  await removeReplacement()
})

it('appends DS Bot to sortable navigation and restores its saved position', async () => {
  const listeners = new Set()
  const surface = {
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    getSnapshot: () => ({ mode: 'agent' })
  }
  const setSurface = vi.fn()
  const install = ui => ui.footerAction({ id: 'bot-return', inject: () => ({ hooks: { surface }, actions: { setSurface } }) }, () => null)

  let ui = await mount(true)
  await install(ui)
  await ui.navigation(navigationEntries(2))
  expect(directNavigation()).toEqual(['plugins', 'web:page-1', 'web:page-2', 'bot-return', 'more'])
  await navigationMenu('Reorder navigation')
  expect(orderedNavigation()).toEqual(['web:page-1', 'web:page-2', 'bot-return'])
  await act(async () => document.querySelector('[aria-label="Move up: Bot"]').click())
  expect(orderedNavigation()).toEqual(['web:page-1', 'bot-return', 'web:page-2'])
  await dialogButton('Save')
  expect(directNavigation()).toEqual(['plugins', 'web:page-1', 'bot-return', 'web:page-2', 'more'])

  await act(async () => root.unmount())
  container.remove()
  disposers.splice(0).reverse().forEach(dispose => dispose())
  ui = await mount(true)
  const uninstall = await install(ui)
  await ui.navigation(navigationEntries(2))
  expect(directNavigation()).toEqual(['plugins', 'web:page-1', 'bot-return', 'web:page-2', 'more'])
  await uninstall()
  expect(directNavigation()).toEqual(['plugins', 'web:page-1', 'web:page-2', 'more'])
})

it('returns from the Bot header and removes only the recognized switch from keyboard navigation', async () => {
  document.documentElement.setAttribute('data-windows-titlebar', '')
  const ui = await mount(false, {}, false, undefined, true)
  const watchers = new Set()
  const surface = { subscribe(fn) { watchers.add(fn); return () => watchers.delete(fn) }, getSnapshot: () => ({ mode }) }
  let mode = 'bot'
  const setSurface = vi.fn(next => { mode = next; watchers.forEach(fn => fn()) })
  const uninstall = await ui.footerAction({ id: 'bot-return', inject: () => ({ hooks: { surface }, actions: { setSurface } }) }, () => null)
  const sidebar = document.createElement('div')
  sidebar.dataset.hostDialogFixture = ''
  sidebar.className = 'bt-leftcol'
  sidebar.dataset.left = 'open'
  sidebar.innerHTML = '<div class="bt-side"><div class="bt-side-top"><span class="bt-brand"><span>DS Bot</span></span></div></div>'
  const menu = document.createElement('div')
  menu.dataset.hostDialogFixture = ''
  menu.className = 'bt-account-menu'
  menu.setAttribute('role', 'menu')
  menu.innerHTML = '<button role="menuitem">Settings</button><div class="bt-menu-sep" role="separator"></div>' +
    '<button role="menuitem"><svg><path d="M4 7h9.5M10.5 3.5L14 7l-3.5 3.5"></path><path d="M16 13H6.5M9.5 9.5L6 13l3.5 3.5"></path></svg><span class="bt-menu-label">Classic Agent mode</span></button>' +
    '<div class="bt-menu-sep" role="separator"></div><button role="menuitem">Sign out</button>'
  const old = menu.querySelector('button:nth-of-type(2)')
  const beforeOld = old.previousElementSibling
  await act(async () => { document.body.append(menu) })
  expect(old.disabled).toBe(false)
  await act(async () => { document.body.append(sidebar) })
  const back = () => sidebar.querySelector('.dshBotSidebarBack')
  expect(back().closest('.bt-brand')).not.toBeNull()
  expect(back().textContent).toBe('Back')
  expect(back().getAttribute('aria-label')).toBe('Back to classic Agent')
  expect(back().nextElementSibling?.textContent).toBe('Bot')
  expect(old.disabled).toBe(true)
  expect(old.hasAttribute('data-dsh-bot-menu-hidden')).toBe(true)
  expect(beforeOld.hasAttribute('data-dsh-bot-menu-hidden')).toBe(true)
  expect([...menu.querySelectorAll('button[role="menuitem"]:not(:disabled)')].map(button => button.textContent)).toEqual(['Settings', 'Sign out'])
  const path = old.querySelector('path')
  const glyph = path.getAttribute('d')
  await act(async () => path.setAttribute('d', 'M0 0'))
  expect(old.disabled).toBe(false)
  expect(beforeOld.hasAttribute('data-dsh-bot-menu-hidden')).toBe(false)
  await act(async () => path.setAttribute('d', glyph))
  expect(old.disabled).toBe(true)
  await act(async () => { sidebar.hidden = true })
  expect(back()).toBeNull()
  expect(old.disabled).toBe(false)
  await act(async () => {
    sidebar.hidden = false
    sidebar.dataset.left = 'rail'
    sidebar.querySelector('.bt-side').innerHTML = '<div class="bt-rail-top"></div>'
  })
  expect(back().closest('.bt-rail-top')).not.toBeNull()
  expect(back().textContent).toBe('')
  expect(sidebar.querySelector('.dshBotSidebarTitle')).toBeNull()
  await act(async () => back().click())
  expect(setSurface).toHaveBeenCalledExactlyOnceWith('agent')
  expect(back()).toBeNull()
  expect(container.querySelector('nav [data-navigation-id=bot-return]')).not.toBeNull()
  await uninstall()
  expect(watchers.size).toBe(0)
})

it('starts a new conversation without forwarding the click event as a workspace identity', async () => {
  const ui = await mount(true)
  await ui.cloudSession('existing')
  await act(async () => container.querySelector('[data-navigation-id=new]').click())
  expect(ui.picker()).not.toBeNull()
})


it('reserves the native opener after collapse on an active Chat and restores full bounds on expansion', async () => {
  const original = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.hasAttribute('data-shell-leading')) return { left: 80, right: 156, bottom: 48 }
    return { x: 0, y: 0, right: 960, width: 960, height: 748 }
  }
  try {
    const ui = await mount(true)
    await ui.cloudSession('existing')
    expect(ui.picker()).toBeNull()
    const present = window.dshEnterpriseChat.present
    expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ bounds: { x: 0, y: 0, width: 960, height: 748 } }))
    const leading = document.createElement('div')
    leading.dataset.shellLeading = 'true'
    const opener = document.createElement('button')
    opener.textContent = 'Open sidebar'
    opener.onclick = () => leading.remove()
    leading.append(opener)
    await act(async () => container.append(leading))
    expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ bounds: { x: 156, y: 0, width: 804, height: 748 } }))
    // The retained host chrome invokes the original action; no duplicate controls.
    await act(async () => opener.click())
    expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ bounds: { x: 0, y: 0, width: 960, height: 748 } }))
    await act(async () => root.unmount())
    root = undefined
    const calls = present.mock.calls.length
    await act(async () => container.append(leading))
    expect(present).toHaveBeenCalledTimes(calls)
  } finally {
    HTMLElement.prototype.getBoundingClientRect = original
  }
})

it('keeps the native sidebar visible when the embedded pane spans the frame', async () => {
  const sidebar = document.createElement('div')
  sidebar.dataset.dshSidebarRoot = ''
  sidebar.getBoundingClientRect = () => ({ right: 56 })
  document.body.append(sidebar)
  const original = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () { return { x: 0, y: 48, right: 960, width: 960, height: 700 } }
  try {
    await mount(true)
    expect(window.dshEnterpriseChat.present).toHaveBeenCalledWith(expect.objectContaining({ bounds: { x: 56, y: 48, width: 904, height: 700 } }))
  } finally {
    HTMLElement.prototype.getBoundingClientRect = original
    sidebar.remove()
  }
})

it('reserves a docked DS Bot sidebar mounted in the body and follows its lifecycle', async () => {
  const nativeSidebar = document.createElement('div')
  nativeSidebar.dataset.dshSidebarRoot = ''
  nativeSidebar.getBoundingClientRect = () => new DOMRect(0, 0, 20, 748)
  document.body.append(nativeSidebar)
  const portal = document.createElement('div')
  portal.className = 'bt-leftcol'
  portal.dataset.left = 'open'
  let portalWidth = 280
  let portalLeft = -280
  portal.getBoundingClientRect = () => new DOMRect(portalLeft, 0, portalWidth, 748)
  const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(() => new DOMRect(0, 56, 960, 692))
  try {
    const ui = await mount(true, { archivedOnly: true })
    const present = window.dshEnterpriseChat.present
    const expectLeft = x => expect(present).toHaveBeenLastCalledWith(expect.objectContaining({
      visible: true,
      bounds: { x, y: 56, width: 960 - x, height: 692 }
    }))
    expectLeft(20)

    // The entrance transform changes the right edge without firing a size notification.
    await act(async () => document.body.append(portal))
    expectLeft(280)
    portalLeft = 0
    portalWidth = 320
    await ui.resize(portal)
    expectLeft(320)

    portalWidth = 88
    await act(async () => { portal.dataset.left = 'rail' })
    await ui.resize(portal)
    expectLeft(88)

    await act(async () => { portal.dataset.left = 'drawer' })
    expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
    const settingsBounds = { x: 200, y: 80, width: 500, height: 400 }
    await act(async () => {
      window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: true } }))
      window.dispatchEvent(new CustomEvent('dsh-desktop:settings-surface', { detail: { section: 'tools', bounds: settingsBounds } }))
    })
    expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true, settings: 'tools', bounds: settingsBounds }))
    await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: false } })))
    expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
    await act(async () => { portal.dataset.left = 'rail' })
    expectLeft(88)

    await act(async () => portal.setAttribute('data-leaving', ''))
    expectLeft(20)
    await act(async () => portal.removeAttribute('data-leaving'))
    expectLeft(88)
    await act(async () => portal.remove())
    expectLeft(20)
  } finally {
    bounds.mockRestore()
    portal.remove()
    nativeSidebar.remove()
  }
})

it('switches DS Bot between its existing icon rail and expanded sidebar in both macOS window modes', async () => {
  document.documentElement.dataset.platform = 'darwin'
  const ui = await mount(true, {}, false, undefined, true)
  const leading = document.createElement('div')
  leading.dataset.shellLeading = ''
  leading.innerHTML = '<div class="IW6AQa_controls"><button>Toggle</button><button>New</button></div>'
  container.append(leading)
  const rail = document.createElement('aside')
  rail.className = 'bt-leftcol'
  rail.dataset.left = 'hidden'
  rail.style.width = '88px'
  rail.innerHTML = '<div class="bt-side bt-rail"><div class="bt-rail-top"><button class="bt-side-collapse">Bot toggle</button><button>Chief</button></div><button class="bt-rail-folder">Folder</button><div class="bt-leftcol-foot-rail"><button class="bt-round">Footer new</button></div></div>'
  document.body.append(rail)
  let preference = 'hidden'
  let drawer = false
  const listeners = new Set()
  const actions = {
    surfaceMode: () => 'bot',
    setSurface: vi.fn(),
    openNewChat: vi.fn(), openPalette: vi.fn(),
    setSidebarPref: vi.fn(value => {
      preference = value
      rail.dataset.left = value
      listeners.forEach(listener => listener())
    }),
    setLeftDrawer: vi.fn(value => {
      drawer = value
      listeners.forEach(listener => listener())
    })
  }
  let frame = { viewport: 1200, sidebarWidth: 280 }
  const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener) }
  const surface = { mode: 'bot' }
  const uninstall = await ui.footerAction({ id: 'bot-return', inject: () => ({ actions, hooks: { surface: { subscribe, getSnapshot: () => surface } } }) }, () => null)
  try {
    expect(getComputedStyle(leading.querySelector('button:last-child')).display).not.toBe('none')
    await ui.sidebarEntry({ actions, hooks: { sidebarPref: { subscribe, getSnapshot: () => preference }, frame: { subscribe, getSnapshot: () => frame }, ui: { subscribe, getSnapshot: () => ({ leftDrawer: drawer }) } } })
    const button = container.querySelector('[data-dsh-bot-sidebar-toggle]')
    expect(actions.setSidebarPref).toHaveBeenLastCalledWith('rail')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(getComputedStyle(leading).display).toBe('none')
    expect(getComputedStyle(rail.querySelector('.bt-side-collapse')).display).toBe('none')
    const railActions = rail.querySelector('.bt-rail-top .dshBotRailActions')
    expect(railActions).not.toBeNull()
    expect([...railActions.querySelectorAll('button')].map(action => action.getAttribute('aria-label'))).toEqual(['Back to classic Agent', 'create', 'search'])
    expect(getComputedStyle(rail.querySelector('.bt-leftcol-foot-rail button')).display).toBe('none')
    await act(async () => { railActions.querySelector('[aria-label="create"]').click(); railActions.querySelector('[aria-label="search"]').click() })
    expect(actions.openNewChat).toHaveBeenCalledWith('new')
    expect(actions.openPalette).toHaveBeenCalledOnce()
    expect(getComputedStyle(button).left).toBe('88px')

    await act(async () => button.click())
    expect(rail.dataset.left).toBe('open')
    expect(rail.querySelector('.dshBotRailActions')).toBeNull()
    expect(button.getAttribute('aria-expanded')).toBe('true')
    document.documentElement.dataset.fullscreen = 'true'
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB', metaKey: true, cancelable: true })))
    expect(rail.dataset.left).toBe('rail')
    expect(getComputedStyle(button).left).toBe('26px')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    await act(async () => button.click())
    expect(rail.dataset.left).toBe('open')
    await act(async () => {
      frame = { viewport: 620, sidebarWidth: 280 }
      listeners.forEach(listener => listener())
    })
    expect(button.getAttribute('aria-expanded')).toBe('false')
    await act(async () => button.click())
    expect(actions.setLeftDrawer).toHaveBeenLastCalledWith(true)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    await act(async () => button.click())
    expect(actions.setLeftDrawer).toHaveBeenLastCalledWith(false)
    await ui.sidebarEntry(null)
    expect(container.querySelector('[data-dsh-bot-sidebar-toggle]')).toBeNull()
  } finally {
    await uninstall()
    await act(async () => rail.remove())
  }
})

it('keeps the Chat layout bounds when the floating sidebar opens and closes', async () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    if (this.id === 'dsh-panel-chat') return new DOMRect(0, 56, 960, 700)
    if (this.classList.contains('pI_x6G_sidebarCol') && this.parentElement.hasAttribute('data-dsh-sidebar-preview')) {
      return new DOMRect(8, 46, 280, 700)
    }
    return new DOMRect()
  })
  await mount(true, {}, false, undefined, false, { wide: false })
  const presentation = window.dshEnterpriseChat.present
  const initial = presentation.mock.lastCall[0]
  expect(initial).toMatchObject({ visible: true, bounds: { x: 0, y: 56, width: 960, height: 700 } })
  await act(async () => container.setAttribute('data-dsh-sidebar-preview', ''))
  expect(presentation.mock.lastCall[0]).toMatchObject({ bounds: initial.bounds, coveredLeft: 294 })
  await act(async () => container.removeAttribute('data-dsh-sidebar-preview'))
  expect(presentation.mock.lastCall[0].bounds).toEqual(initial.bounds)
  expect(presentation.mock.lastCall[0]).not.toHaveProperty('coveredLeft')
})

it('reserves the hosted app toolbar, yields to host overlays and returns to the existing app directory', async () => {
  const sidebar = document.createElement('div')
  sidebar.className = 'bt-leftcol'
  sidebar.dataset.left = 'open'
  sidebar.getBoundingClientRect = () => new DOMRect(0, 0, 240, 748)
  const geometry = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const inset = Number.parseFloat(this.closest('.dshModes')?.style.getPropertyValue('--dsh-plugin-rail-inset')) || 0
    if (this.classList.contains('dshModes') || this.id === 'dsh-panel-chat') return new DOMRect(inset, 48, 960 - inset, 700)
    if (this.hasAttribute('data-shell-leading')) return { left: 80, right: 156, bottom: 70 }
    if (this.parentElement?.id === 'dsh-panel-chat') return { x: 0, y: 100, right: 960, width: 960, height: 648 }
    return { x: 0, y: 48, right: 960, width: 960, height: 700 }
  })
  try {
    const ui = await mount(true)
    const bridge = window.dshEnterpriseChat
    const draft = ui.draft()
    await ui.navigation([{ id: 'apps', label: 'Apps', path: '/apps', primary: true, active: true }], '/apps')
    await ui.pushState({ hostedApp: { slug: 'fixture-app', phase: 'loading' } })
    const modes = container.querySelector('.dshModes')
    modes.style.borderTopLeftRadius = '16px'
    modes.style.borderTopWidth = '1px'
    const chat = container.querySelector('#dsh-panel-chat')
    const leading = document.createElement('div')
    leading.dataset.shellLeading = ''
    await act(async () => container.append(leading))
    expect(chat.querySelector('header button').textContent).toBe('Back to App Center')
    expect(chat.querySelector('[role=status]').textContent).toBe('Opening app…')
    expect(bridge.present).toHaveBeenLastCalledWith(expect.objectContaining({
      visible: true, radius: 15, bounds: { x: 156, y: 48, width: 804, height: 700 },
      hostedAppBounds: { x: 156, y: 100, width: 804, height: 648 }
    }))
    await ui.pushState({ hostedApp: { slug: 'fixture-app', phase: 'ready' } })
    expect(chat.querySelector('[role=status]')).toBeNull()
    await act(async () => document.body.append(sidebar))
    expect(bridge.present.mock.lastCall[0]).toMatchObject({ hostedAppBounds: { x: 252, y: 100, width: 708, height: 648 } })
    expect(modes.style.getPropertyValue('--dsh-plugin-rail-inset')).toBe('252px')
    await act(async () => { sidebar.dataset.left = 'drawer' })
    expect(bridge.present.mock.lastCall[0]).toMatchObject({ visible: false })
    expect(bridge.present.mock.lastCall[0]).not.toHaveProperty('hostedAppBounds')
    expect(modes.style.getPropertyValue('--dsh-plugin-rail-inset')).toBe('')
    await act(async () => sidebar.remove())
    expect(bridge.present.mock.lastCall[0]).toMatchObject({ hostedAppBounds: { x: 156, y: 100, width: 804, height: 648 } })
    await act(async () => { container.inert = true })
    expect(bridge.present.mock.lastCall[0]).toMatchObject({ visible: false })
    expect(bridge.present.mock.lastCall[0]).not.toHaveProperty('hostedAppBounds')
    await act(async () => { container.inert = false })
    const toolbar = chat.querySelector('header')
    await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: true } })))
    expect(chat.querySelector('header')).toBe(toolbar)
    expect(bridge.present.mock.lastCall[0]).toMatchObject({ visible: false, backdrop: true })
    expect(bridge.present.mock.lastCall[0]).not.toHaveProperty('hostedAppBounds')
    await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: false } })))
    expect(bridge.present.mock.lastCall[0]).not.toHaveProperty('backdrop')
    expect(bridge.present.mock.lastCall[0]).toHaveProperty('hostedAppBounds')
    await act(async () => chat.querySelector('header button').click())
    expect(bridge.closeHostedApp).toHaveBeenCalledOnce()
    expect(bridge.openPage).not.toHaveBeenCalled()
    expect(chat.querySelector('header')).toBeNull()
    expect(bridge.present.mock.lastCall[0]).not.toHaveProperty('hostedAppBounds')
    expect(ui.draft()).toBe(draft)
  } finally { geometry.mockRestore(); sidebar.remove() }
})

it('labels the embedded knowledge file preview for the file it opened', async () => {
  const ui = await mount(true)
  const bridge = window.dshEnterpriseChat
  await ui.navigation([{ id: 'knowledge', label: 'Knowledge', path: '/knowledge', primary: true, active: true }], '/knowledge')
  await ui.pushState({ path: '/knowledge/space/3', hostedApp: { kind: 'knowledge-file', slug: 'file-42', phase: 'loading' } })
  const chat = container.querySelector('#dsh-panel-chat')
  expect(chat.querySelector('header button').textContent).toBe('Back to knowledge space')
  expect(chat.querySelector('[role=status]').textContent).toBe('Opening file…')
  await ui.pushState({ hostedApp: { kind: 'knowledge-file', slug: 'file-42', phase: 'ready', contentInset: 94 } })
  expect(chat.querySelector('header').style.getPropertyValue('--dsh-hosted-content-inset')).toBe('94px')
  await ui.pushState({ hostedApp: { kind: 'knowledge-file', slug: 'file-42', phase: 'error' } })
  expect(chat.querySelector('[role=alert]').textContent).toBe('Could not load the file.')
  await ui.locale('zh')
  await ui.pushState({ hostedApp: { kind: 'knowledge-file', slug: 'file-42', phase: 'error' } })
  expect(chat.querySelector('header button').textContent).toBe('返回知识空间')
  expect(chat.querySelector('[role=alert]').textContent).toBe('文件加载失败。')
  await act(async () => chat.querySelector('header button').click())
  expect(bridge.closeHostedApp).toHaveBeenCalled()
})

it('reserves a sliding Bot sidebar only while the plugin presents it', async () => {
  const rail = document.createElement('aside')
  rail.className = 'bt-leftcol'
  rail.dataset.left = 'open'
  const style = document.createElement('style')
  style.textContent = '.bt-leftcol.offscreen { visibility: hidden; translate: -100% }'
  // jsdom has no layout-based checkVisibility; use the plugin's computed visibility.
  rail.checkVisibility = ({ checkVisibilityCSS }) => !checkVisibilityCSS || getComputedStyle(rail).visibility !== 'hidden'
  Object.defineProperties(rail, { offsetLeft: { value: 8 }, offsetWidth: { value: 280 } })
  rail.getBoundingClientRect = () => new DOMRect(-160, 0, 280, 700)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const inset = Number.parseFloat(this.closest('.dshModes')?.style.getPropertyValue('--dsh-plugin-rail-inset')) || 0
    return new DOMRect(inset, 56, 960 - inset, 700)
  })
  await mount(true)
  try {
    document.head.append(style)
    await act(async () => document.body.append(rail))
    const inset = () => container.querySelector('.dshModes').style.getPropertyValue('--dsh-plugin-rail-inset')
    const presentation = () => window.dshEnterpriseChat.present.mock.lastCall[0]
    expect(inset()).toBe('300px')
    expect(presentation().bounds.x).toBe(300)
    await act(async () => rail.classList.add('offscreen'))
    expect(inset()).toBe('')
    expect(presentation()).toMatchObject({ visible: true, bounds: { x: 0 } })
    await act(async () => { rail.dataset.left = 'drawer' })
    expect(presentation().visible).toBe(true)
    await act(async () => rail.classList.remove('offscreen'))
    expect(presentation().visible).toBe(false)
    await act(async () => { rail.dataset.left = 'rail' })
    expect(inset()).toBe('300px')
    expect(presentation()).toMatchObject({ visible: true, bounds: { x: 300 } })
  } finally {
    await act(async () => { rail.remove(); style.remove() })
  }
})

it('retries a hosted app and routes closing through the destination owner', async () => {
  const ui = await mount(true)
  const bridge = window.dshEnterpriseChat
  await ui.navigation([
    { id: 'apps', label: 'Apps', path: '/apps', primary: true, active: true },
    { id: 'knowledge', label: 'Knowledge', path: '/knowledge', primary: false, active: false }
  ], '/apps')
  await ui.locale('zh')
  await ui.pushState({ hostedApp: { slug: 'fixture-app', phase: 'error' } })
  const chat = container.querySelector('#dsh-panel-chat')
  expect(chat.querySelector('header button').textContent).toBe('返回应用中心')
  expect(chat.querySelector('[role=alert]').textContent).toBe('应用加载失败。')
  await act(async () => [...chat.querySelectorAll('button')].find(button => button.textContent === '重试').click())
  expect(bridge.retryHostedApp).toHaveBeenCalledOnce()
  expect(chat.querySelector('[role=status]').textContent).toBe('正在打开应用…')
  const choose = async label => {
    await act(async () => [...container.querySelectorAll('nav [data-navigation-id]')].find(item => item.textContent === label).click())
  }
  await choose('Apps')
  expect(bridge.closeHostedApp).toHaveBeenCalledOnce()
  expect(bridge.openPage).not.toHaveBeenCalled()
  await ui.pushState({ path: '/square', hostedApp: { slug: 'fixture-app', phase: 'ready' } })
  expect(chat.querySelector('header button').textContent).toBe('返回应用广场')
  await choose('Apps')
  expect(bridge.openPage).toHaveBeenCalledWith('apps')
  await ui.pushState({ hostedApp: { slug: 'fixture-app', phase: 'ready' } })
  await choose('Knowledge')
  expect(bridge.closeHostedApp).toHaveBeenCalledOnce()
  expect(bridge.openPage).toHaveBeenLastCalledWith('knowledge')
  await ui.pushState({ hostedApp: { slug: 'fixture-app', phase: 'ready' } })
  await act(async () => container.querySelector('[data-navigation-id=plugins]').click())
  expect(ui.selected()).toBe('work')
  expect(bridge.closeHostedApp).toHaveBeenCalledTimes(2)
  expect(bridge.closeHostedApp).toHaveBeenLastCalledWith(false)
  expect(bridge.present.mock.lastCall[0]).toMatchObject({ visible: false })
  expect(bridge.present.mock.lastCall[0]).not.toHaveProperty('hostedAppBounds')
})


async function mountOnboarding({ acknowledged = false, save = async () => ({ ok: true, json: async () => ({ acknowledged: true }) }) } = {}) {
  let notice
  window.__ModuleLoader__ = { load({ factory }) {
    const plugin = factory(name => {
      if (name === 'react') return React
      if (name === '@deepseek-ai/dsh-client-ui-primitives/client') return {
        Button: ({ children, variant, ...props }) => React.createElement('button', props, children),
        IconGlobeOutlineRegular: () => null,
        Modal: ({ children, title }) => createPortal(React.createElement('div', { role: 'dialog', 'aria-modal': true, 'aria-label': title }, children), document.body)
      }
      throw new Error(name)
    })
    const scope = {
      locale: { register() {}, bind: () => key => key },
      configForms: { get: () => ({ getSnapshot: () => ({ mode: 'memory', value: { eligible: true, wizardVersion: acknowledged ? '1' : '' } }), subscribe: () => () => {} }) },
      slots: { inject: (_name, fn) => fn(), register: (options, component) => { notice = { component, props: options.inject() } } }
    }
    plugin.apply({ inject: (_deps, fn) => fn(scope) })
  } }
  vi.stubGlobal('fetch', vi.fn(save))
  new Function(await readFile('packages/dsh-desktop-onboarding/client.js', 'utf8'))()
  const host = document.createElement('div')
  document.body.append(host)
  const noticeRoot = createRoot(host)
  const complete = vi.fn(() => noticeRoot.render(null))
  const openSection = vi.fn(() => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: true } })))
  await act(async () => noticeRoot.render(React.createElement(notice.component, { ...notice.props, complete, openSection })))
  return {
    complete, openSection,
    async click(label) { await act(async () => [...document.querySelectorAll('[role=dialog] button')].find(button => button.textContent === label).click()) },
    async dispose() { await act(async () => noticeRoot.unmount()); host.remove() }
  }
}

it('keeps native Chat behind the initial host modal boundary and follows its release', async () => {
  const ui = await mount(true, {}, true)
  const present = window.dshEnterpriseChat.present
  expect(present.mock.calls.every(([value]) => value.visible === false)).toBe(true)
  await ui.locale('zh')
  await act(async () => window.dispatchEvent(new Event('resize')))
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false, locale: 'zh' }))
  await act(async () => { container.inert = false })
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  await act(async () => root.unmount())
  root = undefined
  present.mockClear()
  await act(async () => { container.inert = true })
  expect(present).toHaveBeenCalledTimes(0)
})

it('yields native Chat to onboarding and restores the same chat and Work draft after acknowledgment', async () => {
  const ui = await mount(true)
  const draft = ui.draft()
  const notice = await mountOnboarding()
  try {
    expect(container.inert).toBe(true)
    expect(document.querySelector('[role=dialog]')).toBeTruthy()
    expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
    await notice.click('later')
    expect(fetch).toHaveBeenCalledWith('/api/desktop-onboarding/acknowledge', expect.objectContaining({ method: 'POST' }))
    expect(notice.complete).toHaveBeenCalledTimes(1)
    expect(container.inert).toBe(false)
    expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
    expect(ui.selected()).toBe('chat')
    expect(ui.draft()).toBe(draft)
  } finally { await notice.dispose() }
})

it('hands onboarding directly to model settings while native Chat stays hidden', async () => {
  await mount(true)
  const notice = await mountOnboarding()
  try {
    const present = window.dshEnterpriseChat.present
    present.mockClear()
    await notice.click('configureModel')
    expect(notice.openSection).toHaveBeenCalledWith('models')
    expect(container.inert).toBe(false)
    expect(present.mock.calls.length).toBeGreaterThan(0)
    expect(present.mock.calls.every(([value]) => value.visible === false)).toBe(true)
    await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: false } })))
    expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  } finally { await notice.dispose() }
})

it('keeps onboarding in front through acknowledgment failure and releases its boundary on unmount', async () => {
  await mount(true)
  const notice = await mountOnboarding({ save: async () => ({ ok: false }) })
  try {
    await notice.click('later')
    expect(document.querySelector('[role=alert]').textContent).toBe('saveFailed')
    expect(notice.complete).toHaveBeenCalledTimes(0)
    expect(container.inert).toBe(true)
    expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  } finally { await notice.dispose() }
  expect(container.inert).toBe(false)
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
})

it('lets returning users continue in Chat when onboarding is already acknowledged', async () => {
  await mount(true)
  const notice = await mountOnboarding({ acknowledged: true })
  try {
    expect(notice.complete).toHaveBeenCalledTimes(1)
    expect(container.inert).toBe(false)
    expect(document.querySelector('[role=dialog]')).toBeNull()
    expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  } finally { await notice.dispose() }
})


it.each(['continueWork', 'close'])('returns to the existing Work draft when the sign-in prompt is dismissed with %s', async action => {
  const ui = await mount()
  const draft = ui.draft()
  await ui.click('chat')
  await act(async () => [...document.querySelectorAll('[role=dialog] button')].find(button => button.textContent === action).click())
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(ui.selected()).toBe('work')
  expect(ui.draft()).toBe(draft)
  await ui.click('chat')
  expect(document.querySelectorAll('[role=dialog]')).toHaveLength(1)
})

it('dismisses the sign-in prompt and enters Chat when the account becomes available', async () => {
  const ui = await mount()
  await ui.click('chat')
  expect(document.querySelector('[role=dialog]')).toBeTruthy()
  await ui.account(true)
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(ui.selected()).toBe('chat')
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
})

it.each([false, true])('gives the recovery page the pane, including restored state=%s', async (alreadyOpen) => {
  document.documentElement.toggleAttribute('data-dsh-safe-mode-page', alreadyOpen)
  const ui = await mount(true)
  const present = window.dshEnterpriseChat.present
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: !alreadyOpen }))
  await act(async () => document.documentElement.setAttribute('data-dsh-safe-mode-page', ''))
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  const draft = ui.draft()
  await ui.locale('zh')
  await act(async () => {
    window.dispatchEvent(new Event('resize'))
    document.body.toggleAttribute('data-ds-dark-theme', true)
  })
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false, locale: 'zh', theme: 'dark' }))
  // Remote settings are a foreground surface above the recovery iframe.
  await act(async () => {
    window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: true } }))
    window.dispatchEvent(new CustomEvent('dsh-desktop:settings-surface', { detail: { section: 'tools', bounds: { x: 200, y: 80, width: 500, height: 400 } } }))
  })
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true, settings: 'tools' }))
  await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: false } })))
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => document.documentElement.removeAttribute('data-dsh-safe-mode-page'))
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  expect(ui.draft()).toBe(draft)
  await act(async () => document.documentElement.setAttribute('data-dsh-safe-mode-page', ''))
  await ui.click('work')
  await act(async () => document.documentElement.removeAttribute('data-dsh-safe-mode-page'))
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => root.unmount())
  root = undefined
  present.mockClear()
  await act(async () => document.documentElement.setAttribute('data-dsh-safe-mode-page', ''))
  expect(present).toHaveBeenCalledTimes(0)
})

it.each([false, true])('gives About the foreground including initial state=%s', async initial => {
  document.documentElement.toggleAttribute('data-dsh-about-open', initial)
  const ui = await mount(true)
  const present = window.dshEnterpriseChat.present
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: !initial }))
  await act(async () => document.documentElement.setAttribute('data-dsh-about-open', ''))
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await ui.locale('zh')
  await act(async () => {
    window.dispatchEvent(new Event('resize'))
    document.body.setAttribute('data-ds-dark-theme', '')
    window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: true } }))
    window.dispatchEvent(new CustomEvent('dsh-desktop:settings-surface', { detail: { section: 'tools', bounds: { x: 200, y: 80, width: 500, height: 400 } } }))
  })
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false, settings: 'tools', locale: 'zh', theme: 'dark' }))
  await act(async () => document.documentElement.removeAttribute('data-dsh-about-open'))
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true, settings: 'tools' }))
  await act(async () => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: false } })))
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  await act(async () => document.documentElement.setAttribute('data-dsh-about-open', ''))
  await ui.click('work')
  await act(async () => document.documentElement.removeAttribute('data-dsh-about-open'))
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => { container.inert = true; document.documentElement.setAttribute('data-dsh-about-open', '') })
  await ui.click('chat')
  await act(async () => document.documentElement.removeAttribute('data-dsh-about-open'))
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => { container.inert = false })
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  await act(async () => root.unmount())
  root = undefined
  present.mockClear()
  await act(async () => document.documentElement.setAttribute('data-dsh-about-open', ''))
  expect(present).toHaveBeenCalledTimes(0)
})

function hostDialog(markup = '<div role="dialog" aria-modal="true"><button>Cancel</button></div>') {
  const portal = document.createElement('section')
  portal.dataset.hostDialogFixture = 'true'
  portal.innerHTML = markup
  document.body.append(portal)
  return portal
}

it('yields native Chat to an existing host dialog and restores the same conversation after dismissal', async () => {
  const dialog = hostDialog()
  const view = await mount(true)
  await view.click('chat')
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => dialog.remove())
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  expect(container.querySelector('[aria-label="work draft"]').value).toBe('retained draft')
})

it('keeps native Chat behind nested host confirmations until their final removal', async () => {
  const view = await mount(true)
  await view.click('chat')
  let first, second
  await act(async () => { first = hostDialog() })
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => { second = hostDialog('<div role="alertdialog" aria-modal="true">Confirm</div>'); first.remove() })
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => second.remove())
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
})

const showMessages = async open => act(async () => {
  window.dispatchEvent(new CustomEvent('dsh-desktop:approvals-visibility', { detail: { open } }))
})

it('starts a hidden approval document during dialog entrance and follows the registered tab', async () => {
  await mount(true)
  const present = window.dshEnterpriseChat.present
  expect(present.mock.lastCall[0]).not.toHaveProperty('settings')
  await showMessages(true)
  expect(present.mock.lastCall[0]).toMatchObject({ settings: 'my-tasks', visible: false, bounds: { width: 0, height: 0 } })
  const bounds = { x: 200, y: 120, width: 600, height: 440 }
  await act(async () => {
    const detail = { token: 'second', section: 'my-requests', bounds, element: container }
    window.dispatchEvent(new CustomEvent('dsh-desktop:settings-surface', { detail }))
  })
  await showMessages(true)
  expect(present.mock.lastCall[0]).toMatchObject({ settings: 'my-requests', visible: true, bounds })
  await showMessages(false)
  expect(present.mock.lastCall[0]).not.toHaveProperty('settings')
})

it.each(['dismiss', 'identity', 'protocol', 'disconnect'])('releases the hidden approval document on %s before entrance finishes', async action => {
  const view = await mount(true)
  const present = window.dshEnterpriseChat.present
  await showMessages(true)
  expect(present.mock.lastCall[0]).toMatchObject({ settings: 'my-tasks', visible: false })
  if (action === 'dismiss') await showMessages(false)
  if (action === 'identity') await view.pushState({ epoch: 2 })
  if (action === 'protocol') await view.pushState({ settingsProtocolVersion: 0 })
  if (action === 'disconnect') await view.pushState({ connected: false })
  expect(present.mock.lastCall[0]).not.toHaveProperty('settings')
})

it.each(['offline', 'legacy', 'loading', 'error'])('does not start an approval document when the connection is %s', async kind => {
  const view = await mount(kind !== 'offline')
  if (kind === 'legacy') await view.pushState({ settingsProtocolVersion: 0 })
  if (kind === 'loading' || kind === 'error') await view.pushState({ phase: kind })
  await showMessages(true)
  expect(window.dshEnterpriseChat.present.mock.lastCall[0]).not.toHaveProperty('settings')
})

it('keeps a reopened approval document past the previous opening deadline', async () => {
  await mount(true)
  const present = window.dshEnterpriseChat.present
  const advance = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  vi.useFakeTimers()
  try {
    await showMessages(true)
    expect(present.mock.lastCall[0]).toMatchObject({ settings: 'my-tasks', visible: false })
    await advance(1000)
    await showMessages(false)
    expect(present.mock.lastCall[0]).not.toHaveProperty('settings')
    await showMessages(true)
    // The first 1500 ms deadline has passed, but the second opening still owns its hidden view.
    await advance(600)
    expect(present.mock.lastCall[0]).toMatchObject({ settings: 'my-tasks', visible: false })
    const bounds = { x: 200, y: 120, width: 600, height: 440 }
    await act(async () => {
      const detail = { token: 'reopened', section: 'my-tasks', bounds, element: container }
      window.dispatchEvent(new CustomEvent('dsh-desktop:settings-surface', { detail }))
    })
    await advance(1500)
    expect(present.mock.lastCall[0]).toMatchObject({ settings: 'my-tasks', visible: true, bounds })
    await showMessages(false)
    expect(present.mock.lastCall[0]).not.toHaveProperty('settings')
  } finally { vi.useRealTimers() }
})

it('drops a hidden approval document if the dialog never supplies a surface', async () => {
  await mount(true)
  const present = window.dshEnterpriseChat.present
  await showMessages(true)
  expect(present.mock.lastCall[0]).toMatchObject({ settings: 'my-tasks', visible: false })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 1550)) })
  await showMessages(true)
  expect(present.mock.lastCall[0]).not.toHaveProperty('settings')
})

it('shows the native notifications view inside its owning dialog and yields to other modals', async () => {
  await mount(true)
  const present = window.dshEnterpriseChat.present
  const bounds = { x: 250, y: 100, width: 600, height: 420 }
  let approvals
  await act(async () => {
    approvals = hostDialog('<div role="dialog" aria-modal="true"><div data-dsh-approvals-content></div></div>')
    const element = approvals.querySelector('[data-dsh-approvals-content]')
    window.dispatchEvent(new CustomEvent('dsh-desktop:approvals-visibility', { detail: { open: true } }))
    window.dispatchEvent(new CustomEvent('dsh-desktop:settings-surface', { detail: { token: 'notifications', section: 'notifications', bounds, element } }))
  })
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true, settings: 'notifications', bounds }))

  let confirmation
  await act(async () => { confirmation = hostDialog() })
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false, settings: 'notifications' }))
  await act(async () => confirmation.remove())
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true, settings: 'notifications', bounds }))

  await act(async () => {
    approvals.remove()
    window.dispatchEvent(new CustomEvent('dsh-desktop:settings-surface', { detail: { token: 'notifications', close: true } }))
    window.dispatchEvent(new CustomEvent('dsh-desktop:approvals-visibility', { detail: { open: false } }))
  })
  expect(present.mock.lastCall[0]).not.toHaveProperty('settings')
})

it.each(['switch', 'disconnect', 'identity', 'protocol', 'close', 'timeout'])('hides the message document between surface registrations until %s', async action => {
  const view = await mount(true)
  const present = window.dshEnterpriseChat.present
  const bounds = { x: 250, y: 100, width: 600, height: 420 }
  const signal = (name, detail) => window.dispatchEvent(new CustomEvent('dsh-desktop:' + name, { detail }))
  let approvals
  await act(async () => {
    approvals = hostDialog('<div role="dialog" aria-modal="true"><div data-dsh-approvals-content></div></div>')
    signal('approvals-visibility', { open: true })
    signal('settings-surface', { token: 'one', section: 'my-tasks', bounds, element: approvals.firstElementChild })
  })
  expect(present.mock.lastCall[0]).toMatchObject({ visible: true, settings: 'my-tasks' })
  present.mockClear()
  // The keyed panel unmounts before the replacement can await bridge.state().
  await act(async () => { signal('settings-surface', { token: 'one', close: true }) })
  expect(present.mock.lastCall[0]).toMatchObject({ settings: 'my-tasks', visible: false, bounds: { width: 0, height: 0 } })
  if (action === 'switch') {
    await act(async () => {
      signal('settings-surface', { token: 'two', section: 'notifications', bounds, element: approvals.firstElementChild })
      signal('settings-surface', { token: 'one', close: true })
    })
    expect(present.mock.lastCall[0]).toMatchObject({ visible: true, settings: 'notifications', bounds })
    expect(present.mock.calls.every(([message]) => message.settings)).toBe(true)
  } else {
    if (action === 'disconnect') await view.pushState({ connected: false })
    if (action === 'identity') await view.pushState({ epoch: 2 })
    if (action === 'protocol') await view.pushState({ settingsProtocolVersion: 0 })
    if (action === 'close') await act(async () => { signal('approvals-visibility', { open: false }) })
    if (action === 'timeout') await act(async () => { await new Promise(resolve => setTimeout(resolve, 550)) })
    expect(present.mock.lastCall[0]).not.toHaveProperty('settings')
  }
  await act(async () => { approvals.remove() })
})

it('keeps native Chat hidden through the DS Bot picker and creation form until close', async () => {
  const view = await mount(true)
  await view.click('chat')
  let portal
  await act(async () => {
    portal = hostDialog('<div class="bt-pane"><div class="bt-newchat" role="dialog"><input aria-label="Recipient"></div></div>')
  })
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => {
    portal.firstElementChild.innerHTML = '<div class="bt-create" role="dialog"><input aria-label="Bot name"></div>'
  })
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => portal.remove())
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
})

it('tracks modal visibility and semantics within surviving portal containers', async () => {
  const view = await mount(true)
  await view.click('chat')
  let portal
  await act(async () => { portal = hostDialog('<div role="dialog" aria-modal="true" hidden>Confirm</div><div role="menu">Menu</div><div role="dialog" aria-modal="false">Popover</div>') })
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  await act(async () => { portal.firstElementChild.hidden = false })
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => { portal.firstElementChild.style.visibility = 'hidden' })
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
  await act(async () => { portal.firstElementChild.style.visibility = '' })
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => { portal.firstElementChild.setAttribute('aria-modal', 'false') })
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }))
})

it('fits sidebar tooltips and conversation menus beside Chat without hiding it', async () => {
  const view = await mount(true)
  await view.click('chat')
  const sidebar = container.querySelector('aside')
  sidebar.setAttribute('data-dsh-sidebar-root', '')
  sidebar.getBoundingClientRect = () => new DOMRect(12, 48, 280, 660)
  const panel = container.querySelector('#dsh-panel-chat')
  panel.getBoundingClientRect = () => new DOMRect(304, 80, 656, 628)
  await view.resize(panel)
  const present = window.dshEnterpriseChat.present
  const base = { visible: true, bounds: { x: 304, y: 80, width: 656, height: 628 } }
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining(base))
  present.mockClear()
  const offset = '--dsh-sidebar-overlay-offset'
  const rectAt = (element, x, y, width, height) => () =>
    new DOMRect(x + (Number.parseFloat(element.style.getPropertyValue(offset)) || 0), y, width, height)
  const tip = document.createElement('span')
  tip.setAttribute('role', 'tooltip')
  tip.getBoundingClientRect = rectAt(tip, 230, 140, 138, 28)
  await act(async () => sidebar.append(tip))
  expect(tip.style.getPropertyValue(offset)).toBe('-72px')
  expect(present).not.toHaveBeenCalled()

  const hoverCard = document.createElement('div')
  hoverCard.setAttribute('data-dsh-hover-card', '')
  hoverCard.getBoundingClientRect = rectAt(hoverCard, 230, 175, 244, 42)
  await act(async () => document.body.append(hoverCard))
  expect(hoverCard.style.getPropertyValue(offset)).toBe('-178px')
  expect(present).not.toHaveBeenCalled()

  const actions = sidebar.querySelector('.dshCloudHistoryActions')
  await act(async () => actions.click())
  const menu = document.body.querySelector(':scope > [role="menu"]')
  menu.getBoundingClientRect = rectAt(menu, 150, 240, 140, 40)
  await view.resize(menu)
  expect(menu.style.getPropertyValue(offset)).toBe('')
  expect(present).not.toHaveBeenCalled()

  menu.getBoundingClientRect = rectAt(menu, 20, 240, 420, 40)
  await view.resize(menu)
  expect(menu.style.getPropertyValue(offset)).toBe('-8px')
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true, bounds: { x: 440, y: 80, width: 520, height: 628 } }))

  await act(async () => { window.dispatchEvent(new Event('blur')); tip.remove(); hoverCard.remove() })
  expect(actions.getAttribute('aria-expanded')).toBe('false')
  expect(tip.style.getPropertyValue(offset)).toBe('')
  expect(hoverCard.style.getPropertyValue(offset)).toBe('')
  expect(menu.style.getPropertyValue(offset)).toBe('')
  expect(present).toHaveBeenLastCalledWith(expect.objectContaining(base))
  expect(present.mock.calls.every(([value]) => value.visible)).toBe(true)
})

it('captures the remote page under the account menu instead of resizing it', async () => {
  const measure = HTMLElement.prototype.getBoundingClientRect
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    if (this.id === 'dsh-panel-remote') return new DOMRect(80, 0, 860, 700)
    return measure.call(this)
  })
  const ui = await mount(true, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true })
  await ui.navigation([{ id: 'capabilities', label: 'Tools', path: '/capabilities', primary: true, active: false }], '/capabilities')
  await act(async () => { await ui.controller.openRemoteModule('capabilities') })
  const present = window.dshEnterpriseChat.present
  const original = { visible: true, bounds: { x: 80, y: 0, width: 860, height: 700 } }
  expect(present.mock.lastCall[0]).toMatchObject(original)
  present.mockClear()
  const menu = document.createElement('div')
  menu.className = 'dshAccountMenu'
  menu.setAttribute('role', 'menu')
  menu.getBoundingClientRect = () => new DOMRect(12, 400, 280, 240)
  await act(async () => document.body.append(menu))
  expect(present.mock.lastCall[0]).toMatchObject({ ...original, backdrop: true })
  await act(async () => menu.remove())
  expect(present.mock.lastCall[0]).toMatchObject(original)
  expect(present.mock.lastCall[0].backdrop).toBeUndefined()
})

it.each(['chat', 'knowledge', 'capabilities'])('presents a compact navigation tooltip above the native %s view without moving its content', async surface => {
  document.documentElement.dataset.platform = 'darwin'
  vi.stubGlobal('matchMedia', query => ({ matches: query === '(any-hover: hover)' }))
  const Tooltip = await installedWorkspaceTooltip(disposers)
  let content = new DOMRect(60, 64, 900, 650)
  const hintBounds = { x: 58, y: 198, width: 160, height: 26 }
  const measure = HTMLElement.prototype.getBoundingClientRect
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    if (this.id === 'dsh-panel-chat' || this.id === 'dsh-panel-remote') return content
    if (this.matches('.dshWorkspaceRail')) return new DOMRect(0, 64, 48, 600)
    if (this.matches('.dshWorkspaceRail [data-workspace-route]')) return new DOMRect(12, 195, 36, 54)
    if (this.matches('[role=tooltip]')) {
      const offset = Number.parseFloat(this.style.getPropertyValue('--dsh-sidebar-overlay-offset')) || 0
      return new DOMRect(hintBounds.x + offset, hintBounds.y, hintBounds.width, hintBounds.height)
    }
    return measure.call(this)
  })
  const ui = await mount(true, {}, false, undefined, false, { workspaceRoutes: true, renderWorkspace: true, Tooltip })
  if (surface === 'chat') await ui.click('chat')
  else {
    await ui.navigation([{ id: surface, label: surface, path: '/' + surface, primary: true }], '/' + surface)
    await act(async () => ui.controller.openRemoteModule(surface))
  }
  const present = window.dshEnterpriseChat.present
  const original = { visible: true, bounds: { x: 60, y: 64, width: 900, height: 650 } }
  expect(present.mock.lastCall[0]).toMatchObject(original)
  present.mockClear()
   const button = container.querySelector(`.dshWorkspaceRail [data-workspace-route="/${surface === 'chat' ? 'chat' : surface}"]`)
  const expectHint = () => {
    const tip = document.body.querySelector('[role=tooltip][data-portal]')
    expect(tip.querySelector('[data-workspace-rail-hint]').textContent).toBe(button.getAttribute('aria-label'))
     expect(tip.style.getPropertyValue('--dsh-sidebar-overlay-offset')).toBe('')
     expect(document.body.hasAttribute('data-dsh-rail-hint-native')).toBe(true)
     const hint = present.mock.lastCall?.[0]?.railHint
     expect(hint.text).toBe(button.getAttribute('aria-label'))
     const wide = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/u
     const textWidth = [...hint.text].reduce((sum, glyph) => sum + (wide.test(glyph) ? 13 : 7), 0)
     expect(hint.bounds).toMatchObject({ x: 48, y: 206, height: 33 })
     expect(hint.bounds.width).toBe(Math.min(360, Math.max(44, Math.ceil(textWidth) + 29)))
     expect(hint.bounds.width).toBeLessThan(360)
  }
  const expectDismissed = () => {
    expect(document.body.querySelector('[role=tooltip]')).toBeNull()
     expect(present.mock.lastCall?.[0]?.railHint).toBeUndefined()
  }
  await act(async () => button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })))
  expectHint()
  await act(async () => button.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse' })))
  expectDismissed()
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    button.focus()
  })
  expectHint()
  await act(async () => button.blur())
  expectDismissed()
  await act(async () => button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })))
  expectHint()
  await act(async () => button.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse' })))
  expectDismissed()
  expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  for (const [presentation] of present.mock.calls) expect(presentation).toMatchObject(original)

  // The native tooltip remains active even when the wider session list could
  // contain the DOM label, so every menu uses the same top-layer rendering.
  content = new DOMRect(288, 64, 672, 650)
  await ui.resize(container.querySelector(surface === 'chat' ? '#dsh-panel-chat' : '#dsh-panel-remote'))
  await act(async () => button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })))
  expect(document.body.querySelector('[role=tooltip] [data-workspace-rail-hint]').textContent).toBe(button.getAttribute('aria-label'))
  expect(present.mock.lastCall[0]).toMatchObject({ visible: true, bounds: { x: 288, y: 64, width: 672, height: 650 } })
   expect(present.mock.lastCall?.[0]?.railHint).toMatchObject({ text: button.getAttribute('aria-label') })
})

it('fits the bundled workspace hover card inside the sidebar without resizing Chat', async () => {
  const view = await mount(true)
  await view.click('chat')
  const sidebar = container.querySelector('aside')
  sidebar.setAttribute('data-dsh-sidebar-root', '')
  sidebar.dataset.dshSidebarWide = 'true'
  sidebar.getBoundingClientRect = () => new DOMRect(13, 59, 280, 800)
  const panel = container.querySelector('#dsh-panel-chat')
  panel.getBoundingClientRect = () => new DOMRect(305, 115, 900, 740)
  await view.resize(panel)
  const present = window.dshEnterpriseChat.present
  present.mockClear()
  const card = document.createElement('div')
  card.setAttribute('role', 'button')
  card.style.setProperty('--dsh-hover-preview-fade', '120ms')
  const offset = axis => Number.parseFloat(card.style.getPropertyValue(`--dsh-sidebar-overlay-offset${axis}`)) || 0
  card.getBoundingClientRect = () => new DOMRect(294 + offset(''), 445 + offset('-y'), 244, 108)
  try {
    await act(async () => document.body.append(card))
    expect(card.hasAttribute('data-dsh-hover-card')).toBe(false)
    expect(card.getBoundingClientRect().right).toBe(285)
    expect(card.getBoundingClientRect().top).toBe(477)
    expect(present).not.toHaveBeenCalled()
  } finally {
    await act(async () => card.remove())
  }
  expect(offset('')).toBe(0)
  expect(offset('-y')).toBe(0)
})

it('passes the right panel width to its resize handle without changing the work grid tracks', async () => {
  await mount(false)
  const panel = container.querySelector('#dsh-panel-work')
  expect(panel.style.getPropertyValue('--dsh-work-rightbar-width')).toBe('420px')
  expect(panel.style.gridTemplateColumns).toBe('')
  const styles = [...document.querySelectorAll('style')].map(style => style.textContent).join('\n')
  expect(styles).toContain('grid-template:minmax(0,1fr) / minmax(0,1fr) 0px')
  expect(styles).toContain('right:calc(var(--dsh-work-rightbar-width) - 4px)')
})

it('keeps Work selected when its confirmation closes and releases modal observers on unmount', async () => {
  const view = await mount(true)
  await view.click('chat')
  let portal
  await act(async () => { portal = hostDialog() })
  await view.click('work')
  await act(async () => portal.remove())
  expect(window.dshEnterpriseChat.present).toHaveBeenLastCalledWith(expect.objectContaining({ visible: false }))
  await act(async () => root.unmount())
  root = undefined
  window.dshEnterpriseChat.present.mockClear()
  await act(async () => { hostDialog() })
  expect(window.dshEnterpriseChat.present).toHaveBeenCalledTimes(0)
})

it('keeps native presentation stable while conversation content streams inside the app root', async () => {
  const view = await mount(true)
  await view.workLive({ blank: false, running: true })
  const onNavigationChange = vi.fn()
  const unsubscribe = view.controller.subscribe(onNavigationChange)
  await view.click('chat')
  onNavigationChange.mockClear()
  window.dshEnterpriseChat.present.mockClear()
  const queryAllSpy = vi.spyOn(document, 'querySelectorAll')
  try {
    await act(async () => {
      const stream = document.createElement('div')
      container.querySelector('[aria-label="work draft"]').parentElement.append(stream)
      for (let i = 0; i < 50; i++) {
        const span = document.createElement('span')
        span.className = 'token'
        span.textContent = 'token '
        stream.append(span)
        span.style.opacity = '1'
      }
    })
    await view.workLive({ blank: false, running: true })
    await view.workLive({ blank: false, running: true })
    expect(onNavigationChange).not.toHaveBeenCalled()
    expect(queryAllSpy).not.toHaveBeenCalled()
    expect(window.dshEnterpriseChat.present).toHaveBeenCalledTimes(0)
  } finally {
    queryAllSpy.mockRestore()
    unsubscribe()
  }
})

function deferredHistory() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const cloudRows = () => [...container.querySelectorAll('[data-history-kind=chat]')]
const historyResult = (items, epoch = 1, hasMore = false) => ({ epoch, items, hasMore })
const historyItem = (id, title = id) => ({ id, title, updatedAt: '2026-10-18' })

it('retains server order for same-second chats when another page arrives', async () => {
  const ui = await mount(true)
  const history = window.dshEnterpriseChat.history
  const first = ['z', 'm', 'x'].map(id => historyItem(id))
  history.mockResolvedValueOnce(historyResult(first, 1, true))
  await ui.account(true)
  const original = cloudRows()
  history.mockResolvedValueOnce(historyResult([historyItem('x'), historyItem('b'), historyItem('a')]))
  const more = [...container.querySelectorAll('button')].find(button => button.textContent === 'more')
  await act(async () => more.click())
  expect(cloudRows().map(row => row.title)).toEqual(['z', 'm', 'x', 'b', 'a'])
  original.forEach((row, index) => expect(cloudRows()[index]).toBe(row))
})

it('keeps cached rows and scroll position during same-account refresh, then replaces the list', async () => {
  const ui = await mount(true)
  const row = cloudRows()[0]
  const scroll = container.querySelector('.dshRecentHistory')
  scroll.scrollTop = 48
  const pending = deferredHistory()
  window.dshEnterpriseChat.history.mockReturnValueOnce(pending.promise)
  await ui.account(true)
  expect(cloudRows()[0]).toBe(row)
  expect(scroll.scrollTop).toBe(48)
  expect(scroll.textContent).not.toContain('historyLoading')
  await act(async () => pending.resolve(historyResult([historyItem('cloud-a', 'Renamed chat'), historyItem('cloud-b')])))
  expect(cloudRows().map(item => item.title)).toEqual(['Renamed chat', 'cloud-b'])
  expect(cloudRows()[0]).toBe(row)
})

it('keeps cached rows on refresh failure and replaces them with a successful empty response', async () => {
  const ui = await mount(true)
  const row = cloudRows()[0]
  window.dshEnterpriseChat.history.mockRejectedValueOnce(new Error('offline'))
  await ui.account(true)
  expect(cloudRows()[0]).toBe(row)
  const retry = [...container.querySelectorAll('button')].find(button => button.textContent === 'historyError')
  expect(retry).toBeDefined()
  window.dshEnterpriseChat.history.mockResolvedValueOnce(historyResult([]))
  await act(async () => retry.click())
  expect(cloudRows()).toHaveLength(0)
  expect(container.querySelector('[data-local-row]')).not.toBeNull()
})

it('keeps the last list while an account-state read fails', async () => {
  const ui = await mount(true)
  const row = cloudRows()[0]
  window.dshEnterpriseChat.state.mockRejectedValueOnce(new Error('state unavailable'))
  await ui.account(true)
  expect(cloudRows()[0]).toBe(row)
})

it('coalesces repeated account refresh notifications while history is pending', async () => {
  const ui = await mount(true)
  const pending = deferredHistory()
  window.dshEnterpriseChat.history.mockClear().mockReturnValue(pending.promise)
  await ui.account(true)
  await ui.account(true)
  await ui.account(true)
  expect(window.dshEnterpriseChat.history).toHaveBeenCalledTimes(1)
  expect(cloudRows()).toHaveLength(1)
  await act(async () => pending.resolve(historyResult([historyItem('fresh')])))
  expect(cloudRows()[0].title).toBe('fresh')
})

it.each(['poll', 'push'])('clears account-owned history on %s identity changes and rejects old responses', async source => {
  const ui = await mount(true)
  const oldRequest = deferredHistory(), newRequest = deferredHistory()
  window.dshEnterpriseChat.history.mockReturnValueOnce(oldRequest.promise).mockReturnValueOnce(newRequest.promise)
  await ui.account(true)
  if (source === 'poll') await ui.account(true, 2)
  else await ui.pushState({ connected: true, epoch: 2 })
  expect(cloudRows()).toHaveLength(0)
  await act(async () => oldRequest.resolve(historyResult([historyItem('old-account')], 1)))
  expect(cloudRows()).toHaveLength(0)
  await act(async () => newRequest.resolve(historyResult([historyItem('new-account')], 2)))
  expect(cloudRows().map(row => row.title)).toEqual(['new-account'])
})

it('clears cloud rows immediately on pushed logout and keeps local work rows', async () => {
  const ui = await mount(true)
  await ui.pushState({ connected: false, epoch: 2 })
  expect(cloudRows()).toHaveLength(0)
  expect(container.querySelector('[data-local-row]')).not.toBeNull()
})

it('keeps loaded pages visible until the entire refresh has completed', async () => {
  const ui = await mount(true)
  const firstPage = Array.from({ length: 40 }, (_, i) => historyItem(`page-1-${i}`))
  window.dshEnterpriseChat.history.mockResolvedValueOnce(historyResult(firstPage, 1, true))
  await ui.account(true)
  window.dshEnterpriseChat.history.mockResolvedValueOnce(historyResult([historyItem('page-2')]))
  await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'more').click())
  const secondPage = deferredHistory()
  window.dshEnterpriseChat.history.mockResolvedValueOnce(historyResult(firstPage.map(item => ({ ...item, title: 'updated' })), 1, true)).mockReturnValueOnce(secondPage.promise)
  await ui.account(true)
  expect(cloudRows()).toHaveLength(41)
  expect(cloudRows().some(row => row.title === 'updated')).toBe(false)
  await act(async () => secondPage.resolve(historyResult([historyItem('page-2-new')])))
  expect(cloudRows()).toHaveLength(41)
  expect(cloudRows().some(row => row.title === 'page-2-new')).toBe(true)
})

it('keeps a confirmed empty state visible while refreshing an empty history', async () => {
  const ui = await mount(true, { items: [] })
  window.dshEnterpriseChat.history.mockResolvedValueOnce(historyResult([]))
  await ui.account(true)
  const history = container.querySelector('.dshRecentHistory')
  expect(history.textContent).toBe('sidebarRecentChatsProject taskrecentEmpty')
  const pending = deferredHistory()
  window.dshEnterpriseChat.history.mockReturnValueOnce(pending.promise)
  await ui.account(true)
  expect(history.textContent).toBe('sidebarRecentChatsProject taskrecentEmpty')
  await act(async () => pending.resolve(historyResult([])))
})

it('refreshes cloud history on push transitions and focus without periodic state polling', async () => {
  const ui = await mount(true)
  const bridge = window.dshEnterpriseChat
  expect(bridge.history).toHaveBeenCalledTimes(1)
  const stateCalls = bridge.state.mock.calls.length
  vi.useFakeTimers()
  try {
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(bridge.state).toHaveBeenCalledTimes(stateCalls)
    expect(bridge.history).toHaveBeenCalledTimes(1)
    await ui.chatState({ conversationId: 'another' })
    expect(bridge.history).toHaveBeenCalledTimes(2)
    await ui.chatState({ connected: false })
    expect(container.querySelectorAll('[data-history-kind=chat]')).toHaveLength(0)
    await ui.chatState({ connected: true, epoch: 2 })
    expect(bridge.history).toHaveBeenCalledTimes(3)
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(bridge.history).toHaveBeenCalledTimes(4)
  } finally { vi.useRealTimers() }
})
