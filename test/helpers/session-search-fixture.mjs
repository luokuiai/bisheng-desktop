import defaultReact from 'react'
import * as defaultReactDOM from 'react-dom/client'
import * as defaultJsx from 'react/jsx-runtime'

// Host stores and search transport are fixtures; native checks supply shipped shared modules.
export function createSessionSearchFixture(workspaceSource, desktopSource, { groupBy = 'flat', shared = true, archivedOnly = false, archivedSessionIds = [], locale, runtime = {}, icons = {}, desktopControls, wide = true, workspaceItems = [], groupExpansion = {}, botNavigation, workspacePath, isSessionVisible = () => true, isWorkspaceVisible = () => true, searchSessions = async () => ({ items: [], hasMore: false }) } = {}) {
  const React = runtime.react || defaultReact
  const { createRoot } = runtime['react-dom/client'] || defaultReactDOM
  const jsx = runtime['react/jsx-runtime'] || defaultJsx
  const primitives = runtime['@deepseek-ai/dsh-client-ui-primitives'] || runtime['@deepseek-ai/dsh-client-ui-primitives/client'] || new Proxy({}, { get: (_, name) => name === 'relativeTime'
    ? () => ({ unit: 'day', n: 1 })
    : name.startsWith('Icon') ? icons[name] ?? (() => null)
      : ({ children, anchor }) => React.createElement(React.Fragment, null, anchor || children) })
  const store = { createSnapshotStore(value) {
    const listeners = new Set()
    return { getSnapshot: () => value, set(next) { value = next; listeners.forEach(fn => fn()) }, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) } }
  } }
  const modules = { react: React, 'react/jsx-runtime': jsx, '@deepseek-ai/cordis': { Service: class {} }, '@deepseek-ai/dsh-client-store': store, '@deepseek-ai/dsh-client-ui-primitives': primitives, '@deepseek-ai/dsh-client-ui-primitives/client': primitives }
  function load(source, names) {
    let runtime
    const previous = window.__ModuleLoader__
    window.__ModuleLoader__ = { load({ factory }) { runtime = factory(name => {
      if (name in modules) return modules[name]
      throw new Error(`Unexpected fixture dependency: ${name}`)
    }) } }
    const returnIndex = source.lastIndexOf('return module.exports')
    if (returnIndex < 0) throw new Error('Fixture module does not export module.exports')
    const exposed = source.slice(0, returnIndex)
      + `return Object.assign({}, module.exports, { ${names.join(', ')} })`
      + source.slice(returnIndex + 'return module.exports'.length)
    try { new Function(exposed)() }
    finally { window.__ModuleLoader__ = previous }
    return runtime
  }
  const { WorkspaceBrowser, createWorkspaceShortcutControls, zh, en } = load(workspaceSource, ['WorkspaceBrowser', 'createWorkspaceShortcutControls', 'zh', 'en'])
  const { SharedCollection, MODES_COPY, CLOUD_DELETE_COPY } = load(desktopSource, ['SharedCollection', 'MODES_COPY', 'CLOUD_DELETE_COPY'])
  const workspaceCopy = locale === 'zh' ? zh : en
  const t = key => locale ? workspaceCopy[key] || key : key
  const desktopT = key => locale ? MODES_COPY[locale][key] || key : key
  const controls = createWorkspaceShortcutControls()
  const catalog = { phase: 'ready', projectionsBySession: {}, ids: ['one', 'two'], byId: Object.fromEntries(['one', 'two'].map(id => [id, { id, title: `会话 ${id}`, updatedAt: 1, blank: false, retainedBy: {} }])) }
  const workspaces = { phase: 'ready', state: 'ready', items: workspaceItems, archivedSessionIds, pinnedSessionIds: [] }
  const view = { groupBy, orderBy: 'updated', archivedFilter: archivedOnly ? 'only' : 'default', groupExpansion: { '': true, ...groupExpansion }, sessionOrderByAccount: {}, unreadSessionIds: [] }
  let cloud = { mode: 'work', workspacePath, page: 1, historyPhase: 'ready', items: [{ id: 'cloud', title: '云端会话', updatedAt: '2026-01-01T00:00:00Z' }] }
  const cloudListeners = new Set()
  const opened = []
  const navigation = { snapshot: () => cloud, subscribe: fn => { cloudListeners.add(fn); return () => cloudListeners.delete(fn) }, open: id => opened.push(`chat:${id}`) }
  const actions = Object.fromEntries(['retainAccountKeys', 'syncSessionOrders', 'setGroupExpanded', 'setSessionOrder'].map(name => [name, () => {}]))
  const props = {
    wide,
    expandSidebar() { props.wide = true; render() },
    desktopSearch: Boolean(desktopControls),
    usePanelInfo: selector => selector({ activePanelId: null }),
    useSessions: selector => selector(catalog),
    useSessionStatus: selector => selector(new Map()),
    useWorkspaces: selector => selector(workspaces),
    useStore: selector => selector(view),
    useHostInfo: selector => selector({ home: '/fixture' }),
    useShortcuts: selector => selector([]),
    useWorkspaceShortcuts: selector => selector(React.useSyncExternalStore(controls.state.subscribe, controls.state.getSnapshot)),
    useSessionVisibility: selector => selector(0),
    useWorkspaceVisibility: selector => selector(0),
    isSessionVisible,
    isWorkspaceVisible,
    useDirectoryFlow: selector => selector(Boolean(desktopControls)),
    requestSearch: controls.search,
    closeAddWorkspace: controls.closeAdd,
    searchSessions,
    searchResultLimit: 20,
    open: id => opened.push(`work:${id}`),
    useSectionScroller: () => ({ bindScrollerRef: () => {} }),
    useWorkspaceActionRequest: () => null,
    useContextMenu: () => ({ getTriggerProps: () => ({}), menuProps: { open: false, onClose: () => {}, items: [] } }),
    useContextMenuOpener: () => ({ open: false, openMenu: () => {}, closeMenu: () => {}, getTriggerProps: () => ({}), menuProps: { open: false, onClose: () => {}, items: [] } }),
    useWorkspaceAccess: () => true,
    useSessionAccess: () => true,
    renderFactorySlot: () => null,
    actions,
    renderSlot: (name, props, options) => {
      if (desktopControls && name === 'sidebar.workspaces.search') {
        return React.createElement(desktopControls.ChatSearch, {
          ...props, caption: desktopT('quickSearch'),
          triggerIcon: React.createElement(primitives.IconSearchOutlineRegular, { size: 16, 'aria-hidden': true })
        })
      }
      if (shared && name === 'sidebar.workspaces.collection') {
        return React.createElement(SharedCollection, { ...props, navigation, botNavigation, t: desktopT, deleteText: key => CLOUD_DELETE_COPY[locale || 'en'][key] })
      }
      return options?.fallback
    },
    t
  }
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  function render() {
    const browser = React.createElement(WorkspaceBrowser, props)
    root.render(desktopControls
      ? React.createElement(React.Fragment, null,
        React.createElement('div', { 'data-shell-overlay': '', style: { display: 'contents' } }),
        React.createElement('div', { className: 'pI_x6G_sidebarCol' },
          React.createElement('div', { 'data-dsh-sidebar-root': '' },
            React.createElement('div', { className: 'dshChatSidebarNew' },
              React.createElement(desktopControls.ChatNewSession, { label: 'New session', ariaLabel: 'New session', onClick() {} })),
            React.createElement('div', { className: 'dshChatWorkspaceList' }, browser))))
      : browser)
  }
  return {
    host, catalog, workspaces, get cloud() { return cloud }, opened, navigation,
    updateCloud(patch) { cloud = { ...cloud, ...patch }; cloudListeners.forEach(fn => fn()) },
    mount: render,
    leave() { root.render(null) },
    requestSearch: controls.search,
    setGrouping(group) { view.groupBy = group; render() },
    setArchivedOnly(only) { view.archivedFilter = only ? 'only' : 'default'; render() },
    addWorkspace(workspace) { workspaces.items = [...workspaces.items, workspace]; render() },
    openSearch: () => host.querySelector(`[aria-label="${t('search.sessions.aria')}"]`).click(),
    type(query) {
      const input = host.querySelector(`input[placeholder="${t('search.placeholder')}"]`)
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, query)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    },
    clear: () => host.querySelector(`[aria-label="${t('search.clear')}"]`).click(),
    escape: () => host.querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    unmount() { root.unmount(); host.remove() }
  }
}
