// The titlebar is loaded independently of the heavier page catalogue. The two
// surfaces share Harness's React instance and navigation controller.
const localEntries = [
  { id: '/chat', kind: 'local', route: '/chat', icon: 'chat', labelKey: 'menuChat' }
]
// The web workbench pages keep the product order shared with the desktop shell.
// They stay visible while the enterprise document is not authorized; opening
// one asks for sign-in instead of hiding the navigation entry.
const remoteEntries = [
  { moduleIds: ['knowledge'], icon: 'knowledge', labelKey: 'menuKnowledge' },
  { moduleIds: ['channel'], icon: 'channel', labelKey: 'menuSubscriptions' },
  { moduleIds: ['apps'], icon: 'apps', labelKey: 'menuApps' },
  { moduleIds: ['capabilities', 'skills'], icon: 'skills', labelKey: 'menuSkills' }
]
const pageSidebars = new Set(['/components'])
const nativeSurfaces = new Map([
  ['/ai-chat', 'code'], ['/ai-image-generation', 'image'], ['/project-board', 'board'], ['/multi-agent-chat', 'agents']
])

export function workspaceScene(path) {
  if (path === '/chat') return 'chat'
  return pageSidebars.has(path) || path.startsWith('/templates/') ? 'page' : 'workspace'
}

export function sidebarShortcut(event, binding, macos) {
  if (event.defaultPrevented || event.isComposing) return false
  if (event.code === 'Backslash' && !event.altKey && !event.shiftKey &&
    event.metaKey === macos && event.ctrlKey === !macos) return true
  return binding?.code === event.code &&
    ['control', 'meta', 'alt', 'shift'].every((name, i) =>
      binding.modifiers.includes(name) === [event.ctrlKey, event.metaKey, event.altKey, event.shiftKey][i])
}

const pageKey = path => path.startsWith('/admin/') ? 'admin' : path.slice(1)
const activeRoute = (path, dest) => path === dest || path.startsWith(dest + '/')
const mark = '/desktop-workspace/luokui-ai-logo.png'
const markDark = '/desktop-workspace/luokui-ai-logo-dark.png'
const iconFile = '/desktop-workspace/workspace-icons.svg'
const EMPTY_STATE = {}
const EMPTY_SUBSCRIBE = () => () => {}
const EMPTY_SNAPSHOT = () => EMPTY_STATE

/**
 * The fixed desktop navigation for the workspace shell. Workbench panel entries
 * supply their open action, while the web page entries keep the product order
 * even before the enterprise document reports its account-specific labels.
 */
export function buildDestinations({ entries = [], workspaceEntries = [] } = {}) {
  const panel = (panelId, route) => workspaceEntries.find(entry =>
    entry && (entry.panelId === panelId || entry.id === 'panel:' + panelId || (route && entry.route === route)))
  const remote = moduleIds => moduleIds
    .map(moduleId => entries.find(item => item?.id === moduleId))
    .find(Boolean)
  const remoteDestination = ({ moduleIds, icon, labelKey }) => {
    const entry = remote(moduleIds)
    const moduleId = entry?.id ?? moduleIds[0]
    return {
      id: 'remote:' + moduleId, kind: 'remote', moduleId, icon, labelKey,
      route: '/' + moduleId, label: entry?.label
    }
  }
  const panelDestination = (entry, fallback) => {
    if (!entry) return fallback
    return {
      ...entry,
      glyph: undefined,
      label: entry.label,
      icon: fallback.icon,
      labelKey: fallback.labelKey
    }
  }
  const botEntry = workspaceEntries.find(entry => entry && (entry.id === 'bot-return' || entry.route === '/multi-agent-chat'))
  const pluginsEntry = panel('plugins', '/plugins')
  const automationEntry = panel('code-workbench-layout', '/ai-chat')
  const imagesEntry = panel('copylee-image-gen.paintings', '/ai-image-generation')
  const tasksEntry = panel('super-kanban', '/project-board')
  const fixed = [
    localEntries[0],
    panelDestination(botEntry, { id: 'bot', kind: 'local', route: '/multi-agent-chat', icon: 'multi-agent-chat', labelKey: 'menuBot' }),
    panelDestination(tasksEntry, { id: 'tasks', kind: 'local', route: '/project-board', icon: 'project-board', labelKey: 'menuTasks' }),
    panelDestination(imagesEntry, { id: 'images', kind: 'local', route: '/ai-image-generation', icon: 'ai-image-generation', labelKey: 'menuImages' }),
    panelDestination(automationEntry, { id: 'automation', kind: 'local', route: '/ai-chat', icon: 'ai-chat', labelKey: 'menuAutomation' }),
    remoteDestination(remoteEntries[0]),
    remoteDestination(remoteEntries[1]),
    panelDestination(pluginsEntry, { id: 'plugins', kind: 'panel', route: '/plugins', icon: 'plugins', labelKey: 'menuPlugins' }),
    remoteDestination(remoteEntries[2]),
    remoteDestination(remoteEntries[3])
  ]
  const used = new Set([botEntry, pluginsEntry, automationEntry, imagesEntry, tasksEntry].filter(Boolean))
  const extras = workspaceEntries.filter(entry => entry && !used.has(entry))
  return [...fixed, ...extras]
}

export function createWorkspaceChrome(React, { Tooltip } = {}) {
  const h = React.createElement

  function Icon({ name }) {
    return h('svg', { 'aria-hidden': true, viewBox: '0 0 24 24', fill: 'currentColor', focusable: false },
      h('use', { href: iconFile + '#' + name }))
  }

  function RouteButton({ destination, active, t, navigate, openRemote, compact, inactive }) {
    const label = destination.label || t(destination.labelKey || pageKey(destination.route))
    const dest = destination.route
    const open = destination.open ?? (() => destination.kind === 'remote'
      ? (openRemote ? openRemote(destination.moduleId) : navigate(dest))
      : navigate(dest))
    const withHint = compact && Tooltip
    const button = h('button', {
      type: 'button', className: 'dshWorkspaceRoute', 'data-workspace-route': dest,
      'data-workspace-kind': destination.kind,
      title: withHint ? undefined : label, 'aria-label': label, 'aria-current': active ? 'page' : undefined,
      onClick: open
    }, destination.renderGlyph ? destination.renderGlyph(!inactive) : destination.glyph ?? h(Icon, { name: destination.icon }),
      h('span', { className: 'dshWorkspaceRouteLabel' }, label))
    return withHint ? h(Tooltip, {
      label: h('span', {
        'data-workspace-rail-hint': '',
        'data-workspace-rail-hint-kind': destination.kind
      }, label), side: 'right', portal: true, disabled: inactive
    }, button) : button
  }

  // The Harness host and template builds can use different React majors.
  // Set the native boolean attribute directly so hidden controls are inert in both.
  const navigationRef = (ref, inactive) => node => {
    if (ref) ref.current = node
    node?.toggleAttribute('inert', inactive)
  }

  // Hosted panel icons arrive as 16px outline sprites with one-pixel,
  // non-scaling strokes. Match their optical size and weight to the filled
  // shell glyphs without changing the original icons used outside the rail.
  const normalizeRailIcons = () => {
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return
    for (const use of document.querySelectorAll(':is(.dshWorkspaceRail,.dshWorkspaceDirectory) [data-workspace-route] svg[data-icon] use')) {
      const iconId = use.closest?.('svg[data-icon]')?.getAttribute('data-icon')
      if (!iconId) continue
      const normalizedId = `${iconId}-rail-normalized`
      let symbol = document.getElementById?.(normalizedId)
      if (!symbol) {
        const source = document.getElementById?.(iconId)
        if (!source || typeof source.cloneNode !== 'function') continue
        symbol = source.cloneNode(true)
        symbol.id = normalizedId
        // The rail stylesheet owns the stroke weight so every hosted outline icon
        // matches the filled shell glyphs in both collapsed and expanded navigation.
        symbol.removeAttribute('stroke-width')
        for (const element of symbol.querySelectorAll('[stroke-width], [vector-effect]')) {
          element.removeAttribute('stroke-width')
          element.removeAttribute('vector-effect')
        }
        source.parentNode?.appendChild(symbol)
      }
      use.setAttribute('href', `#${normalizedId}`)
    }
  }

  function DirectoryNav({ destinations, activeId, t, navigate, openRemote, navRef }) {
    return h('aside', {
      ref: navRef, className: 'dshWorkspaceRail'
    },
      h('nav', { 'aria-label': t('quickNavigation') },
        h('div', { className: 'dshWorkspaceNavBrand' },
          // Artwork switches with the theme rather than tinting the mark: the
          // brand supplies a dedicated inverse symbol for dark surfaces.
          h('img', { className: 'dshWorkspaceNavMarkLight', src: mark, alt: 'TanTan-AI' }),
          h('img', { className: 'dshWorkspaceNavMarkDark', src: markDark, alt: 'TanTan-AI' })),
        destinations.map(destination => h(RouteButton, {
          key: destination.id, destination, active: destination.id === activeId, t, navigate, openRemote, compact: true, inactive: false,
        }))),
      h('div', { id: 'dsh-workspace-safe-mode-seat', 'data-compact': 'true' }))
  }

  return function WorkspaceChrome({ path, native = false, navigation, shortcuts, t }) {
    const state = React.useSyncExternalStore(navigation.subscribe ?? EMPTY_SUBSCRIBE, navigation.snapshot ?? EMPTY_SNAPSHOT)
    const destinations = buildDestinations({
      entries: state.connected ? state.navigation?.entries : undefined,
      workspaceEntries: state.workspaceEntries
    })
    const activeId = (state.remotePageId && 'remote:' + state.remotePageId) ||
      (state.mode === 'work' && state.activePanelId &&
        destinations.find(destination => destination.panelId === state.activePanelId)?.id) ||
      destinations.find(destination => destination.kind !== 'remote' && activeRoute(path, destination.route))?.id
    const railRef = React.useRef(null)
    const scene = native ? 'workspace' : workspaceScene(path)
    const surface = native ? nativeSurfaces.get(path) : undefined
    const accountPlacement = 'compact'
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
    React.useLayoutEffect(() => { normalizeRailIcons() })
    React.useLayoutEffect(() => {
      document.body.dataset.dshWorkspaceNavDensity = 'compact'
      return () => { delete document.body.dataset.dshWorkspaceNavDensity }
    }, [])
    React.useLayoutEffect(() => {
      // Templates portal their right-side history or inspector control into
      // this seat. Notify on both edges, including a switch back to native UI.
      const signal = () => document.dispatchEvent(new Event('luokui:workspace-right-sidebar-slot-ready'))
      signal()
      return () => queueMicrotask(signal)
    }, [])
    React.useLayoutEffect(() => {
      const signal = () => document.dispatchEvent(new Event('luokui:workspace-account-slot-ready'))
      signal()
      return () => queueMicrotask(signal)
    }, [accountPlacement])
    // macOS lifts the Chat/Work switch above the caption toolbar but outside its
    // drag region, so a real press would start a window drag. Mirror the switch
    // rect onto the in-toolbar hole that carves the drag region out of the way.
    // Windows keeps the switch in the card content, so it needs no hole.
    const headerRef = React.useRef(null)
    React.useLayoutEffect(() => {
      if (scene !== 'chat' || document.documentElement.dataset.platform !== 'darwin') return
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
      // The sidebar animates for a few hundred milliseconds; sample again after
      // the transition so the hole lands exactly under the switch.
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
      layoutObserver.observe(document.body, { attributes: true, attributeFilter: ['data-dsh-workspace-nav-density', 'data-dsh-workspace-density'] })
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
    const openRemote = moduleId => navigation.openRemoteModule?.(moduleId)
    const tool = (icon, label, activate, extra = {}) => {
      const { className, ...rest } = extra
      return h('button', {
        type: 'button', className: 'dshWorkspaceTool' + (className ? ' ' + className : ''), 'aria-label': label, title: label, onClick: activate, ...rest
      }, h(Icon, { name: icon }))
    }
    const toggleChatSidebar = () => {
      const button = document.querySelector('[data-dsh-sidebar-root] [data-dsh-sidebar-toggle], [data-sidebar-opener]')
      button?.click()
    }
    return h(React.Fragment, null,
      h('header', { ref: headerRef, className: 'dshWorkspaceToolbar', 'aria-label': t('toolbar') },
        scene === 'chat' && h('span', { className: 'dshModeDragHole', 'aria-hidden': 'true' }),
        scene === 'chat' && h('span', { className: 'dshHeaderDragHole', 'aria-hidden': 'true' }),
        h('div', { className: 'dshWorkspaceToolbarStart' },
          scene === 'chat' && tool('sidebar', t('chatSidebarExpand'), toggleChatSidebar, { className: 'dshWorkspaceChatSidebarToggle' }),
          path.startsWith('/templates/') && tool('templates', t('templates'), () => navigate('/templates'))),
        h('div', { className: 'dshWorkspaceToolbarEnd' },
          h('div', { className: 'dshWorkspaceTools' },
            h('span', { 'data-workspace-actions-slot': '', className: 'dshWorkspacePortal dshWorkspaceActions' }),
            h('span', { 'data-workspace-right-sidebar-slot': '' })))),
      h(DirectoryNav, { destinations, activeId, t, navigate, openRemote, navRef: railRef }),
      h('div', { className: 'dshWorkspaceAccount', 'data-workspace-account-slot': accountPlacement }))
  }
}
