import { readFile } from 'node:fs/promises'
import path from 'node:path'
import vm from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const projectRoot = path.resolve(import.meta.dirname, '..')

interface Registration {
  config: {
    name: string
    id?: string
    order?: number
    priority?: number
    locale?: string
    inject?: (...args: unknown[]) => Record<string, unknown>
  }
  component: (props: Record<string, unknown>) => unknown
}

function loadDttClient(source: string, windowEvents: EventTarget, options?: {
  appended?: Array<{ id?: string; textContent?: string; dataset?: Record<string, string> }>
  removeStyle?: () => void
  menuOpen?: () => boolean
  setMenuOpen?: (next: boolean) => void
  fetch?: (input: unknown, init?: RequestInit) => Promise<Response>
}) {
  let definition: {
    id: string
    factory: (require: (id: string) => unknown) => {
      apply: (ctx: unknown) => void
      inject: string[]
      toolReferenceSource: {
        codec: {
          clipboardText: (ref: string) => string
          serialize: (ref: string, signal?: AbortSignal) => Promise<string>
        }
      }
    }
  } | undefined
  const appended = options?.appended ?? []
  const removeStyle = options?.removeStyle ?? vi.fn()
  const setMenuOpen = options?.setMenuOpen ?? vi.fn()
  const document = {
    getElementById: vi.fn(() => null),
    createElement: vi.fn(() => ({ id: '', dataset: {}, textContent: '', remove: removeStyle })),
    head: { appendChild: (node: { id?: string; textContent?: string; dataset?: Record<string, string> }) => appended.push(node) },
    body: { dataset: {} as Record<string, string> },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    visibilityState: 'visible'
  }
  vm.runInNewContext(source, {
    document,
    fetch: options?.fetch,
    setTimeout,
    clearTimeout,
    navigator: { language: 'en-US' },
    window: {
      addEventListener: windowEvents.addEventListener.bind(windowEvents),
      removeEventListener: windowEvents.removeEventListener.bind(windowEvents),
      __ModuleLoader__: {
        load: (value: typeof definition) => {
          definition = value
        }
      }
    }
  })

  expect(definition?.id).toBe('dtt-desktop-ui')
  const createElement = (
    type: unknown,
    props: Record<string, unknown> | null,
    ...children: unknown[]
  ): { type: unknown; props: Record<string, unknown> } => ({
    type,
    props: { ...props, children }
  })
  const MenuItemButton = vi.fn((props: Record<string, unknown>, ...children: unknown[]) => ({
    type: 'menu-item',
    props: { ...props, children }
  }))
  const Modal = vi.fn()
  const Button = vi.fn()
  const effectDisposers: Array<() => void> = []
  const plugin = definition!.factory((id) => {
    if (id === 'react') {
      return {
        createElement,
        Fragment: Symbol.for('react.fragment'),
        useEffect: (effect: () => void | (() => void)) => {
          const dispose = effect()
          if (dispose) effectDisposers.push(dispose)
        },
        useLayoutEffect: (effect: () => void | (() => void)) => {
          const dispose = effect()
          if (dispose) effectDisposers.push(dispose)
        },
        useMemo: (calculate: () => unknown) => calculate(),
        useRef: (initial: unknown) => ({ current: initial }),
        useState: (initial: unknown) => [
          typeof initial === 'function'
            ? (initial as () => unknown)()
            : typeof initial === 'boolean'
              ? (options?.menuOpen?.() ?? false)
              : initial,
          setMenuOpen
        ],
        useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot()
      }
    }
    if (id === '@deepseek-ai/dsh-client-ui-primitives' || id === '@deepseek-ai/dsh-client-ui-primitives/client') {
      return {
        Menu: 'menu',
        MenuItemButton,
        Modal,
        Button,
        Tooltip: 'tooltip',
        ReferenceIconRegular: 'svg',
        IconChatOutlineRegular: 'svg',
        IconSearchOutlineRegular: 'svg',
        IconSettingsOutlineRegular: 'svg',
        IconSparkOutlineRegular: 'svg',
        IconUsersOutlineRegular: 'svg',
        IconPanelLeftOutlineRegular: 'svg',
        IconNewChatOutlineRegular: 'svg',
        IconChevronLeftOutlineRegular: 'svg'
      }
    }
    throw new Error(`Unexpected client dependency: ${id}`)
  })

  return { plugin, document, effectDisposers, setMenuOpen }
}

describe('TanTan-AI (dtt-desktop-ui) client slot occupants', () => {
  it('shadows upstream brand and delete-session slots without duplicating shared menus', async () => {
    const source = await readFile(
      path.join(projectRoot, 'packages', 'dtt-desktop-ui', 'client.js'),
      'utf8'
    )
    const appended: Array<{ id?: string; textContent?: string; dataset?: Record<string, string> }> = []
    const removeStyle = vi.fn()
    let menuOpen = false
    const setMenuOpen = vi.fn()
    const windowEvents = new EventTarget()
    const { plugin, effectDisposers } = loadDttClient(source, windowEvents, {
      appended,
      removeStyle,
      menuOpen: () => menuOpen,
      setMenuOpen
    })

    const registrations: Registration[] = []
    const dictionaries = new Map<string, Record<string, Record<string, string>>>()
    let activeLocale = 'ja'
    const disposers: Array<() => void> = []
    const deleteSession = vi.fn(async () => {})
    const slots = {
      inject: (_name: string, callback: () => unknown): unknown => {
        const result = callback()
        if (result && typeof result === 'object' && Symbol.iterator in result) {
          for (const _entry of result as Iterable<unknown>) void _entry
        }
        return result
      },
      register: (
        config: Registration['config'],
        component: Registration['component']
      ): (() => void) => {
        registrations.push({ config, component })
        return () => undefined
      }
    }
    let colorScheme = 'light'
    plugin.apply({
      theme: { getTheme: () => ({ active: { colorScheme } }) },
      on: vi.fn(),
      slots,
      sessions: {
        list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => undefined },
        binding: () => undefined
      },
      get: (name: string) => (name === 'uiWorkspace' ? { deleteSession } : undefined),
      locale: {
        register: (ns: string, messages: Record<string, Record<string, string>>) => {
          dictionaries.set(ns, messages)
          return () => dictionaries.delete(ns)
        },
        bind: (ns: string) => (key: string, params: Record<string, unknown> = {}) => {
          const messages = dictionaries.get(ns)
          const value = messages?.[activeLocale]?.[key] ?? messages?.en?.[key]
          if (!value) throw new Error(`Missing ${ns}:${activeLocale}:${key}`)
          return value.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
        }
      },
      remote: { session: { openWorkspacePath: () => Promise.resolve({ ok: true, value: { opened: true } }) } },
      effect: (setup: () => (() => void) | undefined) => {
        const d = setup()
        if (d) disposers.push(d)
      }
    })

    expect(plugin.inject).toEqual(['slots', 'locale', 'remote', 'remote.session', 'sessions', 'uiWorkspace', 'layout', 'theme'])
    expect(registrations.map(({ config }) => config.name)).toEqual([
      'shell.overlay',
      'shell.overlay',
      'sidebar.primaryNavigation',
      'sidebar.session.action',
      'sidebar.quickSwitcher',
      'sidebar.workspaces.search',
      'conversation.chat.turnTail',
      'conversation.input.activity',
      'conversation.input.dock',
      'conversation.input.model',
      'sidebar.workspaces.title',
      'desktop.mode.content',
      'sidebar.workspaces.collection',
      'tool.call.toolview',
      'shell.overlay',
      'deliverables.file.actions',
      'sidebar.brand.mark',
      'sidebar.brand.name',
      'conversation.hero.brand.mark',
      'conversation.hero.brand.title',
      'sidebar.workspaces.session.menu.item',
      'sidebar.workspaces.session.menu.item'
    ])

    // Non-duplicate upstream-owned slots stay in dsh-desktop-client-ui; desktop-unread-session
    // is explicitly shadowed at priority -100 because Harness already renders session.read-state.
    const registeredIds = registrations.map(({ config }) => config.id).filter(Boolean)
    expect(registeredIds).not.toContain('desktop-open-session-folder')
    expect(registeredIds).toContain('desktop-unread-session')
    expect(registeredIds).not.toContain('desktop-utilities')
    expect(registeredIds).not.toContain('desktop-enterprise-entry')
    expect(registeredIds).not.toContain('desktop-repair-draft')
    expect(registeredIds).not.toContain('desktop-work-voice')
    expect(registeredIds).not.toContain('desktop-read-response')

    // Single slots & shadowed list slots override dsh-desktop-client-ui (priority 0) cleanly.
    const priorityOf = (slotName: string, id?: string) =>
      registrations.find(({ config }) => config.name === slotName && (id === undefined || config.id === id))?.config.priority
    expect(priorityOf('sidebar.brand.mark')).toBe(-100)
    expect(priorityOf('sidebar.brand.name')).toBe(-100)
    expect(priorityOf('conversation.hero.brand.mark')).toBe(-100)
    expect(priorityOf('conversation.hero.brand.title')).toBe(-100)
    expect(priorityOf('sidebar.workspaces.session.menu.item', 'desktop-delete-session')).toBe(-100)
    expect(priorityOf('sidebar.workspaces.session.menu.item', 'desktop-unread-session')).toBe(-100)
    expect(registrations.find(({ config }) => config.id === 'desktop-unread-session')!.component({})).toBeNull()
    expect(registrations.find(({ config }) => config.name === 'conversation.session.header.corner')).toBeUndefined()
    expect(priorityOf('sidebar.quickSwitcher')).toBe(10)
    expect(priorityOf('sidebar.workspaces.search', 'desktop-command-palette-search')).toBe(10)
    expect(priorityOf('conversation.input.model')).toBe(-10)
    expect(priorityOf('conversation.input.activity')).toBe(-10)

    expect(appended).toHaveLength(4)
    const uiStyle = appended.find(node => node.id === 'dsh-desktop-ui-style')
    expect(uiStyle?.dataset?.pluginCss).toBe('dtt-desktop-ui')
    expect(uiStyle?.textContent).toContain('body[data-dsh-desktop-ui="dsh"] .dshModes')
    expect(uiStyle?.textContent).toMatch(/\.wSkVaW_root\s*\{\s*background: var\(--dsk-content-surface\);/u)
    expect(uiStyle?.textContent).toMatch(/\[data-composer-card\]\s*\{\s*background: var\(--dsk-card-surface\);/u)
    expect(uiStyle?.textContent).toMatch(/body\[data-dsh-desktop-ui="dsh"\] \.dig-root\s*\{\s*--dig-accent: var\(--dsw-alias-button-primary-fill\);\s*--dig-accent-ink: var\(--dsw-alias-label-primary-foreground\);\s*--dig-focus: var\(--dsw-alias-state-business-primary\);/u)
    expect(uiStyle?.textContent).toMatch(/\.dig-root \.dig-btn-primary:hover:not\(:disabled\)\s*\{\s*background: var\(--dsw-alias-button-primary-hover\);/u)
    expect(uiStyle?.textContent).toContain('html, body {')
    expect(uiStyle?.textContent).toMatch(/html\[data-platform="darwin"\] body\[data-dsh-desktop-ui="dsh"\] \.pI_x6G_frame\s*\{\s*box-sizing: border-box;/u)
    expect(uiStyle?.textContent).toMatch(/html\[data-platform="darwin"\]:not\(\[data-fullscreen="true"\]\)[^{]*\.pI_x6G_frame:not\(:has\(\.dshModes > :is\(\.dshModesHeader, #dsh-panel-chat:not\(\[hidden\]\)\)\)\)::before\s*\{[^}]*inset: 0 0 auto 88px;[^}]*-webkit-app-region: drag;/u)
    expect(uiStyle?.textContent).toMatch(/html\[data-platform="darwin"\] [^{]*\.pI_x6G_frame:not\(\[data-sidebar-collapsed\]\) \.hHd-Xa_topStrip\s*\{[^}]*position: fixed;[^}]*top: 11px;\s*left: 88px;[^}]*-webkit-app-region: no-drag;/u)
    expect(uiStyle?.textContent).toMatch(/html\[data-platform="darwin"\] [^{]*\.pI_x6G_frame\[data-sidebar-collapsed\] \.hHd-Xa_topStrip\s*\{\s*display: none;/u)
    expect(uiStyle?.textContent).toMatch(/html\[data-platform="darwin"\]:not\(\[data-fullscreen="true"\]\)[^{]*\[data-sidebar-collapsed\][^{]*> \.hHd-Xa_newSession\s*\{\s*display: none;/u)
    const fullscreenScope = 'html[data-platform="darwin"][data-fullscreen="true"] body[data-dsh-desktop-ui="dsh"]'
    expect(uiStyle?.textContent).toContain(`${fullscreenScope} .pI_x6G_frame:not([data-sidebar-collapsed]) .hHd-Xa_topStrip {\n        position: absolute;\n        inset: 11px 12px auto auto;`)
    expect(uiStyle?.textContent).toContain(`${fullscreenScope} .pI_x6G_frame[data-sidebar-collapsed]:not([data-dsh-sidebar-preview]) .hHd-Xa_topStrip {\n        display: flex;\n        justify-content: center;`)
    const hostedStyle = appended.find(node => node.textContent?.includes('.dshHostedAppHeader'))
    expect(hostedStyle?.textContent).toContain('var(--dsh-hosted-content-inset, calc((100% - 1000px) / 2 + 24px))')

    const toolbarStyle = appended.find(node => node.textContent?.includes('.dshPrimaryNavigation'))
    expect(toolbarStyle?.textContent).toContain('.dshPrimaryNavigation{display:flex;flex-direction:column;flex:none;gap:4px;padding:0 0 12px}')
    expect(toolbarStyle?.textContent).toContain('font-size:1.125rem')
    expect(toolbarStyle?.textContent).toContain('.dshPrimaryNavigation[data-wide=false]{gap:12px}')
    expect(toolbarStyle?.textContent).toContain('.dshNavigationMenu .dshNavigationMenuList{width:100%;min-width:0;max-width:100%;box-sizing:border-box}')

    const moduleLayoutStyle = appended.find(node => node.id === 'dtt-desktop-module-layout-style')
    expect(moduleLayoutStyle?.textContent).toContain('[data-dsh-sidebar-brand-identity] { display:none !important; }')
    expect(moduleLayoutStyle?.textContent).toContain('[data-dsh-preset-search]')
    expect(moduleLayoutStyle?.textContent).toContain('--dsh-module-title: 1.25rem;')
    expect(moduleLayoutStyle?.textContent).toContain('--dsh-module-gutter: 28px;')
    expect(moduleLayoutStyle?.textContent).toContain('--dsh-module-title: 0.875rem;')
    expect(moduleLayoutStyle?.textContent).toContain('padding-inline: var(--dsh-module-gutter);')
    expect(moduleLayoutStyle?.textContent).toContain('padding-block-start: 9px;')
    expect(moduleLayoutStyle?.textContent).toContain('h1.sk-title-v3')
    expect(moduleLayoutStyle?.textContent).toContain('h1[class*="_pageTitle"]')
    expect(moduleLayoutStyle?.textContent).toContain('position: sticky;')
    expect(moduleLayoutStyle?.textContent).toContain('inset-block-start: 0;')
    expect(moduleLayoutStyle?.textContent).toContain('min-block-size: var(--dsh-workspace-bar);')
    expect(moduleLayoutStyle?.textContent).toContain('padding-block: 0 !important;')
    expect(moduleLayoutStyle?.textContent).toContain('line-height: 28px !important;')
    expect(moduleLayoutStyle?.textContent).toContain('line-height: 1.428571;')
    expect(moduleLayoutStyle?.textContent).not.toContain('max-width: 960px;')
    expect(moduleLayoutStyle?.textContent).not.toContain('[data-testid="task-manager-page"] .t-XoWW_pageContent')
    const panelSectionIndex = moduleLayoutStyle?.textContent?.indexOf('body[data-dsh-desktop-ui="dsh"] .dshWorkContent [data-plugin-panel]') ?? -1
    const workContentIndex = moduleLayoutStyle?.textContent?.indexOf('body[data-dsh-desktop-ui="dsh"] .dshWorkContent :is(') ?? -1
    expect(panelSectionIndex).toBeGreaterThan(-1)
    expect(workContentIndex).toBeGreaterThan(panelSectionIndex)

    const primaryNavigation = registrations.find(({ config }) => config.name === 'sidebar.primaryNavigation')!.component
    for (const wide of [true, false]) {
      const nav = primaryNavigation({
        wide, panels: [], navigation: { subscribe: vi.fn(), snapshot: () => ({ mode: 'work' }) }, t: (key: string) => key
      }) as { props: Record<string, unknown> }
      expect(nav.props.className).toBe('dshPrimaryNavigation')
      expect(nav.props['data-wide']).toBe(wide)
    }

    // A native WebContentsView steals window focus without an iframe target.
    menuOpen = true
    primaryNavigation({
      wide: true, panels: [], navigation: { subscribe: vi.fn(), snapshot: () => ({ mode: 'chat' }) }, t: (key: string) => key
    })
    setMenuOpen.mockClear()
    windowEvents.dispatchEvent(new Event('blur'))
    expect(setMenuOpen).toHaveBeenCalledWith(false)
    effectDisposers.forEach(dispose => dispose())
    setMenuOpen.mockClear()
    windowEvents.dispatchEvent(new Event('blur'))
    expect(setMenuOpen).not.toHaveBeenCalled()

    const sidebarName = registrations.find(({ config }) => config.name === 'sidebar.brand.name')!.component({})
    expect(sidebarName).toBeNull()

    const sidebarRegistration = registrations.find(({ config }) => config.name === 'sidebar.brand.mark')!
    const themeProps = sidebarRegistration.config.inject?.() ?? {}
    const sidebarMark = sidebarRegistration.component({ ...themeProps, size: 24 }) as { type: unknown; props: Record<string, unknown> }
    expect(sidebarMark.type).toBe('img')
    expect(sidebarMark.props.width).toBe(17)
    expect(sidebarMark.props.height).toBe(17)
    expect(sidebarMark.props.src).toBe('/dsh-desktop-logo-light.png')
    expect(sidebarMark.props.alt).toBe('')

    const heroMark = registrations.find(
      ({ config }) => config.name === 'conversation.hero.brand.mark'
    )!.component({ ...themeProps, size: 48, className: 'hero-mark', navigation: { subscribe: vi.fn(), snapshot: () => ({}) } }) as {
      type: unknown
      props: Record<string, unknown>
    }
    expect(heroMark.type).toBe('img')
    expect(heroMark.props.width).toBe(48)
    expect(heroMark.props.height).toBe(48)
    expect(heroMark.props.src).toBe('/dsh-desktop-logo-light.png')
    expect(heroMark.props.className).toBe('hero-mark')
    expect(heroMark.props.size).toBeUndefined()
    colorScheme = 'dark'
    expect((sidebarRegistration.component(themeProps) as { props: Record<string, unknown> }).props.src).toBe('/dsh-desktop-logo-dark.png')
    expect((registrations.find(({ config }) => config.name === 'conversation.hero.brand.mark')!.component({ ...themeProps, size: 48, navigation: { subscribe: vi.fn(), snapshot: () => ({}) } }) as { props: Record<string, unknown> }).props.src).toBe('/dsh-desktop-logo-dark.png')
    colorScheme = 'light'
    expect((sidebarRegistration.component(themeProps) as { props: Record<string, unknown> }).props.src).toBe('/dsh-desktop-logo-light.png')

    const branding = { welcomeMessage: 'Team workspace', assistantIcon: { enabled: true, image: 'https://enterprise.example/custom.svg' } }
    const navigation = { subscribe: vi.fn(), snapshot: () => ({ navigation: { branding } }) }
    const configuredMark = registrations.find(({ config }) => config.name === 'conversation.hero.brand.mark')!.component({ ...themeProps, size: 34, navigation }) as { type: unknown; props: Record<string, unknown> }
    expect(configuredMark.type).toBe('img')
    expect(configuredMark.props.src).toBe(branding.assistantIcon.image)
    const configuredTitle = registrations.find(({ config }) => config.name === 'conversation.hero.brand.title')!.component({ navigation, t: (key: string) => key }) as { props: Record<string, unknown> }
    expect(configuredTitle.props.children).toEqual(['Team workspace'])
    branding.assistantIcon.enabled = false
    expect(registrations.find(({ config }) => config.name === 'conversation.hero.brand.mark')!.component({ ...themeProps, size: 34, navigation })).toBeNull()

    // Session deletion modal store, locales, and workspace RPC invocation
    const deleteNs = dictionaries.get('dsh-desktop-delete-session')
    expect(Object.keys(deleteNs ?? {})).toEqual(expect.arrayContaining(['en', 'zh']))
    expect(deleteNs?.zh?.description).toContain('工作区文件会保留。此操作无法撤销。')
    expect(deleteNs?.en?.description).toContain('Workspace files are kept. This can’t be undone.')

    const deleteItem = registrations.find(({ config }) => config.id === 'desktop-delete-session')!
    const deleteDialog = registrations.find(({ config }) => config.id === 'desktop-delete-session-dialog')!
    const { deletion: deletionStore } = deleteDialog.config.inject!() as {
      deletion: { getSnapshot: () => { sessionId: string; displayTitle: string } | null; confirm: () => Promise<void> }
    }
    const renderedItem = deleteItem.component({
      ...deleteItem.config.inject!(),
      sessionId: 'session',
      displayTitle: '<My session>',
      useMenuOpenState: () => [true, vi.fn()]
    }) as { props: { onSelect: () => void } }
    renderedItem.props.onSelect()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(deletionStore.getSnapshot()?.displayTitle).toBe('<My session>')
    await deletionStore.confirm()
    expect(deleteSession).toHaveBeenCalledWith('session')

    for (const dispose of [...disposers].reverse()) dispose()
    expect(removeStyle).toHaveBeenCalledTimes(appended.length)
    expect(dictionaries.size).toBe(0)
  })

  it('shadows upstream desktop-unread-session cleanly in real SlotCore without priority-0 collisions', async () => {
    const slotSource = await readFile(
      path.join(projectRoot, 'node_modules/@deepseek-ai/dsh-client-ui-slots/lib/client.js'),
      'utf8'
    )
    let slotsApi: { SlotCore: new () => {
      register: (config: Record<string, unknown>, component: (props: Record<string, unknown>) => unknown) => () => void
      entriesOfSlot: (name: string) => Array<{ options: { id?: string; priority?: number }; component: (props: Record<string, unknown>) => unknown }>
    } } | undefined
    vm.runInNewContext(slotSource, {
      queueMicrotask,
      window: {
        __ModuleLoader__: {
          load: ({ factory }: { factory: (req: (id: string) => unknown) => typeof slotsApi }) => {
            slotsApi = factory((dep) => { throw new Error(`Unexpected SlotCore dependency: ${dep}`) })
          }
        }
      }
    })
    const core = new slotsApi!.SlotCore()
    core.register({
      name: 'root',
      children: { 'sidebar.workspaces.session.menu.item': { kind: 'list', scope: 'root' } }
    }, () => null)

    // Register upstream priority-0 desktop-unread-session first, then load dtt-desktop-ui's -100 override.
    const upstreamComponent = () => ({ type: 'legacy-unread' })
    core.register({
      name: 'sidebar.workspaces.session.menu.item',
      id: 'desktop-unread-session',
      order: 350
    }, upstreamComponent)

    const source = await readFile(path.join(projectRoot, 'packages', 'dtt-desktop-ui', 'client.js'), 'utf8')
    const windowEvents = new EventTarget()
    const { plugin } = loadDttClient(source, windowEvents)
    plugin.apply({
      theme: { getTheme: () => ({ active: { colorScheme: 'light' } }) },
      on: vi.fn(),
      slots: {
        inject: (_name: string, callback: () => unknown): unknown => {
          const result = callback()
          if (result && typeof result === 'object' && Symbol.iterator in result) {
            for (const _entry of result as Iterable<unknown>) void _entry
          }
          return result
        },
        register: (config: Record<string, unknown>, component: (props: Record<string, unknown>) => unknown) =>
          config.name === 'sidebar.workspaces.session.menu.item' ? core.register(config, component) : () => undefined
      },
      sessions: { list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => undefined }, binding: () => undefined },
      get: () => undefined,
      locale: { register: () => () => undefined, bind: () => (k: string) => k },
      remote: { session: { openWorkspacePath: () => Promise.resolve({ ok: true }) } },
      effect: (setup: () => (() => void) | undefined) => setup()
    })

    const activeUnread = core.entriesOfSlot('sidebar.workspaces.session.menu.item').filter(
      entry => entry.options.id === 'desktop-unread-session'
    )
    expect(activeUnread).toHaveLength(1)
    expect(activeUnread[0]?.options.priority).toBe(-100)
    expect(activeUnread[0]?.component({})).toBeNull()
  })

  it('binds automation to the Host and releases both change and reconnect listeners', async () => {
    const source = await readFile(path.join(projectRoot, 'packages', 'dtt-desktop-ui', 'client.js'), 'utf8')
    const { plugin } = loadDttClient(source, new EventTarget())
    const schedule = { catalog: vi.fn() }
    const stopChanged = vi.fn()
    const stopReset = vi.fn()
    const remote = { schedule, $on: vi.fn(() => stopChanged) }
    const on = vi.fn(() => stopReset)
    const effect = (setup: () => unknown) => setup()
    const dictionaries = new Map<string, Record<string, Record<string, string>>>()
    let active = 'zh'
    let registration: Registration['config'] | undefined
    plugin.apply({
      theme: { getTheme: () => ({ active: { colorScheme: 'light' } }) },
      on: vi.fn(), effect, remote,
      slots: { inject: () => undefined },
      sessions: { list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => undefined } },
      get: () => undefined,
      locale: {
        register: (ns: string, copy: Record<string, Record<string, string>>) => {
          dictionaries.set(ns, copy)
          return () => dictionaries.delete(ns)
        },
        bind: (ns: string) => (key: string) => dictionaries.get(ns)?.[active]?.[key],
        getSnapshot: () => ({ active })
      },
      inject: (deps: string[], install: (scope: unknown) => void) => {
        if (deps[0] !== 'remote.schedule') return
        install({
          effect, on,
          slots: {
            inject: (_slot: string, setup: () => void) => setup(),
            register: (config: Registration['config']) => { registration = config }
          }
        })
      }
    })
    expect(registration).toMatchObject({ name: 'main', key: 'schedules', priority: -100 })
    const props = registration?.inject?.()
    expect(props?.schedule).toBe(schedule)
    if (typeof props?.t !== 'function' || typeof props.subscribeChanged !== 'function') {
      throw new Error('Missing schedule slot bindings')
    }
    expect(props.t('schedule_conflict')).toContain('任务已被修改')
    active = 'en'
    expect(props.t('deliveries')).toBe('Total deliveries')
    const listener = vi.fn()
    const release = props.subscribeChanged(listener)
    expect(remote.$on).toHaveBeenCalledWith('schedule/changed', listener)
    expect(on).toHaveBeenCalledWith('connection/reset', listener)
    release()
    expect(stopChanged).toHaveBeenCalledOnce()
    expect(stopReset).toHaveBeenCalledOnce()
  })

  it('accepts stable tool identities and renders them in history', async () => {
    const source = await readFile(path.join(projectRoot, 'packages', 'dtt-desktop-ui', 'client.js'), 'utf8')
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => Response.json({ ok: true }))
    const windowEvents = new EventTarget()
    const { plugin } = loadDttClient(source, windowEvents, { fetch })
    let installConversation: ((ctx: unknown) => void) | undefined
    plugin.apply({
      theme: { getTheme: () => ({ active: { colorScheme: 'light' } }) },
      on: vi.fn(),
      slots: { inject: () => undefined, register: () => () => undefined },
      sessions: { list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => undefined }, binding: () => undefined },
      get: () => undefined,
      locale: { register: () => () => undefined, bind: () => (key: string) => key },
      remote: { session: { openWorkspacePath: () => Promise.resolve({ ok: true }) } },
      effect: (setup: () => (() => void) | undefined) => { setup() },
      inject: (deps: string[], callback: (ctx: unknown) => void) => {
        if (deps.length === 1 && deps[0] === 'uiConversation') installConversation = callback
      }
    })
    expect(installConversation).toBeTypeOf('function')

    const ref = (name: string, label: string) => JSON.stringify({ name, label, connectionKey: 'account-a' })
    for (const [input, canonical] of [
      ['mcp__work__calculator', 'mcp__work__calculator'],
      ['mcp__work__web_read', 'mcp__work__web_read'],
      ['mcp__work__weather.lookup-v2', 'mcp__work__weather.lookup-v2'],
      ['mcp__bisheng__bisheng_tool_7', 'mcp__work__tool_7']
    ] as const) {
      expect(await plugin.toolReferenceSource.codec.serialize(ref(input, '当前时间'))).toBe(
        ` [Selected tool: ${canonical}; label: "当前时间"] `
      )
      expect(JSON.parse(String(fetch.mock.calls.at(-1)?.[1]?.body))).toEqual({
        operation: 'validate',
        names: [canonical],
        connectionKey: 'account-a'
      })
    }

    interface MessageRule {
      id: string
      match: (text: string, from: number) => { data?: { name?: string; label?: string } } | undefined
    }
    const rules: MessageRule[] = []
    installConversation!({
      effect: (setup: () => (() => void) | undefined) => { setup() },
      locale: { register: () => () => undefined, bind: () => (key: string) => key },
      uiConversation: { userText: { register: (rule: MessageRule) => { rules.push(rule); return () => undefined } } },
      slots: { inject: () => undefined, register: () => () => undefined }
    })
    const rule = rules.find(item => item.id === 'desktop-tool')!
    expect(rule.match('[Selected tool: mcp__work__calculator; label: "计算器"] 1+1', 0)?.data).toEqual({
      name: 'mcp__work__calculator',
      label: '计算器'
    })
    expect(rule.match('[Selected tool: mcp__work__web_read; label: "网页读取"]', 0)?.data).toEqual({
      name: 'mcp__work__web_read',
      label: '网页读取'
    })
    expect(rule.match('[Selected tool: mcp__bisheng__bisheng_tool_38]', 0)?.data).toEqual({
      name: 'mcp__bisheng__bisheng_tool_38'
    })
    expect(rule.match('[Selected tool: bash; label: "Bash"]', 0)).toBeUndefined()
    expect(rule.match('[Selected tool: mcp__work__bad name; label: "bad"]', 0)).toBeUndefined()
  })
})
