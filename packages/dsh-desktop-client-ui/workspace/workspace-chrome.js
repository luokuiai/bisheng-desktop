import { DesktopNavigationItem, DesktopNavigationRail } from '@luokui/ui/desktop-layout'
import { workspaceLibrary } from '@luokui/ui/components/workspace/navigation.ts'
import { Tooltip, TooltipTrigger } from '@luokui/ui/components/base/tooltip/tooltip.tsx'
import { Focusable } from 'react-aria-components/Tooltip'

// The titlebar is loaded independently of the heavier page catalogue. The two
// surfaces share Harness's React instance and navigation controller.
const localEntries = [
  { id: '/chat', kind: 'local', route: '/chat', icon: 'chat', label: '\u5bf9\u8bdd', group: 'workspace' },
  { id: '/multi-agent-chat', kind: 'local', route: '/multi-agent-chat', icon: 'bots', label: 'Bot', group: 'workspace' },
  { id: '/project-board', kind: 'local', route: '/project-board', icon: 'tasks', label: '\u4efb\u52a1', group: 'workspace' },
  { id: '/ai-image-generation', kind: 'local', route: '/ai-image-generation', icon: 'images', label: '\u751f\u56fe', group: 'workspace' }
]

// The platform menu is a fixed product order. Entries are emitted only after
// the enterprise document authorizes them for the current account.
const remoteEntries = [
  { moduleIds: ['knowledge'], icon: 'knowledge', label: '\u77e5\u8bc6', group: 'knowledge' },
  { moduleIds: ['channel'], icon: 'subscriptions', label: '\u8ba2\u9605', group: 'knowledge' },
  { moduleIds: ['plugins'], icon: 'plugins', label: '\u63d2\u4ef6', group: 'ecosystem' },
  { moduleIds: ['apps', 'square'], icon: 'apps', label: '\u5e94\u7528', group: 'ecosystem' },
  { moduleIds: ['skills', 'capabilities'], icon: 'tools', label: '\u6280\u80fd', group: 'ecosystem' }
]
const pageSidebars = new Set(['/components'])
const nativeSurfaces = new Map([
  ['/ai-chat', 'code'], ['/ai-image-generation', 'image'], ['/project-board', 'board'], ['/multi-agent-chat', 'agents']
])

export function workspaceScene(path) {
  if (path === '/chat') return 'chat'
  return pageSidebars.has(path) || path.startsWith('/templates/') ? 'page' : 'workspace'
}

const pageKey = path => path.startsWith('/admin/') ? 'admin' : path.slice(1)
const activeRoute = (path, dest) => path === dest || path.startsWith(dest + '/')
const mark = '/desktop-workspace/luokui-ai-logo.png'
const EMPTY_STATE = {}
const EMPTY_SUBSCRIBE = () => () => {}
const EMPTY_SNAPSHOT = () => EMPTY_STATE
const templatesIcon = workspaceLibrary.find(entry => entry.id === 'templates').icon

/**
 * One flat destination list for the whole shell. New workbench entries come
 * first, then the native plugin panel and the authorized enterprise modules.
 * The caller renders this list as-is: no group headings and no replacement of
 * either set by the other.
 */
export function buildDestinations({ entries = [], workspaceEntries = [] } = {}) {
  // Each built-in destination still belongs to its plugin/panel. Keep the
  // conversation entry permanent, but hide a product surface once its panel
  // (or Bot controller) is no longer loaded so uninstalled plugins do not
  // leave dead icons in the rail.
  const available = new Set(localEntries.filter(entry => {
    if (entry.route === '/chat') return true
    if (entry.route === '/multi-agent-chat') return workspaceEntries.some(item => item.route === '/multi-agent-chat')
    if (entry.route === '/project-board') return workspaceEntries.some(item => item.route === '/project-board' || item.panelId === 'super-kanban')
    if (entry.route === '/ai-image-generation') return workspaceEntries.some(item => item.route === '/ai-image-generation' || item.panelId === 'copylee-image-gen.paintings')
    return false
  }).map(entry => entry.route))
  const destinations = localEntries.filter(entry => available.has(entry.route)).map(entry => ({ ...entry }))
  const schedules = workspaceEntries.find(entry => entry.panelId === 'schedules')
  if (schedules) destinations.push({ ...schedules, icon: 'automation', label: '\u81ea\u52a8\u5316', group: 'workspace' })
  const plugins = workspaceEntries.find(entry => entry.panelId === 'plugins' || entry.route === '/plugins')
  for (const { moduleIds, icon, label, group } of remoteEntries) {
    const entry = moduleIds.map(moduleId => entries.find(item => item?.id === moduleId)).find(Boolean)
    if (moduleIds[0] === 'plugins' && !entry && plugins) {
      destinations.push({ ...plugins, icon: 'plugins', label: '\u63d2\u4ef6', group: 'ecosystem' })
    }
    // An absent report is not authorization. Remote menus appear only after
    // the connected enterprise document publishes the current account's list.
    if (!entry) continue
    const moduleId = entry.id
    destinations.push({
      id: 'remote:' + moduleId, kind: 'remote', moduleId, icon, group,
      route: '/' + moduleId, label, unread: moduleId === 'channel' && entry.unread === true
    })
  }
  return destinations
}

export function createWorkspaceChrome(React) {
  const h = React.createElement

  function RouteButton({ destination, active, t, navigate, openRemote }) {
    const label = destination.label || t(destination.labelKey || pageKey(destination.route))
    const dest = destination.route
    const open = destination.open ?? (() => destination.kind === 'remote'
      ? (openRemote ? openRemote(destination.moduleId) : navigate(dest))
      : navigate(dest))
    const button = h(DesktopNavigationItem, {
      type: 'button', className: 'dshWorkspaceRoute', 'data-workspace-route': dest,
      'data-workspace-kind': destination.kind,
      'aria-label': label, 'aria-current': active ? 'page' : undefined,
      onClick: open, icon: destination.icon, label, unread: destination.unread,
      'data-workspace-group': destination.group || 'workspace'
    })
    return h(TooltipTrigger, null,
      h(Focusable, null, button),
      h(Tooltip, { placement: 'right', 'data-workspace-rail-tooltip': '' }, h('span', {
        'data-workspace-rail-hint': '',
        'data-workspace-rail-hint-kind': destination.kind
      }, label)))
  }

  return function WorkspaceChrome({ path, native = false, navigation, t }) {
    const state = React.useSyncExternalStore(navigation.subscribe ?? EMPTY_SUBSCRIBE, navigation.snapshot ?? EMPTY_SNAPSHOT)
    const destinations = buildDestinations({
      entries: state.connected ? state.navigation?.entries : undefined,
      workspaceEntries: state.workspaceEntries
    })
    const activeId = (state.remotePageId && 'remote:' + state.remotePageId) ||
      (state.mode === 'work' && state.activePanelId &&
        destinations.find(destination => destination.panelId === state.activePanelId)?.id) ||
      destinations.find(destination => destination.kind !== 'remote' && activeRoute(path, destination.route))?.id
    const scene = native ? 'workspace' : workspaceScene(path)
    const surface = native ? nativeSurfaces.get(path) : undefined
    // Only the macOS caption hosts the conversation header. Windows keeps it in
    // the chat card so the AI chat top stays under the caption row.
    const captionSessionToolbar = document.documentElement.dataset.platform === 'darwin'
    const sessionToolbar = captionSessionToolbar && scene === 'chat' && state.mode === 'work' && state.nativeWork && !state.panelOpen
    React.useLayoutEffect(() => {
      const body = document.body
      body.dataset.dshWorkspaceScene = scene
      if (surface) body.dataset.dshWorkspaceNative = surface
      // Published board and team clients keep their content sidebars alongside host navigation.
      if (surface === 'board' || surface === 'agents') body.dataset.dshWorkspaceDensity = 'expanded'
      return () => {
        delete body.dataset.dshWorkspaceScene
        delete body.dataset.dshWorkspaceNative
        delete body.dataset.dshWorkspaceDensity
      }
    }, [scene, surface])
    React.useLayoutEffect(() => {
      // Templates portal their right-side history or inspector control into
      // this seat. Notify on both edges, including a switch back to native UI.
      const signal = () => document.dispatchEvent(new Event('luokui:workspace-right-sidebar-slot-ready'))
      signal()
      return () => queueMicrotask(signal)
    }, [sessionToolbar])
    React.useLayoutEffect(() => {
      const signal = () => document.dispatchEvent(new Event('luokui:workspace-account-slot-ready'))
      signal()
      return () => queueMicrotask(signal)
    }, [])
    // macOS lifts the Chat/Work switch above the caption toolbar but outside its
    // drag region, so a real press would start a window drag. Mirror the switch
    // rect onto the in-toolbar hole that carves the drag region out of the way.
    // Windows keeps the switch in the card content, so it needs no hole.
    const headerRef = React.useRef(null)
    React.useLayoutEffect(() => {
      if (scene !== 'chat' || !captionSessionToolbar) return
      const header = headerRef.current
      if (!header) return
      // The measured drag hole is an enhancement for real Chromium pages; the
      // settings-preview tests mount the chrome with a minimal DOM stub.
      if (typeof MutationObserver !== 'function' || typeof document.querySelector !== 'function') return
      const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (callback) => setTimeout(callback, 16)
      const caf = typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : clearTimeout
      let frame = 0
      let attempts = 0
      const timers = new Set()
      let observed = null
      // jsdom and older harness pages have no ResizeObserver; the measured hole
      // is an enhancement, so degrade to the mutation/resize triggers instead.
      const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => schedule()) : null
      const update = () => {
        frame = 0
        const segment = document.querySelector('.dshChatSegment')
        if (!segment) {
          if (observed) { resize?.unobserve(observed); observed = null }
          header.style.removeProperty('--dsh-mode-hole-left')
          header.style.removeProperty('--dsh-mode-hole-width')
          // The picker is mounted by the client plugin after the chrome; keep
          // sampling frames for a while instead of depending on a later event.
          if (attempts++ < 600) frame = raf(update)
          return
        }
        attempts = 0
        if (observed !== segment) {
          if (observed) resize?.unobserve(observed)
          observed = segment
          resize?.observe(segment)
          const card = segment.closest('#dsh-panel-chat, #dsh-panel-work')
          if (card) resize?.observe(card)
        }
        const rect = segment.getBoundingClientRect()
        header.style.setProperty('--dsh-mode-hole-left', `${Math.round(rect.left)}px`)
        header.style.setProperty('--dsh-mode-hole-width', `${Math.round(rect.width)}px`)
      }
      const schedule = () => { if (!frame) frame = raf(update) }
      // Sample once more after the context or detail panel has settled.
      const scheduleBurst = () => {
        schedule()
        for (const delay of [120, 320, 620]) {
          const timer = setTimeout(() => { timers.delete(timer); schedule() }, delay)
          timers.add(timer)
        }
      }
      update()
      scheduleBurst()
      resize?.observe(document.documentElement)
      const layoutObserver = new MutationObserver(scheduleBurst)
      layoutObserver.observe(document.body, { attributes: true, attributeFilter: ['data-dsh-workspace-density'] })
      window.addEventListener('resize', scheduleBurst)
      return () => {
        if (frame) caf(frame)
        for (const timer of timers) clearTimeout(timer)
        resize?.disconnect()
        layoutObserver.disconnect()
        window.removeEventListener('resize', scheduleBurst)
      }
    }, [scene])
    const navigate = navigation.navigate
    const openRemote = navigation.openRemoteModule
    const tool = (Icon, label, activate) => h('button', {
      type: 'button', className: 'dshWorkspaceTool', 'aria-label': label, title: label, onClick: activate
    }, h(Icon, { 'aria-hidden': true, focusable: false }))
    return h(React.Fragment, null,
      h('header', { ref: headerRef, className: 'dshWorkspaceToolbar', 'aria-label': t('toolbar') },
        scene === 'chat' && h('span', { className: 'dshModeDragHole', 'aria-hidden': 'true' }),
        h('div', { className: 'dshWorkspaceToolbarStart' },
          path.startsWith('/templates/') && tool(templatesIcon, t('templates'), () => navigate('/templates'))),
        h('div', { className: 'dshWorkspaceToolbarEnd' },
          sessionToolbar && h('div', { 'data-workspace-session-toolbar': '' }),
          h('div', { className: 'dshWorkspaceTools' },
            h('span', { 'data-workspace-actions-slot': '', className: 'dshWorkspacePortal dshWorkspaceActions' }),
            h('span', { 'data-workspace-right-sidebar-slot': '' })))),
      h('aside', { className: 'dshWorkspaceRail dshSharedWorkspaceUi' },
        h(DesktopNavigationRail, {
          'aria-label': t('navigation'),
          brand: h('img', { className: 'dshWorkspaceNavBrand', src: mark, alt: 'LUOKUI-AI' })
        },
          destinations.flatMap((destination, index) => {
            const previous = destinations[index - 1]
            const separator = previous && previous.group !== destination.group ? [h('div', {
              key: 'rail-separator:' + destination.id,
              className: 'dshWorkspaceRailSeparator',
              'aria-hidden': 'true'
            })] : []
            return [...separator, h(RouteButton, {
              key: destination.id, destination, active: destination.id === activeId, t, navigate, openRemote
            })]
          })),
        h('div', { id: 'dsh-workspace-safe-mode-seat', 'data-compact': 'true' })),
      h('div', { className: 'dshWorkspaceAccount', 'data-workspace-account-slot': 'compact' }))
  }
}







