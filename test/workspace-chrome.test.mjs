// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { installedWorkspaceTooltip } from './helpers/workspace-tooltip-fixture.mjs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildDestinations, createWorkspaceChrome, sidebarShortcut, workspaceScene } from '../packages/dtt-desktop-ui/workspace/static/workspace-chrome.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, container
const disposers = []
const theme = { subscribe: () => () => {}, snapshot: () => 'light', set: vi.fn() }
const pluginEntry = { id: 'panel:plugins', kind: 'panel', route: '/plugins', panelId: 'plugins', icon: 'plugins', label: 'Plugins' }
const plugins = [
  { path: '/ai-image-generation', surface: 'image', selector: '.dig-project-nav', accountSelector: '.dig-page',
    surfaceSelector: '.dig-project-surface',
    html: '<div class="dig-page"><div class="dig-body"><aside class="dig-project-nav"><div class="dig-project-surface"></div></aside><main class="dig-studio"><div class="dig-center"></div></main></div></div>' },
  { path: '/ai-chat', surface: 'code', selector: '.cwl-embedded .cwl-projects',
    surfaceSelector: '.cwl-projects',
    html: '<div class="cwl-embedded"><div class="cwl-page"><div class="cwl-columns"><aside class="cwl-projects"></aside><main class="cwl-conversation"></main></div></div></div>' },
  { path: '/project-board', surface: 'board', legacyDensity: 'expanded', selector: '.sk-workspace-layout > [data-luokui-board-nav]',
    surfaceSelector: '[data-luokui-board-nav] > div',
    html: '<div class="sk-workspace-layout"><aside data-luokui-board-nav><div></div></aside><main class="sk-page"></main></div>' },
  { path: '/multi-agent-chat', surface: 'agents', legacyDensity: 'expanded', surfaceSelector: '.bt-side', selector: '> [data-luokui-team=sidebar-frame], > .bt-title-toggle' }
]
beforeEach(() => {
  vi.stubGlobal('localStorage', globalThis.jsdom.window.localStorage)
  window.localStorage.removeItem('dsh-desktop:workspace:compact')
  document.documentElement.dataset.platform = 'darwin'
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})
afterEach(async () => {
  if (root) await act(async () => root.unmount())
  container.remove()
  disposers.splice(0).reverse().forEach(dispose => dispose())
  delete document.documentElement.dataset.platform
  vi.unstubAllGlobals()
})

it('places the Windows workspace toggle before the caption menu and keeps the schedule heading sticky', async () => {
  const chromeCss = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(chromeCss).toContain('--dsh-frame-top-clearance: 0px;')
  expect(chromeCss).toContain('--dsh-toolbar-start: 15px;')
  expect(chromeCss).toMatch(/header\[data-window-drag\] > button:first-child\s*\{\s*margin-left:\s*0 !important;/u)
  expect(chromeCss).toContain('@media (max-width: 1127px)')
  expect(chromeCss).toContain('padding-top: calc((var(--dsh-workspace-bar, 50px) - 28px) / 2);')
  expect(chromeCss).toMatch(/body\[data-dsh-workspace-scene=chat\] \.dshWorkspaceToolbar\s*\{\s*--dsh-toolbar-start:\s*3px;/u)
  expect(chromeCss).toContain('--dsh-windows-menu-start: 50px;')
  expect(chromeCss).toMatch(/html\[data-windows-titlebar\] body\[data-dsh-workspace-scene\] \.hHd-Xa_toggle\s*\{\s*display:\s*none !important;/u)
  const surfacesCss = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(surfacesCss).toMatch(/\[data-testid="task-manager-page"\] \.t-XoWW_pageHeading\s*\{[^}]*position:\s*sticky;[^}]*inset-block-start:\s*0;/u)
})

it('hides the chat sidebar utility footer inside the workspace shell', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(css).toMatch(/body\[data-dsh-workspace-scene\] \[data-dsh-sidebar-root\] \[data-dsh-sidebar-settings\] \{\s*display:\s*none !important;/u)
})

it('centers the image and code submenu titles with the fullscreen breadcrumb', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(css).toMatch(/\[data-platform=darwin\]\[data-fullscreen=true\] body\[data-dsh-workspace-native=image\][\s\S]*?\.dig-project-nav \.dig-project-surface\s*\{[^}]*padding-block-start:\s*0;/u)
  expect(css).toMatch(/\[data-platform=darwin\]\[data-fullscreen=true\] body\[data-dsh-workspace-native=image\][\s\S]*?\.dig-project-nav \.dig-project-surface > header\s*\{[^}]*height:\s*var\(--dsh-workspace-bar\);[^}]*padding-block:\s*0;[^}]*align-items:\s*center;/u)
  expect(css).toMatch(/\[data-platform=darwin\]\[data-fullscreen=true\] body\[data-dsh-workspace-native=code\][\s\S]*?\.cwl-embedded \.cwl-projects > \.cwl-projects-top\s*\{[^}]*height:\s*var\(--dsh-workspace-bar\);[^}]*min-height:\s*var\(--dsh-workspace-bar\);[^}]*margin-block-start:\s*0;/u)
})

it('centers the collapsed board rail, pulls its title left, and equalizes project cards', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(css).toMatch(/\[data-luokui-board-nav\]\[data-sk-nav-rail="true"\] > div\s*\{[^}]*margin-inline-start:\s*4px;[^}]*margin-inline-end:\s*4px;/u)
  expect(css).toMatch(/\[data-luokui-board-nav\]\[data-sk-nav-rail="true"\] \+ \.sk-page\s*\{[^}]*padding-inline-start:\s*8px;/u)
  expect(css).toMatch(/\.sk-project-grid\s*\{[^}]*align-items:\s*stretch;[^}]*grid-auto-rows:\s*1fr;/u)
  expect(css).toMatch(/\.sk-project-card\s*\{[^}]*height:\s*100%;/u)
})

it('keeps a 10px gap above macOS fullscreen page headers and the mode switch', async () => {
  const chromeCss = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(chromeCss).toContain(`html[data-platform=darwin][data-fullscreen=true] body[data-dsh-desktop-ui=dsh][data-dsh-workspace-scene=workspace] .dshModes:has(> :is(.dshRemoteContent, #dsh-panel-work:not([hidden]))) {
  margin-block-start: calc(-1 * var(--dsh-workspace-bar) + 10px);
  height: calc(100% + var(--dsh-workspace-bar) - 10px);
}`)
  const conversationCss = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
  expect(conversationCss).toContain(`html[data-platform=darwin][data-fullscreen=true] body[data-dsh-workspace-scene=chat] .dshModes > .dshWorkspaceModePicker {
  top: calc(anchor(top) - var(--dsh-workspace-bar) + 10px);
}`)
})

it('keeps the schedule page on the shared workspace main surface', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(css).toContain(`body[data-dsh-workspace-scene] [data-testid="task-manager-page"] .t-XoWW_pageHeading {`)
  expect(css).toContain('background: var(--dsh-workspace-main-surface);')
  expect(css).toContain('body[data-dsh-workspace-scene] .dshWorkContent :is(.t-XoWW_page, .t-XoWW_detail, .t-XoWW_saveFooter) {\n  background: var(--dsh-workspace-main-surface);\n}')
  expect(css).toContain('body[data-dsh-workspace-native=image] .dig-page {\n  background: var(--dsh-workspace-main-surface);\n}')
  expect(css).toContain('body[data-dsh-workspace-native=image] .dig-studio > .dig-gallery-toggle-seat {\n  z-index: 21;\n}')
})

it('freezes the plugin page header parts while the plugin list scrolls', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(css).toContain(`body[data-dsh-desktop-ui=dsh][data-dsh-workspace-scene=workspace] .dshWorkContent [data-plugin-bar]::before {
  /* Keep the whole right workspace on the same main surface as its content
     instead of leaving a darker bg-base band behind the plugin header. */
  background: var(--dsh-workspace-main-surface);
}`)
  expect(css).toContain(`body[data-dsh-desktop-ui=dsh][data-dsh-workspace-scene=workspace] .dshWorkContent [data-plugin-bar][data-natural] > header[data-window-drag] {
  height: var(--plugin-header-rest-height) !important;
  clip-path: none !important;
}`)
  expect(css).toContain(`body[data-dsh-desktop-ui=dsh][data-dsh-workspace-scene=workspace] .dshWorkContent [data-plugin-bar] [data-plugin-header-part] {
  translate: none !important;
  width: var(--plugin-part-width) !important;
  clip-path: none !important;
}`)
  const Chrome = createWorkspaceChrome(React)
  const fixture = document.body.appendChild(document.createElement('div'))
  const snapshot = { mode: 'work' }
  try {
    fixture.innerHTML = '<div data-plugin-bar><div data-plugin-header-part="intro" inert></div></div>'
    await act(async () => root.render(React.createElement(Chrome, {
      path: '/plugins', navigation: { navigate: vi.fn(), snapshot: () => snapshot }, theme, t: key => key
    })))
    expect(fixture.querySelector('[data-plugin-header-part="intro"]').hasAttribute('inert')).toBe(false)
    const intro = fixture.querySelector('[data-plugin-header-part="intro"]')
    intro.setAttribute('inert', '')
    await act(async () => { await Promise.resolve() })
    expect(intro.hasAttribute('inert')).toBe(false)
  } finally {
    fixture.remove()
  }
})

it('bounds fixed navigation, account and sidebar fill above the shared bottom slot', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(css).toMatch(/\[data-shell-bottom\]\s*\{\s*anchor-name:\s*--dsh-workspace-bottom;/)
  const navigation = css.match(/\.dshWorkspaceRail,\.dshWorkspaceDirectory\s*\{([^}]+)\}/)?.[1]
  expect(navigation).toContain('inset-block-end: anchor(--dsh-workspace-bottom top, 0px)')
  const account = css.match(/\.dshWorkspaceAccount\[data-workspace-account-slot\]\s*\{([^}]+)\}/)?.[1]
  expect(account).toContain('inset-block-end: calc(anchor(--dsh-workspace-bottom top, 0px) + var(--dsh-workspace-account-bottom-inset))')
  expect(css).toContain('grid-area: 1 / navigation / 2 / content-start')
  expect(css).not.toContain('grid-area: 1 / navigation / -1 / content-start')
})

it('starts each workspace compact and retains manual changes while navigating in the same window', async () => {
  window.localStorage.setItem('dsh-desktop:workspace:compact', 'false')
  const snapshot = { mode: 'work', nativeWork: true, workspaceEntries: [pluginEntry] }
  const navigation = { navigate: vi.fn(), snapshot: () => snapshot }
  const Chrome = createWorkspaceChrome(React)
  const render = path => act(async () => root.render(React.createElement(Chrome, { path, navigation, theme, t: key => key })))
  await render('/')
  const toggle = container.querySelector('[data-workspace-sidebar-toggle]')
  const toolbar = container.querySelector('.dshWorkspaceToolbar')
  const rail = container.querySelector('.dshWorkspaceRail')
  const directory = container.querySelector('.dshWorkspaceDirectory')
  const account = container.querySelector('[data-workspace-account-slot=compact]')
  const safeModeSeat = container.querySelector('#dsh-workspace-safe-mode-seat')
  const actions = toolbar.querySelector('[data-workspace-actions-slot]')
  const right = toolbar.querySelector('[data-workspace-right-sidebar-slot]')
  expect(account).not.toBeNull()
  expect(safeModeSeat?.parentElement).toBe(rail)
  expect(safeModeSeat?.dataset.compact).toBe('true')
  expect(actions).not.toBeNull()
  expect(right).not.toBeNull()
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect([...toolbar.querySelectorAll('button')]).toEqual([toggle])
  const pluginAction = actions.appendChild(document.createElement('button'))
  const inspector = right.appendChild(document.createElement('button'))
  const runAction = vi.fn(), openInspector = vi.fn()
  pluginAction.addEventListener('click', runAction)
  inspector.addEventListener('click', openInspector)
  expect(rail.hasAttribute('inert')).toBe(false)
  expect(directory.hasAttribute('inert')).toBe(true)
  await act(async () => toggle.click())
  const chat = directory.querySelector('[data-workspace-route="/chat"]')
  chat.click()
  expect(navigation.navigate).toHaveBeenLastCalledWith('/chat')
  await render('/chat')
  expect(toolbar.querySelector('[data-workspace-session-toolbar]')).toBeNull()
  expect(toolbar.querySelector('[data-workspace-actions-slot]')).toBe(actions)
  expect(toolbar.querySelector('[data-workspace-right-sidebar-slot]')).toBe(right)
  toolbar.querySelector('[data-workspace-actions-slot] button').click()
  toolbar.querySelector('[data-workspace-right-sidebar-slot] button').click()
  expect(runAction).toHaveBeenCalledOnce()
  expect(openInspector).toHaveBeenCalledOnce()
  expect(container.querySelector('[data-workspace-account-slot=expanded]')).toBe(account)
  expect(directory.hasAttribute('inert')).toBe(false)
  expect(rail.hasAttribute('inert')).toBe(true)
  chat.focus()
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backslash', metaKey: true, cancelable: true })))
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(document.activeElement).toBe(toggle)
  expect(container.querySelector('[data-workspace-account-slot=compact]')).toBe(account)
  rail.querySelector('[data-workspace-route="/plugins"]').click()
  expect(navigation.navigate).toHaveBeenLastCalledWith('/plugins')
  await render('/plugins')
  expect(rail.hasAttribute('inert')).toBe(false)
  expect(toolbar.querySelector('[data-workspace-session-toolbar]')).toBeNull()
  await act(async () => toggle.click())
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  await act(async () => root.unmount())
  expect(document.body.hasAttribute('data-dsh-workspace-scene')).toBe(false)
  root = createRoot(container)
  await render('/')
  expect(container.querySelector('[data-workspace-sidebar-toggle]').getAttribute('aria-expanded')).toBe('false')
  expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
})

it('moves the Safe Mode seat to the active navigation without leaving a duplicate', async () => {
  const Chrome = createWorkspaceChrome(React)
  await act(async () => root.render(React.createElement(Chrome, { path: '/chat', navigation: {}, t: key => key })))
  const toggle = container.querySelector('[data-workspace-sidebar-toggle]')
  for (const compact of [false, true]) {
    await act(async () => toggle.click())
    const seats = container.querySelectorAll('#dsh-workspace-safe-mode-seat')
    expect(seats).toHaveLength(1)
    expect(seats[0].dataset.compact).toBe(String(compact))
    expect(seats[0].parentElement.matches('[inert], [aria-hidden=true]')).toBe(false)
  }
})

it('shows the brand without a home action and keeps native and enterprise destinations accessible', async () => {
  const Chrome = createWorkspaceChrome(React)
  const navigate = vi.fn()
  const entries = ['knowledge', 'channel', 'apps', 'capabilities', 'square']
    .map(id => ({ id, label: id, path: `/${id}`, active: false, primary: true }))
  const snapshot = { connected: true, navigation: { entries }, workspaceEntries: [pluginEntry] }
  await act(async () => root.render(React.createElement(Chrome, {
    path: '/', navigation: { navigate, snapshot: () => snapshot }, theme, t: key => key
  })))
  const toggle = container.querySelector('[data-workspace-sidebar-toggle]')
  for (const compact of [true, false]) {
    if (!compact) await act(async () => toggle.click())
    const visible = container.querySelector('aside:not([inert])')
    expect([...visible.querySelectorAll('[data-workspace-route]')].map(button => button.dataset.workspaceRoute))
      .toEqual(['/chat', '/plugins', '/knowledge', '/channel', '/apps', '/capabilities', '/square'])
    const brand = visible.querySelector('.dshWorkspaceNavBrand')
    expect(brand.closest('button, a, [role=button], [tabindex]')).toBeNull()
    expect(brand.querySelector('img').getAttribute('src')).toBe('/desktop-workspace/luokui-ai-logo.png')
    expect(brand.textContent).toBe(compact ? '' : 'TanTan-AI')
    expect(visible.querySelector('[data-workspace-route="/"]')).toBeNull()
    brand.click()
    expect(navigate).not.toHaveBeenCalled()
    expect(container.querySelector('.dshWorkspaceToolbar [aria-label=home]')).toBeNull()
  }
})

it('keeps compact routes as icon-only controls', async () => {
  vi.stubGlobal('matchMedia', query => ({ matches: query === '(any-hover: hover)' }))
  const Tooltip = await installedWorkspaceTooltip(disposers)
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  const Chrome = createWorkspaceChrome(React, { Tooltip })
  const plugin = { ...pluginEntry, label: '代码审查与团队协作工作台' }
  const snapshot = { connected: true, workspaceEntries: [plugin],
    navigation: { entries: [{ id: 'apps', label: '企业应用与项目管理中心' }] } }
  const navigation = { snapshot: () => snapshot, navigate: vi.fn() }
  await act(async () => root.render(React.createElement(Chrome, {
    path: '/chat', navigation, t: key => key === 'chat' ? 'AI 对话' : key
  })))
  const rail = container.querySelector('.dshWorkspaceRail')
  expect(css).not.toContain('.dshWorkspaceRail .dshWorkspaceRoute:hover::after')
  expect(css).not.toContain('anchor-name: --dsh-rail-item')
  expect(css).toContain('body[data-dsh-rail-hint-native] [role=tooltip][data-portal]:has([data-workspace-rail-hint]) {\n  opacity: 0 !important;\n  animation: none !important;\n}')
  expect(css).toContain('[role=tooltip][data-portal]:has([data-workspace-rail-hint])::after')
  expect(css).toContain('transform: translateY(-50%) rotate(45deg);')
  expect(css).toContain('background: var(--dsw-alias-bg-layer-3);')
  expect(css).toContain('border: 1px solid var(--dsw-alias-border-l3);')
  expect(css).toContain('border-left: 1px solid var(--dsw-alias-border-l3);')
  expect(css).toContain('border-bottom: 1px solid var(--dsw-alias-border-l3);')
  for (const [path, label] of [['/chat', 'AI 对话'], ['/plugins', plugin.label], ['/apps', '企业应用与项目管理中心']]) {
    const button = rail.querySelector(`[data-workspace-route="${path}"]`)
    expect(button.getAttribute('aria-label')).toBe(label)
    expect(button.hasAttribute('title')).toBe(false)
    await act(async () => button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })))
    await act(async () => button.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse' })))
  }
  const button = rail.querySelector('[data-workspace-route="/apps"]')
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    button.focus()
  })
  await act(async () => button.blur())
  await act(async () => button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })))
  expect(document.body.querySelector('[data-workspace-rail-hint]')).not.toBeNull()
  await act(async () => container.querySelector('[data-workspace-sidebar-toggle]').click())
  expect(container.querySelector('.dshWorkspaceDirectory [data-workspace-route="/plugins"]').title).toBe(plugin.label)
})

it('keeps the divider aligned with the tightly inset brand and account and retains full labels', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const sessions = document.body.appendChild(document.createElement('aside'))
  sessions.className = 'pI_x6G_sidebarCol'
  sessions.innerHTML = '<div data-dsh-sidebar-root></div>'
  try {
    const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    // jsdom does not expose pseudo-element computed styles. Apply those same
    // selectors to a probe child so their actual declarations can cascade.
    // This fixture has no bottom panel; jsdom cannot resolve CSS anchors.
    // Native bottom-panel verification covers the live row and its resizing.
    const cssForProbes = css.replaceAll('::after', ' > [data-test-after]')
      .replaceAll('anchor(--dsh-workspace-bottom top, 0px)', '0px')
    sheet.textContent = cssForProbes
    const entries = [
      { id: 'apps', path: '/apps', label: '企业应用与团队项目管理工作空间' },
      { id: 'knowledge', path: '/knowledge', label: 'Enterprise knowledge and project management' }
    ]
    const snapshot = { connected: true, navigation: { entries } }
    const navigation = { navigate: vi.fn(), snapshot: () => snapshot }
    const Chrome = createWorkspaceChrome(React)
    await act(async () => root.render(React.createElement(Chrome, { path: '/chat', navigation, t: key => key })))
    const toggle = container.querySelector('[data-workspace-sidebar-toggle]')
    for (const compact of [true, false]) {
      if (!compact) await act(async () => toggle.click())
      const nav = container.querySelector('aside:not([inert])')
      // jsdom drops padding expressed with var(). Resolve the pixel insets of
      // this density so its shorthand and the divider can be compared.
      sheet.textContent = cssForProbes
      const navStyle = getComputedStyle(nav)
      sheet.textContent = cssForProbes.replace(/var\((--[\w-]+-inset)\)/gu, (original, key) => {
        const value = navStyle.getPropertyValue(key).trim()
        return /^\d+(\.\d+)?px$/u.test(value) ? value : original
      })
      const edge = getComputedStyle(nav)
      expect(edge.borderRightStyle).toBe('none')
      expect(edge.borderInlineEnd).not.toMatch(/\bsolid\b/u)
      const probe = nav.appendChild(document.createElement('i'))
      probe.dataset.testAfter = ''
      const line = getComputedStyle(probe)
      expect(line.content).toMatch(/^['"]{2}$/u)
      expect(line.position).toBe('absolute')
      expect(line.pointerEvents).toBe('none')
      const resolve = (style, value) => value.replace(/var\((--[\w-]+)\)/gu, (_, name) => style.getPropertyValue(name).trim())
      expect([line.inlineSize, line.width]).toContain('1px')
      expect(resolve(line, line.transform)).toBe('scaleX(0.5)')
      expect(line.transformOrigin).toBe('right center')
      expect(resolve(line, line.opacity)).toBe('0.6')
      // jsdom has no screen-resolution media evaluation. Activate the actual
      // 1× branch to verify the visible stroke on standard-density displays.
      const singleDensity = [...sheet.sheet.cssRules].find(rule => rule.conditionText === '(max-resolution: 1dppx)')
      const applied = sheet.appendChild(document.createTextNode([...singleDensity.cssRules].map(rule => rule.cssText).join('\n')))
      const singlePixelLine = getComputedStyle(probe)
      expect(resolve(singlePixelLine, singlePixelLine.transform)).toBe('scaleX(1)')
      expect(resolve(singlePixelLine, singlePixelLine.opacity)).toBe('0.3')
      applied.remove()
      expect([line.insetInlineEnd, line.right]).toContain('0px')
      const [top, bottom = top] = line.insetBlock.split(/\s+/u)
      const account = getComputedStyle(container.querySelector('[data-workspace-account-slot]'))
      expect(top).toBe('4px')
      expect(bottom).toBe('8px')
      expect(top).toBe(edge.paddingTop)
      // jsdom retains a redundant calc() after resolving the zero-height slot.
      expect(bottom).toBe(account.insetBlockEnd.replace(/^calc\(([\d.]+px)\)$/u, '$1'))
      if (compact) {
        const list = getComputedStyle(nav.querySelector('nav'))
        expect(edge.overflow).toBe('hidden')
        expect([list.overflowY, list.overflow.split(/\s+/u).at(-1)]).toContain('auto')
      } else {
        const brand = getComputedStyle(nav.querySelector('.dshWorkspaceNavBrand'))
        expect(brand.minHeight).toBe('36px')
        expect(brand.paddingBlock).toBe('8px')
      }
      for (const { path, label } of entries) {
        const button = nav.querySelector(`[data-workspace-route="${path}"]`)
        expect(button.getAttribute('aria-label')).toBe(label)
        expect(button.title).toBe(label)
        if (compact) continue
        expect(getComputedStyle(button).minHeight).toBe('40px')
        const text = button.querySelector('span')
        expect(text.textContent).toBe(label)
        const style = getComputedStyle(text)
        expect(style.whiteSpace).toBe('nowrap')
        expect(style.textOverflow).toBe('ellipsis')
        expect(style.overflow).toBe('hidden')
      }
    }
  } finally {
    sessions.remove()
    sheet.remove()
  }
})

it.each(['compact', 'expanded'])('draws the %s divider only beside a docked list and restores it on return', async density => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const content = document.body.appendChild(document.createElement('main'))
  try {
    const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    sheet.textContent = css.replaceAll('::after', ' > [data-test-after]')
    const Chrome = createWorkspaceChrome(React)
    const navigate = path => act(async () => root.render(React.createElement(Chrome, {
      path, native: path === '/plugins' || plugins.some(plugin => plugin.path === path),
      navigation: { navigate: vi.fn() }, t: key => key
    })))
    await navigate('/')
    const toggle = container.querySelector('[data-workspace-sidebar-toggle]')
    if (density === 'expanded') await act(async () => toggle.click())
    for (const nav of container.querySelectorAll('aside')) {
      nav.appendChild(document.createElement('i')).dataset.testAfter = ''
    }
    const divided = () => {
      const probe = container.querySelector('aside:not([inert]) > [data-test-after]')
      return /^['"]{2}$/u.test(getComputedStyle(probe).content)
    }
    expect(divided()).toBe(false)
    await navigate('/chat')
    expect(divided()).toBe(false)
    content.innerHTML = '<aside class="pI_x6G_sidebarCol"><div data-dsh-sidebar-root></div></aside>'
    expect(divided()).toBe(true)
    const sessions = content.querySelector('[data-dsh-sidebar-root]')
    sessions.hidden = true
    expect(divided()).toBe(false)
    sessions.hidden = false
    for (const path of ['/plugins', '/', '/chat']) {
      await navigate(path)
      expect(divided()).toBe(path === '/chat')
    }
    for (const plugin of plugins) {
      content.innerHTML = plugin.html ?? '<div class="bt-side"></div>'
      if (plugin.surface === 'agents') {
        content.className = 'bt-leftcol'
        content.dataset.left = 'open'
      }
      await navigate(plugin.path)
      expect(divided()).toBe(true)
      const list = content.querySelector('aside') ?? content
      list.hidden = true
      expect(divided()).toBe(false)
      list.hidden = false
      expect(divided()).toBe(true)
      if (plugin.surface === 'code') {
        const projects = content.querySelector('.cwl-projects')
        projects.setAttribute('inert', '')
        expect(divided()).toBe(false)
        projects.removeAttribute('inert')
        projects.setAttribute('aria-modal', 'true')
        expect(divided()).toBe(false)
        projects.removeAttribute('aria-modal')
        expect(divided()).toBe(true)
      }
      if (plugin.surface === 'agents') {
        for (const state of ['drawer', 'rail', 'open']) {
          content.dataset.left = state
          expect(divided()).toBe(state !== 'drawer')
        }
        content.setAttribute('data-leaving', '')
        expect(divided()).toBe(false)
        content.removeAttribute('data-leaving')
      }
      await act(async () => toggle.click())
      expect(divided()).toBe(true)
      await act(async () => toggle.click())
      expect(divided()).toBe(true)
      await navigate('/plugins')
      expect(divided()).toBe(false)
    }
  } finally {
    content.remove()
    sheet.remove()
  }
})

it('keeps the same navigation column and selected width on chat, panels and template pages', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    frame.className = 'pI_x6G_frame'
    frame.innerHTML = '<main></main><div data-shell-overlay></div>'
    const pluginArea = frame.querySelector('main')
    sheet.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    // Use the published plugin selectors, with CSS nesting expanded for jsdom.
    for (const plugin of plugins) {
      const owner = `body[data-dsh-workspace-scene=workspace][data-dsh-workspace-native=${plugin.surface}]:has(${plugin.selector})`
      const targets = plugin.surface === 'agents'
        ? '.dshWorkspaceDirectory, .dshWorkspaceRail, [data-workspace-account-slot]' : '.dshWorkspaceDirectory, .dshWorkspaceRail'
      sheet.append(`${owner} { --dsh-workspace-track: 0px; }
        ${owner} :is(${targets}) { display: none; }
        body[data-dsh-workspace-native=${plugin.surface}]:has(${plugin.accountSelector ?? plugin.selector}) [data-workspace-account-slot] { display: none; }`)
    }
    const Chrome = createWorkspaceChrome(React)
    const navigation = { navigate: vi.fn() }
    const render = (path, native = false) => act(async () => root.render(React.createElement(Chrome, {
      path, native, navigation, theme, t: key => key
    })))
    const track = () => {
      const style = getComputedStyle(document.body)
      const width = style.getPropertyValue('--dsh-workspace-nav-width').trim()
      return width.replace(/var\((--[\w-]+)\)/u, (_, property) => style.getPropertyValue(property).trim())
    }
    await render('/')
    const directory = container.querySelector('.dshWorkspaceDirectory')
    const rail = container.querySelector('.dshWorkspaceRail')
    const account = container.querySelector('[data-workspace-account-slot]')
    const accountButton = account.appendChild(document.createElement('button'))
    accountButton.textContent = 'Account'
    const openAccount = vi.fn()
    accountButton.addEventListener('click', openAccount)
    const toggle = container.querySelector('[data-workspace-sidebar-toggle]')
    const compactTrack = track()
    expect(compactTrack.replace(/\s/gu, '')).toBe('calc(80px*var(--dsh-caption-scale,1))')
    await act(async () => toggle.click())
    const expandedTrack = track()
    // Widened from 150px so the destination labels and the caption sidebar
    // toggle (at --dsh-toolbar-start) keep clear of each other.
    expect(expandedTrack).toBe('200px')

    for (const compact of [false, true]) {
      if (compact) await act(async () => toggle.click())
      for (const path of ['/chat', '/plugins', ...plugins.map(plugin => plugin.path), '/templates/finance', '/']) {
        const plugin = plugins.find(entry => entry.path === path)
        pluginArea.innerHTML = plugin?.html ?? ''
        if (plugin?.surface === 'agents') frame.dataset.luokuiTeam = 'sidebar-frame'
        else delete frame.dataset.luokuiTeam
        await render(path, Boolean(plugin) || path === '/plugins')
        expect(container.querySelector('.dshWorkspaceDirectory')).toBe(directory)
        expect(container.querySelector('.dshWorkspaceRail')).toBe(rail)
        expect(container.querySelector('[data-workspace-account-slot]')).toBe(account)
        expect(directory.hasAttribute('inert')).toBe(compact)
        expect(rail.hasAttribute('inert')).toBe(!compact)
        expect(toggle.getAttribute('aria-expanded')).toBe(String(!compact))
        expect(document.body.dataset.dshWorkspaceDensity).toBe(plugin?.legacyDensity)
        expect(track()).toBe(compact ? compactTrack : expandedTrack)
        expect(Boolean(container.querySelector('.dshModeDragHole'))).toBe(path === '/chat')
        expect(getComputedStyle(frame).gridTemplateColumns.match(/\[[\w-]+\]/gu))
          .toEqual(['[navigation]', '[content-start]', '[main]', '[extension]', '[end]'])
        const activeNav = compact ? rail : directory
        const inactiveNav = compact ? directory : rail
        expect(activeNav.hasAttribute('aria-hidden')).toBe(false)
        expect(inactiveNav.getAttribute('aria-hidden')).toBe('true')
        expect(getComputedStyle(inactiveNav).visibility).toBe('hidden')
        expect(getComputedStyle(activeNav).visibility).toBe('visible')
        expect(getComputedStyle(activeNav).display).toBe('flex')
        expect(getComputedStyle(account).display).not.toBe('none')
        if (plugin) {
          expect(document.body.dataset.dshWorkspaceNative).toBe(plugin.surface)
          expect(document.body.matches(`:has(${plugin.selector})`)).toBe(true)
          accountButton.click()
          expect(openAccount).toHaveBeenCalledOnce()
          openAccount.mockClear()
        }
        const chatLink = activeNav.querySelector('[data-workspace-route="/chat"]')
        chatLink.focus()
        expect(document.activeElement).toBe(chatLink)
        chatLink.click()
        expect(navigation.navigate).toHaveBeenLastCalledWith('/chat')
      }
    }
  } finally {
    sheet.remove()
    frame.remove()
  }
})

it.each(plugins.filter(plugin => plugin.surface !== 'agents'))('changes only the global navigation width on the published $surface plugin', async plugin => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const pane = document.body.appendChild(document.createElement('div'))
  const mutations = []
  const observer = new MutationObserver(records => mutations.push(...records.map(record => record.attributeName)))
  try {
    sheet.textContent = `
      .dig-project-nav, .cwl-projects, .sk-workspace-layout > [data-luokui-board-nav] { width: 240px; }
      body[data-dsh-workspace-native=image][data-dsh-workspace-density=compact] .dig-project-nav {
        width: 0; visibility: hidden; pointer-events: none;
      }
      .sk-workspace-layout > [data-luokui-board-nav] { visibility: hidden; pointer-events: none; }
      body[data-dsh-workspace-native=board][data-dsh-workspace-density=expanded] .sk-workspace-layout > [data-luokui-board-nav] {
        visibility: visible; pointer-events: auto;
      }`
    sheet.append(await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8'))
    pane.innerHTML = plugin.html
    const sidebar = pane.querySelector('aside') ?? pane
    const surface = pane.querySelector(plugin.surfaceSelector)
    const button = surface.appendChild(document.createElement('button'))
    button.textContent = 'Project action'
    const Chrome = createWorkspaceChrome(React)
    await act(async () => root.render(React.createElement(Chrome, {
      path: plugin.path, native: true, navigation: { navigate: vi.fn() }, theme, t: key => key
    })))
    const outer = container.querySelector('[data-workspace-sidebar-toggle]')
    expect(document.body.dataset.dshWorkspaceDensity).toBe(plugin.legacyDensity)
    observer.observe(document.body, {
      attributes: true, attributeFilter: ['data-dsh-workspace-scene', 'data-dsh-workspace-native', 'data-dsh-workspace-density']
    })
    button.focus()
    for (const density of ['expanded', 'compact']) {
      await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', {
        code: 'Backslash', metaKey: true, cancelable: true
      })))
      expect(document.body.dataset.dshWorkspaceNavDensity).toBe(density)
      expect(outer.getAttribute('aria-expanded')).toBe(String(density === 'expanded'))
      expect(document.body.dataset.dshWorkspaceDensity).toBe(plugin.legacyDensity)
      expect(document.activeElement).toBe(button)
      const style = getComputedStyle(sidebar)
      expect(style.width).toBe('240px')
      expect(style.getPropertyValue('anchor-name')).toBe('--dsh-workspace-list')
      const surfaceStyle = getComputedStyle(surface)
      expect(parseFloat(surfaceStyle.borderTopLeftRadius || surfaceStyle.borderRadius)).toBe(0)
      expect(surfaceStyle.boxShadow).toBe('none')
      expect(style.visibility).toBe('visible')
      expect(style.pointerEvents).not.toBe('none')
    }
    expect(mutations).toEqual([])
    if (plugin.surface === 'code') {
      // The published workbench delegates its button to the global toolbar only
      // when hostDensity is set; otherwise it uses its own local panes action.
      button.addEventListener('click', () => {
        if (document.body.dataset.dshWorkspaceDensity) outer.click()
        else sidebar.hidden = !sidebar.hidden
      })
      await act(async () => button.click())
      expect(sidebar.hidden).toBe(true)
      expect(outer.getAttribute('aria-expanded')).toBe('false')
    }
  } finally {
    observer.disconnect()
    pane.remove()
    sheet.remove()
  }
})

it('uses the caption button and shortcut to toggle the desktop navigation on the Team route', async () => {
  const Chrome = createWorkspaceChrome(React)
  const navigation = { navigate: vi.fn() }
  const render = (path, native = false) => act(async () => root.render(React.createElement(Chrome, {
    path, native, navigation, t: key => key
  })))
  await render('/multi-agent-chat', true)
  const toggle = container.querySelector('[data-workspace-sidebar-toggle]')
  const directory = document.getElementById(toggle.getAttribute('aria-controls'))
  const rail = container.querySelector('.dshWorkspaceRail')
  expect(document.body.dataset.dshWorkspaceDensity).toBe('expanded')
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(toggle.getAttribute('aria-label')).toBe('expand')
  expect(directory.hasAttribute('inert')).toBe(true)
  expect(rail.hasAttribute('inert')).toBe(false)
  await act(async () => toggle.click())
  expect(document.body.dataset.dshWorkspaceNavDensity).toBe('expanded')
  expect(document.body.dataset.dshWorkspaceDensity).toBe('expanded')
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(directory.hasAttribute('inert')).toBe(false)
  expect(rail.hasAttribute('inert')).toBe(true)
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', {
    code: 'Backslash', metaKey: true, cancelable: true
  })))
  expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
  expect(document.body.dataset.dshWorkspaceDensity).toBe('expanded')
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(directory.hasAttribute('inert')).toBe(true)
})

it('keeps the Team conversation and window canvas on the current theme when the plugin overrides the base color', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const team = document.body.appendChild(document.createElement('aside'))
  const frame = document.body.appendChild(document.createElement('main'))
  try {
    const sheets = await Promise.all(['workspace-chrome', 'workspace-plugin-surfaces'].map(name =>
      readFile(`packages/dtt-desktop-ui/workspace/static/${name}.css`, 'utf8')))
    style.textContent = `
      :root { --dsw-alias-bg-layer-1: #ffffff; }
      body[data-ds-dark-theme] { --dsw-alias-bg-layer-1: #232324; }
      body[data-dsh-workspace-native=agents] { --dsw-alias-bg-base: #f7f7f7; }
      .bt-leftcol, .bt-side { border-radius: 16px; }` + sheets.join('\n')
    team.className = 'bt-leftcol'
    team.dataset.left = 'open'
    team.innerHTML = '<div class="bt-side"></div>'
    frame.className = 'pI_x6G_frame'
    frame.innerHTML = `
      <div class="dshModes"><section data-dsh-team-workspace>
        <main data-dsh-team-chat><header class="bt-head"></header></main>
      </section></div><div data-shell-overlay></div>`
    document.body.dataset.dshDesktopUi = 'dsh'
    const Chrome = createWorkspaceChrome(React)
    await act(async () => root.render(React.createElement(Chrome, {
      path: '/multi-agent-chat', native: true, navigation: { navigate: vi.fn() }, theme, t: key => key
    })))
    for (const docked of ['open', 'rail']) {
      team.dataset.left = docked
      for (const edge of [team, team.firstElementChild]) {
        expect(parseFloat(getComputedStyle(edge).borderTopLeftRadius)).toBe(0)
      }
    }
    // jsdom cascades custom properties but keeps var() in the background shorthand.
    // Every referenced theme token is defined in this fixture, including the plugin override.
    const background = element => {
      const style = getComputedStyle(element)
      let fill = style.background
      for (let depth = 0; fill.startsWith('var(') && depth < 5; depth++) {
        const property = fill.match(/^var\((--[\w-]+)/u)[1]
        fill = style.getPropertyValue(property).trim()
      }
      return fill
    }
    for (const dark of [false, true]) {
      document.body.toggleAttribute('data-ds-dark-theme', dark)
      for (const surface of [frame, frame.querySelector('.dshModes'), frame.querySelector('[data-dsh-team-chat]')]) {
        expect(getComputedStyle(surface).getPropertyValue('--dsw-alias-bg-base').trim()).toBe('#f7f7f7')
        expect(background(surface)).toBe(dark ? '#232324' : '#ffffff')
      }
    }
  } finally {
    style.remove()
    team.remove()
    frame.remove()
    delete document.body.dataset.dshDesktopUi
    document.body.removeAttribute('data-ds-dark-theme')
  }
})

it('gives the Windows workspace list fade the desktop sidebar surface', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const fixture = document.body.appendChild(document.createElement('div'))
  const root = document.documentElement
  try {
    style.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    document.body.dataset.dshWorkspaceScene = 'chat'
    fixture.innerHTML = `
      <div class="dshChatWorkspaceList"><span class="bhn1Oq_fade"></span></div>
      <span class="bhn1Oq_fade"></span>`
    const fill = element => getComputedStyle(element).getPropertyValue('--dsw-specific-sidebar-fill')
    const fade = fixture.querySelector('.dshChatWorkspaceList .bhn1Oq_fade')
    root.setAttribute('data-windows-titlebar', '')
    expect(fill(fade)).toBe('var(--dsh-workspace-sidebar-surface)')
    expect(fill(fixture.lastElementChild)).toBe('')
    root.removeAttribute('data-windows-titlebar')
    expect(fill(fade)).toBe('')
  } finally {
    root.removeAttribute('data-windows-titlebar')
    delete document.body.dataset.dshWorkspaceScene
    fixture.remove()
    style.remove()
  }
})

it('normalizes hosted outline icons only inside workspace routes', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const sprite = document.body.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
  try {
    style.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    expect(style.textContent).toMatch(/\.dshWorkspaceRail \.dshWorkspaceRoute > :not\(svg\) svg\s*\{\s*inline-size:\s*21px;\s*block-size:\s*21px;/u)
    expect(style.textContent).toMatch(/:is\(\.dshWorkspaceRail,\.dshWorkspaceDirectory\) \.dshWorkspaceRoute svg\[data-icon\]\s*\{\s*stroke-width:\s*1\.35;/u)
    sprite.innerHTML = `<symbol id="thin-icon" viewBox="0 0 16 16" fill="none" stroke-width="1">
      <path vector-effect="non-scaling-stroke" d="M0 0h10v10z" stroke="currentColor"></path>
    </symbol>`
    const Chrome = createWorkspaceChrome(React, vi.fn())
    const snapshot = {
      workspaceEntries: [{
        id: 'custom', kind: 'panel', route: '/plugins', panelId: 'plugins', label: 'Plugins',
        renderGlyph: () => React.createElement('svg', { 'data-icon': 'thin-icon' },
          React.createElement('use', { href: '#thin-icon' }))
      }]
    }
    const render = () => act(async () => root.render(React.createElement(Chrome, {
      path: '/', navigation: { navigate: vi.fn(), snapshot: () => snapshot }, theme, t: key => key
    })))
    await render()
    await render()
    const use = container.querySelector('.dshWorkspaceRail [data-workspace-route="/plugins"] use')
    expect(use.getAttribute('href')).toBe('#thin-icon-rail-normalized')
    expect(document.getElementById('thin-icon-rail-normalized-rail-normalized')).toBeNull()
    const normalized = document.getElementById('thin-icon-rail-normalized')
    expect(normalized?.getAttribute('stroke-width')).toBeNull()
    expect(normalized?.querySelector('[stroke-width]')).toBeNull()
    expect(normalized?.querySelector('[vector-effect]')).toBeNull()
    const original = document.getElementById('thin-icon')
    expect(original?.getAttribute('stroke-width')).toBe('1')
    expect(original?.querySelector('[vector-effect]')).not.toBeNull()
  } finally {
    sprite.remove()
    style.remove()
  }
})

it('removes redundant toolbar titles and keeps template parent navigation', async () => {
  const Chrome = createWorkspaceChrome(React, vi.fn())
  const navigate = vi.fn()
  const mount = path => act(async () => root.render(React.createElement(Chrome, { path,
    navigation: { navigate }, theme, t: key => key })))
  await mount('/templates/finance')
  expect(container.querySelector('.dshWorkspaceDirectory [data-workspace-route="/chat"]')).not.toBeNull()
  container.querySelector('.dshWorkspaceToolbar [aria-label="templates"]').click()
  expect(navigate).toHaveBeenCalledWith('/templates')
  expect(container.querySelector('.dshWorkspaceRail [aria-current]')).toBeNull()
  await mount('/admin/models')
  expect(container.querySelector('.dshWorkspaceDirectory [aria-current]')).toBeNull()
  expect(container.querySelector('.dshWorkspaceToolbar').textContent).not.toContain('admin')
  expect(workspaceScene('/chat')).toBe('chat')
})

it('accepts a remapped shortcut and rejects unrelated shortcuts and modifiers', () => {
  const event = { code: 'KeyB', ctrlKey: false, altKey: true, shiftKey: false, metaKey: true }
  const binding = { code: 'KeyB', modifiers: ['meta', 'alt'] }
  expect(sidebarShortcut(event, binding, true)).toBe(true)
  expect(sidebarShortcut({ ...event, shiftKey: true }, binding, true)).toBe(false)
  expect(sidebarShortcut({ ...event, isComposing: true }, binding, true)).toBe(false)
  expect(sidebarShortcut({ ...event, code: 'Backslash', altKey: false, ctrlKey: true, metaKey: false }, undefined, false)).toBe(true)
})

it('keeps the session column at its own width and both conversation surfaces flush with the toolbar', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    const sheets = await Promise.all(['workspace-chrome', 'work-conversation'].map(name =>
      readFile(`packages/dtt-desktop-ui/workspace/static/${name}.css`, 'utf8')))
    sheet.textContent = sheets.join('\n')
    frame.className = 'pI_x6G_frame'
    // Harness wraps slot components in a display:contents provider.
    frame.innerHTML = `
      <div class="pI_x6G_sidebarCol"><div data-slot="sidebar" style="display:contents">
        <div data-dsh-sidebar-root><button>New session</button></div>
      </div></div>
      <div class="dshModes">
        <section id="dsh-panel-chat"></section>
        <section id="dsh-panel-work"><div class="pI_x6G_centerCol"></div></section>
      </div><div data-shell-overlay></div>`
    const nativeColumn = frame.querySelector('[data-dsh-sidebar-root]')
    const Chrome = createWorkspaceChrome(React, vi.fn())
    const navigation = { navigate: vi.fn(), openDesktop: vi.fn() }
    await act(async () => root.render(React.createElement(Chrome, { path: '/', navigation, theme, t: key => key })))
    expect(getComputedStyle(nativeColumn).display).toBe('none')
    await act(async () => root.render(React.createElement(Chrome, { path: '/chat', navigation, theme, t: key => key })))
    const chatWidth = () => getComputedStyle(document.body).getPropertyValue('--dsh-workspace-context-width').trim()
    const sessionWidth = chatWidth()
    expect(parseFloat(sessionWidth)).toBeGreaterThan(0)
    const toolbar = getComputedStyle(container.querySelector('.dshWorkspaceToolbar'))
    expect(toolbar.borderBottomStyle).toBe('none')
    expect(['none', '']).toContain(toolbar.boxShadow)
    for (const compact of [true, false]) {
      if (!compact) await act(async () => container.querySelector('[data-workspace-sidebar-toggle]').click())
      expect(document.body.dataset.dshWorkspaceNavDensity).toBe(compact ? 'compact' : 'expanded')
      expect(getComputedStyle(nativeColumn).display).toBe('flex')
      expect(chatWidth()).toBe(sessionWidth)
      for (const surface of [nativeColumn, frame.querySelector('#dsh-panel-chat'), frame.querySelector('.pI_x6G_centerCol')]) {
        const style = getComputedStyle(surface)
        expect(parseFloat(style.marginTop)).toBe(0)
        expect(parseFloat(style.marginLeft)).toBe(0)
        expect(parseFloat(style.borderTopLeftRadius || style.borderRadius)).toBe(0)
        expect(style.borderTopStyle).toBe('none')
        expect(['none', '']).toContain(style.boxShadow)
      }
      expect(parseFloat(getComputedStyle(frame.querySelector('#dsh-panel-work')).paddingTop)).toBe(0)
      const contextColumn = frame.querySelector('.pI_x6G_sidebarCol')
      expect(getComputedStyle(contextColumn).display).not.toBe('none')
      expect(getComputedStyle(contextColumn).gridArea).toBe('1 / content-start / 2 / main')
    }
    await act(async () => root.render(null))
    expect(getComputedStyle(nativeColumn).display).not.toBe('none')
  } finally {
    sheet.remove()
    frame.remove()
  }
})

it('hides the header identity on desktop workspace pages while leaving the footer and template previews available', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  try {
    sheet.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    const Chrome = createWorkspaceChrome(React)
    const navigation = { navigate: vi.fn() }
    const render = path => act(async () => root.render(React.createElement(React.Fragment, null,
      React.createElement(Chrome, { path, navigation, theme, t: key => key }),
      React.createElement('div', { 'data-desktop-workspace-path': path },
        React.createElement('aside', { 'data-dsh-workspace-sidebar': '' },
          React.createElement('div', { 'data-dsh-workspace-sidebar-top': '' },
            React.createElement('div', { 'data-dsh-workspace-sidebar-identity': '', 'data-account': 'top' })),
          React.createElement('button', { 'data-account': 'footer' }, 'Account'))))))
    await render('/')
    expect(getComputedStyle(container.querySelector('[data-account=top]')).display).toBe('none')
    expect(getComputedStyle(container.querySelector('[data-account=footer]')).display).not.toBe('none')
    await render('/templates/finance')
    expect(getComputedStyle(container.querySelector('[data-account=top]')).display).not.toBe('none')
  } finally {
    sheet.remove()
  }
})

it('uses the native right-panel glyph for marked plugin toggles in the titlebar', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  try {
    sheet.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    const Chrome = createWorkspaceChrome(React)
    await act(async () => root.render(React.createElement(Chrome, {
      path: '/ai-image-generation', native: true, navigation: { navigate: vi.fn() }, t: key => key
    })))
    const slot = container.querySelector('[data-workspace-right-sidebar-slot]')
    slot.innerHTML = `
      <button class="cwl-inspector-toggle" data-workspace-right-sidebar-toggle="true">
        <span><svg><path transform="translate(24 0) scale(-1 1)" /></svg></span>
      </button>
      <button class="dig-toolbar-toggle" data-workspace-right-sidebar-toggle aria-haspopup="dialog">
        <span><svg class="remixicon"><path /></svg></span>
      </button>
      <button class="bt-editor-toggle" data-workspace-right-sidebar-toggle><svg><path /></svg></button>
      <button data-workspace-right-sidebar-toggle><svg><use href="/desktop-workspace/workspace-icons.svg#sidebar-right" /></svg></button>
      <button aria-label="Settings"><svg><path /></svg></button>`
    const masked = icon => getComputedStyle(icon).mask.includes('sidebar-right.svg')
    for (const name of ['cwl-inspector-toggle', 'dig-toolbar-toggle', 'bt-editor-toggle']) {
      const button = slot.querySelector('.' + name)
      const icon = button.querySelector('svg')
      for (const expanded of ['false', 'true']) {
        button.setAttribute('aria-expanded', expanded)
        expect(masked(icon)).toBe(true)
        const style = getComputedStyle(icon)
        expect([style.width, style.height]).toEqual(['15px', '15px'])
        expect(style.scale).toBe('none')
        expect(style.transform).toBe('none')
      }
    }
    const canonical = slot.querySelector('use')
    expect(masked(canonical.ownerSVGElement)).toBe(false)
    expect(getComputedStyle(canonical).display).not.toBe('none')
    expect(masked(slot.querySelector('[aria-label="Settings"] svg'))).toBe(false)
    expect(masked(container.querySelector('[data-workspace-sidebar-toggle] svg'))).toBe(false)
    // An inline panel control carrying the same marker still belongs to the plugin.
    const fallback = container.appendChild(slot.firstElementChild.cloneNode(true))
    expect(masked(fallback.querySelector('svg'))).toBe(false)
  } finally {
    sheet.remove()
  }
})

it('keeps the toolbar and leaves navigation available to native panels', async () => {
  const Chrome = createWorkspaceChrome(React, vi.fn())
  const navigate = vi.fn()
  const render = (path, native) => act(async () => root.render(React.createElement(Chrome, { path, native,
    navigation: { navigate }, theme, t: key => key })))
  await render('/', false)
  const directory = container.querySelector('.dshWorkspaceDirectory')
  expect(directory).not.toBeNull()
  const portal = container.querySelector('[data-workspace-right-sidebar-slot]')
  await render('/panel/extension.board', true)
  expect(document.body.hasAttribute('data-dsh-workspace-native')).toBe(false)
  expect(container.querySelector('.dshWorkspaceDirectory')).toBe(directory)
  await render('/multi-agent-chat', true)
  expect(document.body.dataset.dshWorkspaceNative).toBe('agents')
  expect(container.querySelector('.dshWorkspaceDirectory')).toBe(directory)
  expect(container.querySelectorAll('.dshWorkspaceToolbar')).toHaveLength(1)
  expect(container.querySelector('[data-workspace-right-sidebar-slot]')).toBe(portal)
  const botPanel = document.body.appendChild(document.createElement('aside'))
  botPanel.className = 'bt-leftcol'
  try {
    await act(async () => container.querySelector('[data-workspace-sidebar-toggle]').click())
    const botAction = botPanel.appendChild(document.createElement('button'))
    botAction.focus()
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backslash', metaKey: true, cancelable: true })))
    expect(document.activeElement).toBe(botAction)
    expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
    expect(container.querySelector('.dshWorkspaceRail').hasAttribute('inert')).toBe(false)
  } finally {
    botPanel.remove()
  }
  await render('/ai-image-generation', true)
  expect(document.body.dataset.dshWorkspaceNative).toBe('image')
  container.querySelector('.dshWorkspaceRail [data-workspace-route="/chat"]').click()
  expect(navigate).toHaveBeenCalledExactlyOnceWith('/chat')
  await render('/chat', false)
  expect(document.body.hasAttribute('data-dsh-workspace-native')).toBe(false)
  expect(container.querySelector('.dshWorkspaceRail').hasAttribute('inert')).toBe(false)
  expect(container.querySelector('[data-workspace-account-slot=compact]')).not.toBeNull()
})

it('merges the authorized enterprise entries after the new workbench entries without groups', () => {
  const entries = ['square', 'apps', 'channel', 'knowledge', 'capabilities']
    .map(id => ({ id, label: `label:${id}`, path: `/${id}`, active: false, primary: true }))
  expect(buildDestinations({ entries, workspaceEntries: [pluginEntry] }).map(item => item.route)).toEqual([
    '/chat', '/plugins', '/knowledge', '/channel', '/apps', '/capabilities', '/square'
  ])
  expect(buildDestinations({ entries: [] }).map(item => item.route)).toEqual([
    '/chat'
  ])
  expect(buildDestinations({
    entries: entries.filter(entry => entry.id === 'knowledge'), workspaceEntries: [pluginEntry]
  }).map(item => item.route)).toEqual([
    '/chat', '/plugins', '/knowledge'
  ])
  expect(buildDestinations({ entries }).map(item => item.route))
    .not.toContain('/plugins')
})

it('maps the capabilities entry to tools and skills without duplicating the legacy skills identity', async () => {
  const entries = [
    { id: 'skills', label: '旧技能入口', path: '/skills', active: false, primary: true },
    { id: 'capabilities', label: '工具与技能', path: '/capabilities', active: false, primary: true }
  ]
  const destinations = buildDestinations({ entries })
  expect(destinations.filter(item => item.kind === 'remote')).toEqual([
    expect.objectContaining({ moduleId: 'capabilities', route: '/capabilities', label: '工具与技能' })
  ])

  const fallback = buildDestinations({ entries }).find(item => item.moduleId === 'capabilities')
  expect(fallback?.labelKey).toBe('skills')

  const Chrome = createWorkspaceChrome(React, vi.fn())
  const snapshot = { connected: true, navigation: { entries } }
  await act(async () => root.render(React.createElement(Chrome, {
    path: '/', navigation: {
      navigate: vi.fn(), openRemoteModule: vi.fn(), hasPanel: () => true,
      subscribe: () => () => {}, snapshot: () => snapshot
    },
    theme, t: key => key === 'skills' ? '工具与技能' : key
  })))
  await act(async () => container.querySelector('[data-workspace-sidebar-toggle]').click())
  const route = container.querySelector('.dshWorkspaceDirectory [data-workspace-route="/capabilities"]')
  expect(route?.textContent).toContain('工具与技能')
})

it('hides enterprise entries when logged out even if a stale navigation report exists', async () => {
  const Chrome = createWorkspaceChrome(React, vi.fn())
  const entries = ['knowledge', 'channel', 'apps', 'capabilities', 'square']
    .map(id => ({ id, label: id, path: `/${id}`, active: false, primary: true }))
  const snapshot = { connected: false, navigation: { entries } }
  await act(async () => root.render(React.createElement(Chrome, {
    path: '/',
    navigation: { navigate: vi.fn(), subscribe: () => () => {}, snapshot: () => snapshot },
    theme, t: key => key
  })))
  expect([...container.querySelectorAll('.dshWorkspaceDirectory [data-workspace-kind="remote"]')]).toHaveLength(0)
})

it('dispatches remote entries without navigating the local workspace route', async () => {
  const snapshot = { connected: true, navigation: { entries: [
    { id: 'knowledge', label: '知识空间', path: '/knowledge', active: false, primary: true }
  ] } }
  const navigation = {
    navigate: vi.fn(), openRemoteModule: vi.fn(), hasPanel: () => true,
    subscribe: () => () => {},
    snapshot: () => snapshot
  }
  const Chrome = createWorkspaceChrome(React, vi.fn())
  await act(async () => root.render(React.createElement(Chrome, { path: '/', navigation, theme, t: key => key })))
  await act(async () => container.querySelector('[data-workspace-sidebar-toggle]').click())
  const labels = [...container.querySelectorAll('.dshWorkspaceDirectory .dshWorkspaceRoute')]
    .filter(button => button.dataset.workspaceRoute === '/knowledge')
  expect(labels).toHaveLength(1)
  expect(labels[0].textContent).toContain('知识空间')
  labels[0].click()
  expect(navigation.openRemoteModule).toHaveBeenCalledWith('knowledge')
  expect(navigation.navigate).not.toHaveBeenCalledWith('/knowledge')
})
