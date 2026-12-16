// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildDestinations, createWorkspaceChrome, workspaceScene } from '../packages/dsh-desktop-client-ui/workspace/workspace-chrome.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, container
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
  vi.stubGlobal('matchMedia', () => ({ matches: true, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  window.localStorage.removeItem('dsh-desktop:workspace:compact')
  document.documentElement.dataset.platform = 'darwin'
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})
afterEach(async () => {
  if (root) await act(async () => root.unmount())
  container.remove()
  delete document.documentElement.dataset.platform
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('lays out the remote module canvas and rounded seat before the native view', async () => {
  const css = await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css', 'utf8')
  const canvas = css.match(/\.dshRemoteContent\s*\{([^}]+)\}/)?.[1]
  const region = css.match(/\.dshRemoteRegion\s*\{([^}]+)\}/)?.[1]
  const seat = css.match(/\.dshRemoteSeat\s*\{([^}]+)\}/)?.[1]
  expect(canvas).toContain('padding-block: 8px')
  expect(canvas).toContain('background: var(--dsh-workspace-sidebar-surface)')
  expect(region).toContain('border: 1px solid var(--dsh-workspace-line)')
  expect(region).toContain('border-radius: 16px')
  expect(region).toContain('background: var(--dsh-workspace-main-surface)')
  expect(seat).toContain('border-radius: 15px')
  expect(seat).toContain('overflow: hidden')
})

it('bounds fixed navigation, account and sidebar fill above the shared bottom slot', async () => {
  const css = await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(css).toMatch(/\[data-shell-bottom\]\s*\{\s*anchor-name:\s*--dsh-workspace-bottom;/)
  const navigation = css.match(/\.dshWorkspaceRail\s*\{([^}]+)\}/)?.[1]
  expect(navigation).toContain('inset-block-end: anchor(--dsh-workspace-bottom top, 0px)')
  const account = css.match(/\.dshWorkspaceAccount\[data-workspace-account-slot\]\s*\{([^}]+)\}/)?.[1]
  expect(account).toContain('inset-block-end: anchor(--dsh-workspace-bottom top, 0px)')
  expect(css).toContain('grid-area: 1 / navigation / 2 / content-start')
  expect(css).not.toContain('grid-area: 1 / navigation / -1 / content-start')
})

it('prefers the authorized enterprise plugin page and retains the local plugin fallback', () => {
  const workspaceEntries = [pluginEntry]
  expect(buildDestinations({ workspaceEntries }).filter(entry => entry.route === '/plugins'))
    .toEqual([expect.objectContaining({ kind: 'panel', id: pluginEntry.id })])
  expect(buildDestinations({
    workspaceEntries,
    entries: [{ id: 'plugins', path: '/plugins', label: 'Plugins', active: false, primary: true }]
  }).filter(entry => entry.route === '/plugins'))
    .toEqual([expect.objectContaining({ kind: 'remote', moduleId: 'plugins' })])
})

it.each(['darwin', 'win32', 'linux'])('keeps one rail, its account, and portal seats across routes on %s', async platform => {
  document.documentElement.dataset.platform = platform
  localStorage.setItem('dsh-desktop:workspace:compact', 'false')
  const onExpandWorkspaceNavigation = vi.fn()
  vi.stubGlobal('dshEnterpriseChat', { onExpandWorkspaceNavigation })
  const snapshot = { mode: 'work', nativeWork: true, workspaceEntries: [pluginEntry] }
  const navigation = { navigate: vi.fn(), snapshot: () => snapshot }
  const Chrome = createWorkspaceChrome(React)
  const render = path => act(async () => root.render(React.createElement(Chrome, { path, navigation, t: key => key })))
  await render('/')
  const toolbar = container.querySelector('.dshWorkspaceToolbar')
  const rail = container.querySelector('.dshWorkspaceRail')
  const account = container.querySelector('[data-workspace-account-slot=compact]')
  const safeModeSeat = rail.querySelector('#dsh-workspace-safe-mode-seat[data-compact=true]')
  const actions = toolbar.querySelector('[data-workspace-actions-slot]')
  const right = toolbar.querySelector('[data-workspace-right-sidebar-slot]')
  expect(account).not.toBeNull()
  expect(safeModeSeat).not.toBeNull()
  expect(rail.closest('[inert], [aria-hidden=true]')).toBeNull()
  expect(toolbar.querySelector('button')).toBeNull()
  expect(onExpandWorkspaceNavigation).not.toHaveBeenCalled()
  const pluginAction = actions.appendChild(document.createElement('button'))
  const inspector = right.appendChild(document.createElement('button'))
  const runAction = vi.fn(), openInspector = vi.fn()
  pluginAction.addEventListener('click', runAction)
  inspector.addEventListener('click', openInspector)
  const chat = rail.querySelector('[data-workspace-route="/chat"]')
  chat.click()
  expect(navigation.navigate).toHaveBeenLastCalledWith('/chat')
  await render('/chat')
  expect(Boolean(toolbar.querySelector('[data-workspace-session-toolbar]'))).toBe(platform === 'darwin')
  expect(toolbar.querySelector('[data-workspace-actions-slot]')).toBe(actions)
  expect(toolbar.querySelector('[data-workspace-right-sidebar-slot]')).toBe(right)
  pluginAction.click()
  inspector.click()
  expect(runAction).toHaveBeenCalledOnce()
  expect(openInspector).toHaveBeenCalledOnce()
  chat.focus()
  for (const code of ['Backslash', 'KeyB', 'KeyJ']) {
    const key = new KeyboardEvent('keydown', { code, metaKey: platform === 'darwin', ctrlKey: platform !== 'darwin', bubbles: true, cancelable: true })
    await act(async () => chat.dispatchEvent(key))
    expect(key.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(chat)
  }
  rail.querySelector('[data-workspace-route="/plugins"]').click()
  expect(navigation.navigate).toHaveBeenLastCalledWith('/plugins')
  await render('/plugins')
  expect(container.querySelector('[data-workspace-route="/plugins"]').getAttribute('aria-current')).toBe('page')
  expect([...container.querySelectorAll('aside')]).toEqual([rail])
  expect(container.querySelector('[data-workspace-account-slot]')).toBe(account)
  expect([...container.querySelectorAll('#dsh-workspace-safe-mode-seat')]).toEqual([safeModeSeat])
  expect(toolbar.querySelector('[data-workspace-session-toolbar]')).toBeNull()
  await act(async () => root.unmount())
  expect(document.body.hasAttribute('data-dsh-workspace-scene')).toBe(false)
  root = createRoot(container)
  await render('/')
  expect(container.querySelectorAll('aside')).toHaveLength(1)
})

it('shows the brand without a home action and keeps native and enterprise destinations accessible', async () => {
  const Chrome = createWorkspaceChrome(React)
  const navigate = vi.fn()
  const entries = ['knowledge', 'channel', 'apps', 'capabilities', 'square']
    .map(id => ({ id, label: id, path: `/${id}`, active: false, primary: true, unread: id === 'channel' }))
  const workspaceEntries = [
    pluginEntry,
    { id: 'bot-return', kind: 'local', route: '/multi-agent-chat', label: 'Bot' },
    { id: 'panel:super-kanban', kind: 'panel', route: '/project-board', panelId: 'super-kanban', label: '任务看板' },
    { id: 'panel:copylee-image-gen.paintings', kind: 'panel', route: '/ai-image-generation', panelId: 'copylee-image-gen.paintings', label: '图像生成' }
  ]
  const snapshot = { connected: true, navigation: { entries }, workspaceEntries }
  await act(async () => root.render(React.createElement(Chrome, {
    path: '/', navigation: { navigate, snapshot: () => snapshot }, theme, t: key => key
  })))
  const visible = container.querySelector('aside:not([inert])')
  expect([...visible.querySelectorAll('[data-workspace-route]')].map(button => button.dataset.workspaceRoute))
    .toEqual(['/chat', '/multi-agent-chat', '/project-board', '/ai-image-generation', '/knowledge', '/channel', '/plugins', '/apps', '/capabilities'])
  expect([...visible.querySelectorAll('[data-desktop-navigation-unread]')].map(dot => dot.closest('button').dataset.workspaceRoute)).toEqual(['/channel'])
  const brand = visible.querySelector('.dshWorkspaceNavBrand')
  expect(brand.closest('button, a, [role=button], [tabindex]')).toBeNull()
  expect(brand.getAttribute('src')).toBe('/desktop-workspace/luokui-ai-logo.png')
  expect(brand.alt).toBe('LUOKUI-AI')
  expect(visible.querySelector('[data-workspace-route="/"]')).toBeNull()
  brand.click()
  expect(navigate).not.toHaveBeenCalled()
  expect(container.querySelector('.dshWorkspaceToolbar [aria-label=home]')).toBeNull()
})

it('shows the short labels below shared icons and keeps the keyboard tooltip', async () => {
  const css = await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css', 'utf8')
  const Chrome = createWorkspaceChrome(React)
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
  for (const [path, label] of [['/chat', '对话'], ['/plugins', '插件'], ['/apps', '应用']]) {
    const button = rail.querySelector(`[data-workspace-route="${path}"]`)
    expect(button.getAttribute('aria-label')).toBe(label)
    expect(button.querySelector('[data-desktop-navigation-icon] svg')).not.toBeNull()
    expect(button.querySelector('[data-desktop-navigation-label]').textContent).toBe(label)
    expect(button.hasAttribute('title')).toBe(false)
    await act(async () => button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })))
    await act(async () => button.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse' })))
  }
  const button = rail.querySelector('[data-workspace-route="/apps"]')
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    button.focus()
  })
  expect(button.getAttribute('aria-describedby')).toBeTruthy()
  await act(async () => button.blur())
  await act(async () => {
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse' }))
    button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))
  })
  const tip = document.body.querySelector('[role=tooltip][data-workspace-rail-tooltip]')
  expect(tip.textContent).toBe(button.getAttribute('aria-label'))
  expect(button.getAttribute('aria-describedby')).toBe(tip.id)
})

it('keeps the divider aligned with the tightly inset brand and account and retains full labels', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const sessions = document.body.appendChild(document.createElement('aside'))
  sessions.className = 'pI_x6G_sidebarCol'
  sessions.innerHTML = '<div data-dsh-sidebar-root></div>'
  try {
    const css = await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css', 'utf8')
    // jsdom does not expose pseudo-element computed styles. Apply those same
    // selectors to a probe child so their actual declarations can cascade.
    // This fixture has no bottom panel; jsdom cannot resolve CSS anchors.
    // Native bottom-panel verification covers the live row and its resizing.
    const cssForProbes = css.replaceAll('::after', ' > [data-test-after]')
      .replaceAll('anchor(--dsh-workspace-bottom top, 0px)', '0px')
    sheet.textContent = cssForProbes
    const entries = [
      { id: 'apps', path: '/apps', label: '应用' },
      { id: 'knowledge', path: '/knowledge', label: '知识' }
    ]
    const snapshot = { connected: true, navigation: { entries } }
    const navigation = { navigate: vi.fn(), snapshot: () => snapshot }
    const Chrome = createWorkspaceChrome(React)
    await act(async () => root.render(React.createElement(Chrome, { path: '/chat', navigation, t: key => key })))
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
    const list = getComputedStyle(nav.querySelector('nav'))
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
    expect(top).toBe('8px')
    expect(bottom).toBe('8px')
    expect(top).toBe(list.paddingBlockStart)
    // The footer stack owns the bottom inset; the account seat anchors to the rail bottom.
    expect(bottom).toBe('8px')
    expect(account.insetBlockEnd).toBe('0px')
    expect(edge.overflow).toBe('hidden')
    for (const { path, label } of entries) {
      const button = nav.querySelector(`[data-workspace-route="${path}"]`)
      expect(button.getAttribute('aria-label')).toBe(label)
      expect(button.hasAttribute('title')).toBe(false)
    }
  } finally {
    sessions.remove()
    sheet.remove()
  }
})

it('draws the divider only beside a docked list and restores it on return', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const content = document.body.appendChild(document.createElement('main'))
  try {
    const css = await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css', 'utf8')
    sheet.textContent = css.replaceAll('::after', ' > [data-test-after]')
    const Chrome = createWorkspaceChrome(React)
    const navigate = path => act(async () => root.render(React.createElement(Chrome, {
      path, native: path === '/plugins' || plugins.some(plugin => plugin.path === path),
      navigation: { navigate: vi.fn() }, t: key => key
    })))
    await navigate('/')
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
      await navigate('/plugins')
      expect(divided()).toBe(false)
    }
  } finally {
    content.remove()
    sheet.remove()
  }
})

it('keeps the same 68px navigation column on chat, panels and template pages', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    frame.className = 'pI_x6G_frame'
    frame.dataset.dshAppFrame = ''
    frame.innerHTML = '<main></main><div data-shell-overlay></div>'
    const pluginArea = frame.querySelector('main')
    sheet.textContent = await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css', 'utf8')
    // Use the published plugin selectors, with CSS nesting expanded for jsdom.
    for (const plugin of plugins) {
      const owner = `body[data-dsh-workspace-scene=workspace][data-dsh-workspace-native=${plugin.surface}]:has(${plugin.selector})`
      const targets = plugin.surface === 'agents'
        ? '.dshWorkspaceRail, [data-workspace-account-slot]' : '.dshWorkspaceRail'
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
    const rail = container.querySelector('.dshWorkspaceRail')
    const account = container.querySelector('[data-workspace-account-slot]')
    const accountButton = account.appendChild(document.createElement('button'))
    accountButton.textContent = 'Account'
    const openAccount = vi.fn()
    accountButton.addEventListener('click', openAccount)
    for (const path of ['/chat', '/plugins', ...plugins.map(plugin => plugin.path), '/templates/finance', '/']) {
      const plugin = plugins.find(entry => entry.path === path)
      pluginArea.innerHTML = plugin?.html ?? ''
      if (plugin?.surface === 'agents') frame.dataset.luokuiTeam = 'sidebar-frame'
      else delete frame.dataset.luokuiTeam
      await render(path, Boolean(plugin) || path === '/plugins')
      expect(container.querySelector('.dshWorkspaceRail')).toBe(rail)
      expect(container.querySelector('[data-workspace-account-slot]')).toBe(account)
    expect(document.body.dataset.dshWorkspaceDensity).toBe(plugin?.legacyDensity)
    expect(track()).toBe('68px')
    expect(Boolean(container.querySelector('.dshModeDragHole'))).toBe(path === '/chat')
    expect(getComputedStyle(frame).gridTemplateColumns.match(/\[[\w-]+\]/gu))
      .toEqual(['[navigation]', '[content-start]', '[main]', '[extension]', '[end]'])
    expect(getComputedStyle(rail).visibility).toBe('visible')
    expect(getComputedStyle(rail).display).toBe('flex')
    expect(getComputedStyle(account).display).not.toBe('none')
    if (plugin) {
      expect(document.body.dataset.dshWorkspaceNative).toBe(plugin.surface)
      expect(document.body.matches(`:has(${plugin.selector})`)).toBe(true)
      accountButton.click()
      expect(openAccount).toHaveBeenCalledOnce()
      openAccount.mockClear()
    }
    const chatLink = rail.querySelector('[data-workspace-route="/chat"]')
    chatLink.focus()
    expect(document.activeElement).toBe(chatLink)
    chatLink.click()
    expect(navigation.navigate).toHaveBeenLastCalledWith('/chat')
  }
} finally {
  sheet.remove()
  frame.remove()
}
})

it.each(plugins.filter(plugin => plugin.surface !== 'agents'))('keeps the local list intact on the published $surface plugin', async plugin => {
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
  sheet.append(await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8'))
  pane.innerHTML = plugin.html
  const sidebar = pane.querySelector('aside') ?? pane
  const surface = pane.querySelector(plugin.surfaceSelector)
  const button = surface.appendChild(document.createElement('button'))
  button.textContent = 'Project action'
  const Chrome = createWorkspaceChrome(React)
  await act(async () => root.render(React.createElement(Chrome, {
    path: plugin.path, native: true, navigation: { navigate: vi.fn() }, theme, t: key => key
  })))
  expect(document.body.dataset.dshWorkspaceDensity).toBe(plugin.legacyDensity)
  observer.observe(document.body, {
    attributes: true, attributeFilter: ['data-dsh-workspace-scene', 'data-dsh-workspace-native', 'data-dsh-workspace-density']
  })
  button.focus()
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', {
    code: 'Backslash', metaKey: true, cancelable: true
  })))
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
    expect(mutations).toEqual([])
    if (plugin.surface === 'code') {
      button.addEventListener('click', () => { sidebar.hidden = !sidebar.hidden })
      await act(async () => button.click())
      expect(sidebar.hidden).toBe(true)
      expect(container.querySelector('.dshWorkspaceRail')).not.toBeNull()
    }
  } finally {
    observer.disconnect()
    pane.remove()
    sheet.remove()
  }
})

it('keeps the Team conversation and window canvas on the current theme when the plugin overrides the base color', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const team = document.body.appendChild(document.createElement('aside'))
  const frame = document.body.appendChild(document.createElement('main'))
  try {
    const sheets = await Promise.all(['workspace-chrome', 'workspace-plugin-surfaces'].map(name =>
      readFile(`packages/dsh-desktop-client-ui/workspace/static/${name}.css`, 'utf8')))
    style.textContent = `
      :root { --color-background-primary-default: #ffffff; --color-background-secondary-default: #f7f7f7; }
      body[data-ds-dark-theme] { --color-background-primary-default: #262626; --color-background-secondary-default: #171717; }
      body[data-dsh-workspace-native=agents] { --dsw-alias-bg-base: #f7f7f7; }
      .bt-leftcol, .bt-side { border-radius: 16px; }` + sheets.join('\n')
    team.className = 'bt-leftcol'
    team.dataset.left = 'open'
    team.innerHTML = '<div class="bt-side"></div>'
    frame.className = 'pI_x6G_frame'
    frame.dataset.dshAppFrame = ''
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
      for (const surface of [frame, team, team.firstElementChild, frame.querySelector('[data-dsh-team-chat]')]) {
        expect(getComputedStyle(surface).getPropertyValue('--dsw-alias-bg-base').trim()).toBe('#f7f7f7')
        expect(typeof background(surface)).toBe('string')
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
    style.textContent = await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css', 'utf8')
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

it('keeps the original duotone strokes and two Bot avatars in the navigation', async () => {
  const Chrome = createWorkspaceChrome(React)
  const snapshot = { workspaceEntries: [{ id: 'bot-return', kind: 'local', route: '/multi-agent-chat', label: 'Bot' }] }
  const navigation = { subscribe: () => () => {}, snapshot: () => snapshot, navigate: vi.fn() }
  await act(async () => root.render(React.createElement(Chrome, { path: '/chat', navigation, t: key => key })))
  const chat = container.querySelector('[data-desktop-navigation-icon=chat] svg')
  expect(chat.getAttribute('viewBox')).toBe('0 0 24 24')
  expect(chat.querySelector('path').getAttribute('stroke-width')).toBe('1.75')
  expect(chat.querySelector('path').getAttribute('fill-opacity')).toBe('0.22')
  const icon = container.querySelector('[data-desktop-navigation-icon=bots]')
  const label = icon.closest('button').querySelector('[data-desktop-navigation-label]')
  expect([...icon.querySelectorAll('canvas')].map(canvas => canvas.style.width)).toEqual(['26px', '16px'])
  expect(icon.firstElementChild.classList.contains('size-[26px]')).toBe(true)
  expect(label.textContent).toBe('Bot')
  expect(label.previousElementSibling).toBe(icon)
  expect(label.classList.contains('absolute')).toBe(false)
  const sheet = document.head.appendChild(document.createElement('style'))
  try {
    sheet.textContent = await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css', 'utf8')
    for (const canvas of icon.querySelectorAll('canvas')) {
      expect(getComputedStyle(canvas.parentElement).getPropertyValue('corner-shape')).toBe('round')
    }
    const primary = icon.querySelector('canvas').parentElement
    expect(primary.classList.contains('ring-accent-500/35')).toBe(false)
    await act(async () => root.render(React.createElement(Chrome, { path: '/multi-agent-chat', navigation, t: key => key })))
    expect(primary.classList.contains('ring-accent-500/35')).toBe(true)
    expect(getComputedStyle(icon).getPropertyValue('--color-accent-500').trim()).toBe('var(--dsw-alias-button-info-fill)')
    expect(getComputedStyle(chat).getPropertyValue('--color-accent-500')).toBe('')
  } finally {
    sheet.remove()
  }
})

it('removes redundant toolbar titles and keeps template parent navigation', async () => {
  const Chrome = createWorkspaceChrome(React, vi.fn())
  const navigate = vi.fn()
  const mount = path => act(async () => root.render(React.createElement(Chrome, { path,
    navigation: { navigate }, theme, t: key => key })))
  await mount('/templates/finance')
  expect(container.querySelector('.dshWorkspaceRail [data-workspace-route="/chat"]')).not.toBeNull()
  container.querySelector('.dshWorkspaceToolbar [aria-label="templates"]').click()
  expect(navigate).toHaveBeenCalledWith('/templates')
  expect(container.querySelector('.dshWorkspaceRail [aria-current]')).toBeNull()
  await mount('/admin/models')
  expect(container.querySelector('.dshWorkspaceRail [aria-current]')).toBeNull()
  expect(container.querySelector('.dshWorkspaceToolbar').textContent).not.toContain('admin')
  expect(workspaceScene('/chat')).toBe('chat')
})

it('keeps the session column at its own width and both conversation surfaces flush with the toolbar', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    const sheets = await Promise.all(['workspace-chrome', 'work-conversation'].map(name =>
      readFile(`packages/dsh-desktop-client-ui/workspace/static/${name}.css`, 'utf8')))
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
    sheet.textContent = await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css', 'utf8')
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

it('reserves the toolbar end for the native right sidebar button only while it is present', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  try {
    sheet.textContent = await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css', 'utf8')
    container.innerHTML = `
      <header class="dshWorkspaceToolbar">
        <div class="dshWorkspaceToolbarEnd">
          <div data-workspace-session-toolbar>
            <div data-conversation-header-corner><button data-sidebar-right-expand></button></div>
          </div>
          <div class="dshWorkspaceTools"></div>
        </div>
      </header>`
    const corner = container.querySelector('[data-conversation-header-corner]')
    const tools = container.querySelector('.dshWorkspaceTools')
    expect(getComputedStyle(corner).position).toBe('absolute')
    expect(getComputedStyle(tools).marginInlineEnd).toBe('36px')
    corner.firstElementChild.remove()
    expect(getComputedStyle(corner).position).not.toBe('absolute')
    expect(getComputedStyle(tools).marginInlineEnd).not.toBe('36px')
  } finally {
    sheet.remove()
  }
})

it('uses the native right-panel glyph for marked plugin toggles in the titlebar', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  try {
    sheet.textContent = await readFile('packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css', 'utf8')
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
  const directory = container.querySelector('.dshWorkspaceRail')
  expect(directory).not.toBeNull()
  const portal = container.querySelector('[data-workspace-right-sidebar-slot]')
  await render('/panel/extension.board', true)
  expect(document.body.hasAttribute('data-dsh-workspace-native')).toBe(false)
  expect(container.querySelector('.dshWorkspaceRail')).toBe(directory)
  await render('/multi-agent-chat', true)
  expect(document.body.dataset.dshWorkspaceNative).toBe('agents')
  expect(container.querySelector('.dshWorkspaceRail')).toBe(directory)
  expect(container.querySelectorAll('.dshWorkspaceToolbar')).toHaveLength(1)
  expect(container.querySelector('[data-workspace-right-sidebar-slot]')).toBe(portal)
  const botPanel = document.body.appendChild(document.createElement('aside'))
  botPanel.className = 'bt-leftcol'
  try {
    const botAction = botPanel.appendChild(document.createElement('button'))
    botAction.focus()
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backslash', metaKey: true, cancelable: true })))
    expect(document.activeElement).toBe(botAction)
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

it('hides built-in plugin destinations when their panel or bot is not loaded', () => {
  expect(buildDestinations({ entries: [] }).map(item => item.route)).toEqual(['/chat'])
  expect(buildDestinations({
    workspaceEntries: [{ id: 'bot-return', kind: 'local', route: '/multi-agent-chat', label: 'Bot' }]
  }).map(item => item.route)).toEqual(['/chat', '/multi-agent-chat'])
  expect(buildDestinations({
    workspaceEntries: [pluginEntry, { id: 'panel:super-kanban', kind: 'panel', route: '/project-board', panelId: 'super-kanban' }]
  }).map(item => item.route)).toEqual(['/chat', '/project-board', '/plugins'])
  expect(buildDestinations({
    workspaceEntries: [{ id: 'panel:copylee-image-gen.paintings', kind: 'panel', route: '/ai-image-generation', panelId: 'copylee-image-gen.paintings' }]
  }).map(item => item.route)).toEqual(['/chat', '/ai-image-generation'])
})

it('merges the authorized enterprise entries after the new workbench entries without groups', () => {
  const entries = ['square', 'apps', 'channel', 'knowledge', 'capabilities']
    .map(id => ({ id, label: `label:${id}`, path: `/${id}`, active: false, primary: true }))
  const schedules = { id: 'panel:schedules', kind: 'panel', route: '/panel/schedules', panelId: 'schedules' }
  const pluginEntries = [
    pluginEntry,
    { id: 'bot-return', kind: 'local', route: '/multi-agent-chat', label: 'Bot' },
    { id: 'panel:super-kanban', kind: 'panel', route: '/project-board', panelId: 'super-kanban' },
    { id: 'panel:copylee-image-gen.paintings', kind: 'panel', route: '/ai-image-generation', panelId: 'copylee-image-gen.paintings' }
  ]
  expect(buildDestinations({ entries, workspaceEntries: [...pluginEntries, schedules] }).map(item => item.label)).toEqual([
    '对话', 'Bot', '任务', '生图', '自动化', '知识', '订阅', '插件', '应用', '技能'
  ])
  expect(buildDestinations({ entries: entries.filter(entry => entry.id === 'square') }).at(-1)?.label).toBe('应用')
  expect(buildDestinations({ entries, workspaceEntries: pluginEntries }).map(item => item.route)).toEqual([
    '/chat', '/multi-agent-chat', '/project-board', '/ai-image-generation', '/knowledge', '/channel', '/plugins', '/apps', '/capabilities'
  ])
  expect(buildDestinations({ entries: [] }).map(item => item.route)).toEqual(['/chat'])
  expect(buildDestinations({
    entries: entries.filter(entry => entry.id === 'knowledge'), workspaceEntries: pluginEntries
  }).map(item => item.route)).toEqual([
    '/chat', '/multi-agent-chat', '/project-board', '/ai-image-generation', '/knowledge', '/plugins'
  ])
  expect(buildDestinations({ entries, workspaceEntries: [pluginEntry, schedules] }).map(item => item.route)).toEqual([
    '/chat', '/panel/schedules', '/knowledge', '/channel', '/plugins', '/apps', '/capabilities'
  ])
  expect(buildDestinations({ entries }).map(item => item.route))
    .not.toContain('/plugins')
})

it('prefers the skills shortcut and keeps the capabilities fallback', async () => {
  const entries = [
    { id: 'skills', label: '旧技能入口', path: '/skills', active: false, primary: true },
    { id: 'capabilities', label: '技能', path: '/capabilities', active: false, primary: true }
  ]
  const destinations = buildDestinations({ entries })
  expect(destinations.filter(item => item.kind === 'remote')).toEqual([
    expect.objectContaining({ moduleId: 'skills', route: '/skills', label: '技能' })
  ])

  const fallback = buildDestinations({ entries: entries.filter(entry => entry.id === 'capabilities') })
    .find(item => item.moduleId === 'capabilities')
  expect(fallback).toMatchObject({ route: '/capabilities', label: '技能' })

  const Chrome = createWorkspaceChrome(React, vi.fn())
  const snapshot = { connected: true, navigation: { entries } }
  await act(async () => root.render(React.createElement(Chrome, {
    path: '/', navigation: {
      navigate: vi.fn(), openRemoteModule: vi.fn(), hasPanel: () => true,
      subscribe: () => () => {}, snapshot: () => snapshot
    },
    theme, t: key => key === 'skills' ? '工具与技能' : key
  })))
  const route = container.querySelector('.dshWorkspaceRail [data-workspace-route="/skills"]')
  expect(route?.getAttribute('aria-label')).toBe('技能')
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
  expect([...container.querySelectorAll('.dshWorkspaceRail [data-workspace-kind="remote"]')]).toHaveLength(0)
})

it('dispatches remote entries without navigating the local workspace route', async () => {
  const snapshot = { connected: true, navigation: { entries: [
    { id: 'knowledge', label: '知识', path: '/knowledge', active: false, primary: true }
  ] } }
  const navigation = {
    navigate: vi.fn(), openRemoteModule: vi.fn(), hasPanel: () => true,
    subscribe: () => () => {},
    snapshot: () => snapshot
  }
  const Chrome = createWorkspaceChrome(React, vi.fn())
  await act(async () => root.render(React.createElement(Chrome, { path: '/', navigation, theme, t: key => key })))
  const labels = [...container.querySelectorAll('.dshWorkspaceRail .dshWorkspaceRoute')]
    .filter(button => button.dataset.workspaceRoute === '/knowledge')
  expect(labels).toHaveLength(1)
  expect(labels[0].getAttribute('aria-label')).toBe('知识')
  labels[0].click()
  expect(navigation.openRemoteModule).toHaveBeenCalledWith('knowledge')
  expect(navigation.navigate).not.toHaveBeenCalledWith('/knowledge')
})
