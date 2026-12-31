import { retainSettingsFocus } from './settings-focus.js'

// The titlebar is loaded independently of the heavier page catalogue. The two
// surfaces share Harness's React instance and navigation controller.
const localEntries = [
  { id: '/chat', kind: 'local', route: '/chat', icon: 'chat', labelKey: 'menuChat' }
]
// The web workbench pages keep the product order shared with the desktop shell.
// They stay visible while the enterprise document is not authorized; opening
// one asks for sign-in instead of hiding the navigation entry.
const remoteEntries = [
  { moduleIds: ['knowledge'], icon: 'knowledge', labelKey: 'menuKnowledge', webDefaults: ['知识', 'Knowledge'] },
  { moduleIds: ['channel'], icon: 'channel', labelKey: 'menuSubscriptions', webDefaults: ['订阅', 'Channel', 'Subscriptions'] },
  { moduleIds: ['apps'], icon: 'apps', labelKey: 'menuApps', webDefaults: ['应用', 'Apps'] },
  { moduleIds: ['capabilities', 'skills'], icon: 'skills', labelKey: 'menuSkills', webDefaults: ['技能', 'Skills'] }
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
const FALLBACK_THEME = { subscribe: EMPTY_SUBSCRIBE, snapshot: () => 'light', set: () => {} }

const THEME_TRANSITION_DURATION = 820
const THEME_TRANSITION_EASING = 'cubic-bezier(0.16, 1, 0.3, 1)'
const THEME_TRANSITION_STYLE_ID = 'dsh-workspace-theme-transition-style'
let themeTransitionRunning = false

function createBlurCircleMask() {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">',
    '<defs><filter id="blur" x="-50%" y="-50%" width="200%" height="200%">',
    '<feGaussianBlur stdDeviation="2" /></filter></defs>',
    '<circle cx="50" cy="50" r="42" fill="white" filter="url(#blur)" />',
    '</svg>'
  ].join('')
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

function installThemeTransitionStyle({ x, y }, radius) {
  document.getElementById(THEME_TRANSITION_STYLE_ID)?.remove()
  const mask = createBlurCircleMask()
  const finalMaskSize = radius * 2.5
  const finalMaskX = x - finalMaskSize / 2
  const finalMaskY = y - finalMaskSize / 2
  const style = document.createElement('style')
  style.id = THEME_TRANSITION_STYLE_ID
  style.textContent = `
    ::view-transition-new(root) {
      -webkit-mask-image: ${mask};
      mask-image: ${mask};
      -webkit-mask-repeat: no-repeat;
      mask-repeat: no-repeat;
      animation: dsh-workspace-theme-mask-reveal ${THEME_TRANSITION_DURATION}ms ${THEME_TRANSITION_EASING} both;
      transform-origin: ${x}px ${y}px;
      will-change: -webkit-mask-size, -webkit-mask-position, mask-size, mask-position;
    }
    @keyframes dsh-workspace-theme-mask-reveal {
      from {
        -webkit-mask-position: ${x}px ${y}px;
        mask-position: ${x}px ${y}px;
        -webkit-mask-size: 0px 0px;
        mask-size: 0px 0px;
      }
      to {
        -webkit-mask-position: ${finalMaskX}px ${finalMaskY}px;
        mask-position: ${finalMaskX}px ${finalMaskY}px;
        -webkit-mask-size: ${finalMaskSize}px ${finalMaskSize}px;
        mask-size: ${finalMaskSize}px ${finalMaskSize}px;
      }
    }
  `
  document.head.appendChild(style)
  return style
}

function normalizedThemeOrigin(origin, element) {
  const bounds = element?.getBoundingClientRect?.()
  const fallback = bounds
    ? { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 }
    : { x: window.innerWidth / 2, y: window.innerHeight / 2 }
  const x = origin?.x ?? fallback.x
  const y = origin?.y ?? fallback.y
  return {
    x: Math.min(Math.max(x, 0), window.innerWidth),
    y: Math.min(Math.max(y, 0), window.innerHeight)
  }
}

/** Reveal the next palette from the trigger with the demo's soft circular mask. */
async function applyThemeWithTransition(themeStore, next, { origin = null, element = null } = {}) {
  if (typeof document === 'undefined' || !themeStore || typeof themeStore.set !== 'function') return
  const current = themeStore.snapshot?.() === 'dark' ? 'dark' : 'light'
  if (current === next) return
  const reduceMotion = typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (typeof document.startViewTransition !== 'function' || reduceMotion) {
    themeStore.set(next)
    return
  }
  if (themeTransitionRunning) return
  const { x, y } = normalizedThemeOrigin(origin, element)
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  )
  themeTransitionRunning = true
  document.documentElement.classList.add('theme-transitioning')
  const transitionStyle = installThemeTransitionStyle({ x, y }, radius)
  try {
    const transition = document.startViewTransition(() => {
      themeStore.set(next)
    })
    await transition.ready
    await transition.finished
  } catch {
    if ((themeStore.snapshot?.() === 'dark' ? 'dark' : 'light') !== next) themeStore.set(next)
  } finally {
    transitionStyle.remove()
    document.documentElement.classList.remove('theme-transitioning')
    themeTransitionRunning = false
  }
}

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
  const remoteDestination = ({ moduleIds, icon, labelKey, webDefaults }) => {
    const entry = remote(moduleIds)
    const moduleId = entry?.id ?? moduleIds[0]
    // The web report can lag a language switch and carries no locale or custom-name flag.
    // Translate only known defaults through the desktop dictionary, keeping tenant names.
    const label = webDefaults.includes(entry?.label) ? undefined : entry?.label
    return {
      id: 'remote:' + moduleId, kind: 'remote', moduleId, icon, labelKey,
      route: '/' + moduleId, label
    }
  }
  const panelDestination = (entry, fallback, labelKey) => {
    if (!entry) return fallback
    return {
      ...entry,
      glyph: undefined,
      label: labelKey ? undefined : entry.label,
      icon: fallback.icon,
      labelKey: labelKey || fallback.labelKey
    }
  }
  const botEntry = workspaceEntries.find(entry => entry && (entry.id === 'bot-return' || entry.route === '/multi-agent-chat'))
  const pluginsEntry = panel('plugins', '/plugins')
  const automationEntry = panel('code-workbench-layout', '/ai-chat')
  const imagesEntry = panel('copylee-image-gen.paintings', '/ai-image-generation')
  const tasksEntry = panel('super-kanban', '/project-board')
  // Plugin-backed destinations exist only while their plugin supplies a
  // registered entry. Do not keep placeholder rail rows for uninstalled or
  // disabled workbench plugins.
  const fixed = [
    localEntries[0],
    botEntry && panelDestination(botEntry, { id: 'bot', kind: 'local', route: '/multi-agent-chat', icon: 'multi-agent-chat', labelKey: 'menuBot' }),
    tasksEntry && panelDestination(tasksEntry, { id: 'tasks', kind: 'local', route: '/project-board', icon: 'project-board', labelKey: 'menuTasks' }),
    imagesEntry && panelDestination(imagesEntry, { id: 'images', kind: 'local', route: '/ai-image-generation', icon: 'ai-image-generation', labelKey: 'menuImages' }),
    automationEntry && panelDestination(automationEntry, { id: 'automation', kind: 'local', route: '/ai-chat', icon: 'ai-chat', labelKey: 'menuCode' }, 'menuCode'),
    remoteDestination(remoteEntries[0]),
    remoteDestination(remoteEntries[1]),
    pluginsEntry && panelDestination(pluginsEntry, { id: 'plugins', kind: 'panel', route: '/plugins', icon: 'plugins', labelKey: 'menuPlugins' }),
    remoteDestination(remoteEntries[2]),
    remoteDestination(remoteEntries[3])
  ].filter(Boolean)
  const used = new Set([botEntry, pluginsEntry, automationEntry, imagesEntry, tasksEntry].filter(Boolean))
  const extras = workspaceEntries.filter(entry => entry && !used.has(entry)).map(entry => {
    // The schedule panel label stays short in the rail while its page keeps its own heading.
    if (entry.panelId === 'schedules' || entry.id === 'panel:schedules' || entry.route === '/panel/schedules') {
      return { ...entry, label: undefined, labelKey: 'menuSchedules' }
    }
    return entry
  })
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

  function ThemeControl({ themeStore, t }) {
    const mode = React.useSyncExternalStore(
      themeStore.subscribe ?? EMPTY_SUBSCRIBE,
      themeStore.snapshot ?? (() => 'light'),
      () => 'light'
    )
    const dark = mode === 'dark'
    const label = t(dark ? 'light' : 'dark')
    return h('button', {
      type: 'button', className: 'dshWorkspaceTheme', 'data-workspace-theme-toggle': '',
      'aria-label': label, title: label, 'aria-pressed': dark,
      onClick: event => {
        const origin = event.clientX === 0 && event.clientY === 0
          ? null
          : { x: event.clientX, y: event.clientY }
        void applyThemeWithTransition(themeStore, dark ? 'light' : 'dark', {
          origin, element: event.currentTarget
        })
      }
    }, h(Icon, { name: dark ? 'sun' : 'moon' }))
  }

  function DirectoryNav({ destinations, activeId, t, navigate, openRemote, navRef, themeStore }) {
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
      h(ThemeControl, { themeStore, t }),
      h('div', { id: 'dsh-workspace-safe-mode-seat', 'data-compact': 'true' }))
  }

  return function WorkspaceChrome({ path, native = false, navigation, shortcuts, theme, t }) {
    React.useLayoutEffect(() => retainSettingsFocus(document), [])
    const themeStore = theme && typeof theme.snapshot === 'function' ? theme : FALLBACK_THEME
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
    const toggleChatSidebar = () => {
      const button = document.querySelector('[data-dsh-sidebar-root] [data-dsh-sidebar-toggle], [data-sidebar-opener]')
      if (button && typeof button.click === 'function') button.click()
    }
    const tool = (icon, label, activate, extra = {}) => {
      const { className, ...rest } = extra
      return h('button', {
        type: 'button', className: 'dshWorkspaceTool' + (className ? ' ' + className : ''), 'aria-label': label, title: label, onClick: activate, ...rest
      }, h(Icon, { name: icon }))
    }
    return h(React.Fragment, null,
      h('header', { ref: headerRef, className: 'dshWorkspaceToolbar', 'aria-label': t('toolbar') },
        scene === 'chat' && h('span', { className: 'dshModeDragHole', 'aria-hidden': 'true' }),
        scene === 'chat' && h('span', { className: 'dshHeaderDragHole', 'aria-hidden': 'true' }),
        scene === 'chat' && h('button', {
          type: 'button', className: 'dshWorkspaceChatSidebarExpand',
          'data-workspace-chat-sidebar-expand': '',
          'aria-label': t('chatSidebarExpand'), title: t('chatSidebarExpand'),
          onClick: toggleChatSidebar
        }, h(Icon, { name: 'sidebar' })),
        h('div', { className: 'dshWorkspaceToolbarStart' },
          path.startsWith('/templates/') && tool('templates', t('templates'), () => navigate('/templates'))),
        h('div', { className: 'dshWorkspaceToolbarEnd' },
          h('div', { className: 'dshWorkspaceTools' },
            h('span', { 'data-workspace-actions-slot': '', className: 'dshWorkspacePortal dshWorkspaceActions' }),
            h('span', { 'data-workspace-right-sidebar-slot': '' })))),
      h(DirectoryNav, { destinations, activeId, t, navigate, openRemote, navRef: railRef, themeStore }),
      h('div', { className: 'dshWorkspaceAccount', 'data-workspace-account-slot': accountPlacement }))
  }
}
