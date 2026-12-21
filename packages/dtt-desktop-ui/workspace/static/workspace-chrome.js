// The titlebar is loaded independently of the heavier page catalogue. The two
// surfaces share Harness's React instance and navigation controller.
const localEntries = [
  { id: '/chat', kind: 'local', route: '/chat', icon: 'chat' }
]
// The original platform menu keeps its published order. Entries are emitted
// only after the enterprise document authorizes them for the current account.
const remoteEntries = [
  { moduleIds: ['knowledge'], icon: 'knowledge' },
  { moduleIds: ['channel'], icon: 'channel' },
  { moduleIds: ['apps'], icon: 'apps' },
  // 1.2.0 reports the tools-and-skills page as `capabilities`; keep the older
  // `skills` identity as an alias so both platform revisions use one menu item.
  { moduleIds: ['capabilities', 'skills'], icon: 'skills', labelKey: 'skills' },
  { moduleIds: ['square'], icon: 'square' }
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
 * One flat destination list for the whole shell. New workbench entries come
 * first, then the native plugin panel and the authorized enterprise modules.
 * The caller renders this list as-is: no group headings and no replacement of
 * either set by the other.
 */
export function buildDestinations({ entries = [], workspaceEntries = [] } = {}) {
  const destinations = localEntries.map(entry => ({ ...entry }))
  destinations.push(...workspaceEntries)
  for (const { moduleIds, icon, labelKey } of remoteEntries) {
    const entry = moduleIds.map(moduleId => entries.find(item => item?.id === moduleId)).find(Boolean)
    // An absent report is not authorization. Remote menus appear only after
    // the connected enterprise document publishes the current account's list.
    if (!entry) continue
    const moduleId = entry.id
    destinations.push({
      id: 'remote:' + moduleId, kind: 'remote', moduleId, icon, labelKey,
      route: '/' + moduleId, label: entry.label
    })
  }
  return destinations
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
      !compact && h('span', null, label))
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

  function DirectoryNav({ id, compact, destinations, activeId, t, navigate, openRemote, navRef, inactive }) {
    return h('aside', {
      id, ref: navigationRef(navRef, inactive), className: compact ? 'dshWorkspaceRail' : 'dshWorkspaceDirectory',
      'aria-hidden': inactive || undefined
    },
        h('nav', { 'aria-label': compact ? t('quickNavigation') : t('navigation') },
        h('div', { className: 'dshWorkspaceNavBrand' },
          // Artwork switches with the theme rather than tinting the mark: the
          // brand supplies a dedicated inverse symbol for dark surfaces.
          h('img', { className: 'dshWorkspaceNavMarkLight', src: mark, alt: compact ? 'TanTan-AI' : '' }),
          h('img', { className: 'dshWorkspaceNavMarkDark', src: markDark, alt: compact ? 'TanTan-AI' : '' }),
          !compact && h('strong', null, 'TanTan-AI')),
        destinations.map(destination => h(RouteButton, {
          key: destination.id, destination, active: destination.id === activeId, t, navigate, openRemote, compact, inactive,
        }))),
      !inactive && h('div', { id: 'dsh-workspace-safe-mode-seat', 'data-compact': String(Boolean(compact)) }))
  }

  return function WorkspaceChrome({ path, native = false, navigation, shortcuts, t }) {
    const [compact, setCompact] = React.useState(true)
    const directoryId = React.useId()
    const state = React.useSyncExternalStore(navigation.subscribe ?? EMPTY_SUBSCRIBE, navigation.snapshot ?? EMPTY_SNAPSHOT)
    const destinations = buildDestinations({
      entries: state.connected ? state.navigation?.entries : undefined,
      workspaceEntries: state.workspaceEntries
    })
    const activeId = (state.remotePageId && 'remote:' + state.remotePageId) ||
      (state.mode === 'work' && state.activePanelId &&
        destinations.find(destination => destination.panelId === state.activePanelId)?.id) ||
      destinations.find(destination => destination.kind !== 'remote' && activeRoute(path, destination.route))?.id
    const toggleRef = React.useRef(null)
    const navRef = React.useRef(null)
    const railRef = React.useRef(null)
    const scene = native ? 'workspace' : workspaceScene(path)
    const surface = native ? nativeSurfaces.get(path) : undefined
    const accountPlacement = compact ? 'compact' : 'expanded'
    const toggle = () => {
      if ((compact ? railRef.current : navRef.current)?.contains(document.activeElement)) {
        toggleRef.current?.focus({ preventScroll: true })
      }
      setCompact(value => !value)
    }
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
    React.useEffect(() => {
      if (scene !== 'workspace' || typeof MutationObserver !== 'function' || typeof document === 'undefined') return
      const clearInert = () => {
        for (const part of document.querySelectorAll?.('[data-plugin-bar] [data-plugin-header-part][inert]') ?? []) {
          part.removeAttribute('inert')
        }
      }
      clearInert()
      const observer = new MutationObserver(records => {
        if (records.some(record => record.type === 'attributes' && record.attributeName === 'inert' &&
          record.target?.matches?.('[data-plugin-bar] [data-plugin-header-part]'))) clearInert()
      })
      observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['inert'] })
      return () => observer.disconnect()
    }, [scene])
    React.useLayoutEffect(() => {
      document.body.dataset.dshWorkspaceNavDensity = compact ? 'compact' : 'expanded'
      return () => { delete document.body.dataset.dshWorkspaceNavDensity }
    }, [compact])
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
    React.useEffect(() => {
      const macos = document.documentElement.dataset.platform === 'darwin'
      const handle = event => {
        if (event.target?.closest?.('.xterm') || document.querySelector('[aria-modal="true"], dialog:modal, #root[inert]')) return
        const binding = shortcuts?.catalog.getSnapshot().find(row => row.id === 'sidebar.left.toggle')?.binding
        if (!sidebarShortcut(event, binding, macos)) return
        event.preventDefault()
        event.stopImmediatePropagation()
        if (!event.repeat) toggle()
      }
      window.addEventListener('keydown', handle, true)
      return () => window.removeEventListener('keydown', handle, true)
    }, [compact, shortcuts])
    React.useEffect(() => window.dshEnterpriseChat?.onExpandWorkspaceNavigation?.(() => {
      setCompact(false)
      requestAnimationFrame(() => toggleRef.current?.focus({ preventScroll: true }))
    }), [])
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
    const tool = (icon, label, activate, extra = {}) => h('button', {
      type: 'button', className: 'dshWorkspaceTool', 'aria-label': label, title: label, onClick: activate, ...extra
    }, h(Icon, { name: icon }))
    return h(React.Fragment, null,
      h('header', { ref: headerRef, className: 'dshWorkspaceToolbar', 'aria-label': t('toolbar') },
        scene === 'chat' && h('span', { className: 'dshModeDragHole', 'aria-hidden': 'true' }),
        h('div', { className: 'dshWorkspaceToolbarStart' },
          tool('sidebar', t(compact ? 'expand' : 'collapse'), toggle, {
            ref: toggleRef, 'aria-expanded': !compact, 'aria-controls': directoryId, 'data-workspace-sidebar-toggle': '',
            onMouseDown: event => {
              if (event.button === 0 && document.activeElement?.matches('textarea,input,[contenteditable="true"]')) event.preventDefault()
            }
          }),
          path.startsWith('/templates/') && tool('templates', t('templates'), () => navigate('/templates'))),
        h('div', { className: 'dshWorkspaceToolbarEnd' },
          h('div', { className: 'dshWorkspaceTools' },
            h('span', { 'data-workspace-actions-slot': '', className: 'dshWorkspacePortal dshWorkspaceActions' }),
            h('span', { 'data-workspace-right-sidebar-slot': '' })))),
      h(DirectoryNav, { compact: true, destinations, activeId, t, navigate, openRemote, navRef: railRef, inactive: !compact }),
      h(DirectoryNav, { id: directoryId, destinations, activeId, t, navigate, openRemote, navRef, inactive: compact }),
      h('div', { className: 'dshWorkspaceAccount', 'data-workspace-account-slot': accountPlacement }))
  }
}
