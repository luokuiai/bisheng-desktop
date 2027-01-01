import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import React, { act } from 'react'
import * as jsx from 'react/jsx-runtime'
import { createPortal } from 'react-dom'
import { Context } from '@deepseek-ai/cordis'
import { createRoot } from 'react-dom/client'
import { JSDOM } from 'jsdom'
import { afterEach, expect, it, vi } from 'vitest'
import { isInsecurePrivateHttpOrigin, normalizeEnterpriseServerUrl } from '../packages/dsh-desktop-enterprise/deep-link.js'

// Coverage AC: AC-03, AC-30, AC-31, AC-56.
const source = await readFile(new URL('../packages/dsh-desktop-enterprise/client.js', import.meta.url), 'utf8')
const localeSource = await readFile(new URL('../node_modules/@deepseek-ai/dsh-client-locale/lib/client.js', import.meta.url), 'utf8')
const slotsSource = await readFile(new URL('../node_modules/@deepseek-ai/dsh-client-ui-slots/lib/client.js', import.meta.url), 'utf8')
let SlotCore
vm.runInNewContext(slotsSource, { queueMicrotask, window: { __ModuleLoader__: { load({ factory }) { SlotCore = factory(() => { throw new Error('unexpected') }).SlotCore } } } })
const SERVICE = 'http://192.168.106.109:13001'
const LOGIN_LINK = 'tantanai://login?server=http%3A%2F%2F192.168.106.109%3A13001'
let cleanup

afterEach(async () => {
  await cleanup?.()
  cleanup = undefined
  vi.unstubAllGlobals()
})

function idleAccount() {
  return {
    connected: false,
    secureStorageAvailable: true,
    phase: 'idle',
    base: SERVICE,
    models: [],
    modelsAvailable: false
  }
}

function connectedAccount() {
  return {
    connected: true,
    secureStorageAvailable: true,
    phase: 'connected',
    base: SERVICE,
    models: [],
    modelsAvailable: false,
    user: { display_name: 'Alice' }
  }
}

async function mountEnterprise(initial, hooks = {}) {
  const dom = new JSDOM('<html lang="zh-CN"><div id="root"></div></html>', { url: 'http://localhost/' })
  vi.stubGlobal('window', dom.window)
  vi.stubGlobal('document', dom.window.document)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  if (hooks.lastBase) {
    vi.stubGlobal('localStorage', dom.window.localStorage)
    dom.window.localStorage.setItem('dshDesktopEnterprise.lastBase', hooks.lastBase)
  }
  dom.window.open = () => null
  if (hooks.onPoll) dom.window.setInterval = hooks.onPoll
  const capturedTimers = []
  if (hooks.captureTimers) {
    const nativeSetTimeout = dom.window.setTimeout.bind(dom.window)
    const nativeClearTimeout = dom.window.clearTimeout.bind(dom.window)
    dom.window.setTimeout = (fn, ms = 0, ...args) => {
      if (ms < 1_000) return nativeSetTimeout(fn, ms, ...args)
      const record = { fn, ms, cleared: false, id: 0 }
      record.id = nativeSetTimeout(() => undefined, 0)
      capturedTimers.push(record)
      return record.id
    }
    dom.window.clearTimeout = (id) => {
      const record = capturedTimers.find((item) => item.id === id)
      if (record) record.cleared = true
      nativeClearTimeout(id)
    }
  }
  let account = initial
  const requests = []
  const loginListeners = new Set()
  dom.window.dshDesktopEnterprise = {
    onLoginLink(listener) {
      loginListeners.add(listener)
      return () => loginListeners.delete(listener)
    },
    consumeLoginLink() {}
  }
  const snapshot = () => structuredClone(account)
  const fetch = async (path, options) => {
    const body = options?.body ? JSON.parse(options.body) : undefined
    requests.push({ path, body })
    if (path === '/api/enterprise.models.refresh' && hooks.refreshModels) {
      account = await hooks.refreshModels(account)
    }
    if (path === '/api/enterprise.login.start' || path === '/api/enterprise.deep-link.confirm') {
      account = connectedAccount()
      return {
        ok: true,
        json: async () => ({ authorizationUrl: 'http://127.0.0.1:9/authorize', base: SERVICE, expiresIn: 60 })
      }
    }
    if (path === '/api/enterprise.logout') {
      account = idleAccount()
      return { ok: true, json: async () => snapshot() }
    }
    if (path === '/api/enterprise.base.inspect' || path === '/api/enterprise.deep-link.inspect') {
      const value = body.base ?? new URL(body.url).searchParams.get('server')
      try {
        const base = normalizeEnterpriseServerUrl(value, { allowInsecurePrivateHttp: true })
        return { ok: true, json: async () => ({ base, insecurePrivateHttp: isInsecurePrivateHttpOrigin(base) }) }
      } catch (error) {
        return { ok: false, status: 400, json: async () => ({ ok: false, error: error.message, errorCode: 'BAD_REQUEST' }) }
      }
    }
    return { ok: true, json: async () => snapshot() }
  }
  const definitions = new Map()
  dom.window.__ModuleLoader__ = { load: value => definitions.set(value.id, value) }
  vm.runInNewContext([localeSource, source].join('\n'), {
    window: dom.window,
    document: dom.window.document,
    Date,
    AbortController,
    fetch,
    CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage
  })
  const loadDependency = name => {
    if (name === 'react') return React
    if (name === 'react-dom') return { createPortal }
    if (name === '@deepseek-ai/dsh-client-ui-primitives' || name === '@deepseek-ai/dsh-client-ui-primitives/client') return {
      Button: ({ variant, size, ...props }) => React.createElement('button', { ...props, 'data-primitive-variant': variant }),
      Tooltip: ({ children }) => children
    }
    throw new Error(name)
  }
  const { LocaleRuntime } = definitions.get('@deepseek-ai/dsh-client-locale').factory(name =>
    name === 'react' ? React : name === 'react/jsx-runtime' ? jsx : {})
  const localeContext = new Context()
  const locale = new LocaleRuntime(localeContext, undefined, { languages: [hooks.language === 'en' ? 'en-US' : 'zh-CN'], preference: null })
  const disposers = []
  const root = createRoot(dom.window.document.getElementById('root'))
  cleanup = async () => {
    await act(async () => {
      disposers.reverse().forEach(dispose => dispose())
      root.unmount()
    })
    await localeContext.fiber.dispose()
    dom.window.close()
  }
  const core = new SlotCore()
  await act(async () => {
    core.register({ name: 'root', children: {
      'settings.section': { kind: 'list', scope: 'root' },
      'settings.navigation': { kind: 'hoc', scope: 'root' },
      'sidebar.session.action': { kind: 'hoc', scope: 'root' }
    } }, () => null)
    if (hooks.sessionActions) {
      for (const [id, component] of hooks.sessionActions) core.register({ name: 'sidebar.session.action', id }, component)
    }
    const ctx = {
      locale,
      effect: callback => {
        const dispose = callback()
        if (dispose) disposers.push(dispose)
      },
      slots: {
        inject: (name, callback) => core.specDynamic(name) && callback(),
        register: (config, component) => core.register(config, component),
        entries: name => core.entries(name)
      }
    }
    definitions.get('dsh-desktop-enterprise').factory(loadDependency).apply(ctx)
    if (hooks.withUsage) {
      // The account owner supplies the user. Its Settings child renders the name
      // once the desktop usage bridge reports a ready summary.
      dom.window.dshEnterpriseChat = {
        state: async () => ({ connected: account.connected, epoch: 1, phase: 'ready' }),
        subscribe: () => () => {},
        usage: async () => ({
          summary: { status: 'ready', data: { totals: { total_tokens: 0, input_tokens: 0, output_tokens: 0, message_count: 0 }, points: [] } },
          storage: { status: 'ready', data: null }
        })
      }
    }
    const renderSlot = (name, props, options) => {
      const [entry] = core.entriesOfSlot(name)
      return entry ? React.createElement(entry.component, { ...entry.inject?.(), ...props }) : options?.fallback
    }
    const accountPage = core.entriesOfSlot('settings.section').find(entry => entry.options.id === 'enterprise-account')
    root.render(React.createElement(accountPage.component, { ...accountPage.inject(), renderSlot, controls: hooks.controls }))
  })
  const text = () => dom.window.document.getElementById('root').textContent
  const click = async (name) => {
    const button = [...dom.window.document.querySelectorAll('button')].find(item => item.textContent === name)
    expect(button, name).toBeTruthy()
    await act(async () => button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })))
  }
  const deliverLoginLink = async (url) => {
    await act(async () => {
      for (const listener of loginListeners) listener(url)
    })
  }
  const flushTimer = async (ms) => {
    const record = capturedTimers.find((item) => item.ms === ms && !item.cleared)
    expect(record, `timer ${ms}`).toBeTruthy()
    record.cleared = true
    await act(async () => record.fn())
  }
  return { text, click, requests, deliverLoginLink, flushTimer, document: dom.window.document, core }
}

it.each([
  ['zh', '在浏览器中登录', '服务地址格式不正确'],
  ['en', 'Sign in in browser', 'Enter a complete service URL']
])('localizes rejected platform URLs before starting login in %s', async (language, login, message) => {
  const base = 'https//example.invalid'
  const { text, click, requests } = await mountEnterprise({ ...idleAccount(), base }, { language })
  await click(login)
  expect(text()).toContain(message)
  expect(requests).toContainEqual({ path: '/api/enterprise.base.inspect', body: { base } })
  expect(requests.some(item => item.path === '/api/enterprise.login.start')).toBe(false)
})

it('preserves the desktop new-session action and other sidebar layers', async () => {
  const desktopAction = ({ children }) => React.createElement('div', null, children)
  const otherAction = ({ children }) => children
  const { core, document } = await mountEnterprise(idleAccount(), { sessionActions: [
    ['desktop-chat-session-action', desktopAction],
    ['test-action', otherAction]
  ] })
  const layers = core.entriesOfSlot('sidebar.session.action')
  expect(layers).toHaveLength(2)
  const layer = layers.find(entry => entry.options.id === 'desktop-chat-session-action')
  expect(layer.component).toBe(desktopAction)
  expect(layers.find(layer => layer.options.id === 'test-action').component).toBe(otherAction)
  const onClick = vi.fn()
  const nativeAction = React.createElement('button', { onClick, 'aria-label': '新建对话' })
  const sidebar = document.body.appendChild(document.createElement('div'))
  const root = createRoot(sidebar)
  try {
    const wrapped = layers.reduceRight((children, entry) => React.createElement(entry.component, null, children), nativeAction)
    await act(async () => root.render(wrapped))
    sidebar.querySelector('button[aria-label="新建对话"]').click()
    expect(onClick).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
  }
})

it('hides the overlapping left toggle while macOS workspace navigation owns the toolbar', async () => {
  const { document } = await mountEnterprise(idleAccount())
  document.documentElement.dataset.platform = 'darwin'
  document.body.dataset.dshWorkspaceScene = 'chat'
  const toolbar = document.createElement('div')
  toolbar.innerHTML = `
    <button data-workspace-sidebar-toggle>Workspace navigation</button>
    <div data-dsh-sidebar-root><button data-sidebar-toggle>Shell sidebar</button></div>
    <button data-sidebar-right-toggle>Right sidebar</button>
  `
  document.body.appendChild(toolbar)
  const visible = selector => document.defaultView.getComputedStyle(toolbar.querySelector(selector)).display !== 'none'
  expect(visible('[data-sidebar-toggle]')).toBe(false)
  expect(visible('[data-workspace-sidebar-toggle]')).toBe(true)
  expect(visible('[data-sidebar-right-toggle]')).toBe(true)
  toolbar.querySelector('[data-workspace-sidebar-toggle]').remove()
  expect(visible('[data-sidebar-toggle]')).toBe(true)
})

it('keeps global navigation and the workbench switcher out of the workspace session column', async () => {
  const { document } = await mountEnterprise(idleAccount())
  document.body.dataset.dshWorkspaceScene = 'chat'
  const surface = document.createElement('div')
  surface.innerHTML = `
    <button data-workspace-sidebar-toggle>Workspace navigation</button>
    <nav data-global-navigation><button>Plugins</button></nav>
    <aside data-dsh-sidebar-root>
      <div data-slot="sidebar.primaryNavigation" data-plugin="dtt-desktop-ui" style="display:contents">
        <nav data-legacy-navigation><button>Plugins</button></nav>
      </div>
      <button data-dsh-sidebar-new-session>New session</button>
      <div data-dsh-sidebar-quick-switcher>
        <nav data-dsh-workbench-switcher><button>Workbenches</button></nav>
      </div>
      <div data-sidebar-workspace-header>Workspaces</div>
    </aside>
  `
  document.body.appendChild(surface)
  const visible = selector => document.defaultView.getComputedStyle(surface.querySelector(selector)).display !== 'none'
  expect(visible('[data-legacy-navigation]')).toBe(false)
  expect(visible('[data-dsh-sidebar-quick-switcher]')).toBe(false)
  expect(visible('[data-global-navigation]')).toBe(true)
  expect(visible('[data-dsh-sidebar-new-session]')).toBe(true)
  expect(visible('[data-sidebar-workspace-header]')).toBe(true)
  surface.querySelector('[data-workspace-sidebar-toggle]').remove()
  expect(visible('[data-legacy-navigation]')).toBe(true)
  expect(visible('[data-dsh-sidebar-quick-switcher]')).toBe(true)
})

it('keeps settings button styles out of the usage heatmap', async () => {
  const { document } = await mountEnterprise(idleAccount())
  const section = document.createElement('section')
  section.className = 'dshSettingsSection'
  section.innerHTML = `
    <div class="dshUsageHeatmap">
      <button class="contribution-cell" data-tier="3" type="button"></button>
      <button class="dshUsageCell" data-level="3" type="button"></button>
    </div>
    <button data-period-control aria-pressed="true" type="button">Yearly</button>
  `
  document.body.appendChild(section)
  for (const cell of section.querySelectorAll('.dshUsageHeatmap button')) {
    const style = document.defaultView.getComputedStyle(cell)
    expect(style.padding).not.toBe('7px 12px')
    expect(style.borderWidth).not.toBe('1px')
  }
  const control = section.querySelector('[data-period-control]')
  expect(document.defaultView.getComputedStyle(control).padding).toBe('7px 12px')
})

it('removes marketplace and model sections from settings before creating focusable rows', async () => {
  const { core } = await mountEnterprise(idleAccount())
  const [navigation] = core.entriesOfSlot('settings.navigation')
  const rows = ['enterprise-account', 'plugins', 'models', 'market', 'desktop-about'].map(id => ({ id }))
  const renderEntry = vi.fn(row => row.id)
  expect(navigation.component({ rows, renderEntry })).toEqual(['enterprise-account', 'plugins', 'desktop-about'])
  expect(renderEntry).toHaveBeenCalledTimes(3)
})

it.each(['zh', 'en'])('limits product hints to built-in cards in %s', async language => {
  const { document } = await mountEnterprise(idleAccount(), { language })
  const hints = document.createElement('div')
  hints.innerHTML = `
    <section data-dsh-settings-content><div data-plugin="@deepseek-ai/dsh-client-ui-agent-preset">
      <div data-dsh-preset-heading></div><p>DSH</p>
      <div data-agent-preset-id="cordis"><button aria-pressed="false"><span>Creator</span><span>DSH</span></button></div>
      <div data-agent-preset-id="personal"><button aria-pressed="false"><span>Personal</span><span>DSH</span></button></div>
    </div></section>
    <div data-testid="schedule-recommendations"><span><span id="a-pluginCompat-description">DSH</span></span></div>`
  document.body.appendChild(hints)
  const display = selector => document.defaultView.getComputedStyle(hints.querySelector(selector)).display
  expect(display('p')).toBe('none')
  expect(display('[data-agent-preset-id="cordis"] span + span')).toBe('none')
  expect(display('[data-agent-preset-id="personal"] span + span')).not.toBe('none')
  expect(display('#a-pluginCompat-description')).toBe('none')
  const css = document.querySelector('[data-plugin-css="dsh-desktop-enterprise-settings"]').textContent
  expect(css).toContain(language === 'zh' ? '通过对话编写插件' : 'Build plugins')
  expect(css).toContain(language === 'zh' ? '新版本发布后' : 'Check installed')
})

it('hides duplicate settings links and aligns the desktop navigation icons', async () => {
  const { document } = await mountEnterprise(idleAccount())
  const settings = document.createElement('div')
  settings.innerHTML = `
    <div data-dsh-settings-section="desktop-about">
      <nav>
        <button data-dsh-settings-nav-entry data-plugin-management>
          <span><svg data-icon="dsw-icon-personalization-outline-medium"></svg></span><span>Plugin management</span>
        </button>
        <button data-dsh-settings-nav-entry data-general>
          <span><svg data-icon="dsw-icon-settings-outline-medium"></svg></span><span>General</span>
        </button>
        <button data-dsh-settings-nav-entry>
          <svg data-icon="dsw-icon-api-outline-medium"></svg><span>AI assistant access</span>
        </button>
        <button data-dsh-settings-nav-entry>
          <svg data-icon="dsw-icon-info-outline-medium"></svg><span>About and help</span>
        </button>
        <div data-dsh-settings-sidebar-footer>
          <a data-dsh-enterprise-entry href="#">Learn about Enterprise</a>
          <a data-footer-contribution href="#">Other settings link</a>
        </div>
      </nav>
    </div>
    <button data-workspace-route="/plugins"><svg data-icon="dsw-icon-personalization-outline-medium"></svg>Plugins</button>
    <div data-dsh-settings-content>
      <div data-plugin="dsh-desktop-workbenches" data-slot-item style="display: contents">
        <div class="dshWbSetting">Enable workbenches</div>
      </div>
    </div>
  `
  document.body.appendChild(settings)
  const style = selector => document.defaultView.getComputedStyle(settings.querySelector(selector))
  expect(style('[data-plugin-management]').display).toBe('none')
  expect(style('[data-dsh-enterprise-entry]').display).toBe('none')
  expect(style('[data-plugin="dsh-desktop-workbenches"][data-slot-item]').display).toBe('none')
  for (const selector of ['[data-general]', '[data-footer-contribution]', '[data-workspace-route="/plugins"]']) {
    expect(style(selector).display).not.toBe('none')
  }
  for (const icon of ['api', 'info']) {
    const glyph = style(`[data-icon="dsw-icon-${icon}-outline-medium"]`)
    expect([glyph.width, glyph.height]).toEqual(['16px', '16px'])
  }
  const css = document.querySelector('[data-plugin-css="dsh-desktop-enterprise-settings"]').textContent
  expect(css).toContain('[data-dsh-settings-section]:has(>*>[data-dsh-settings-content])>:first-child')
  expect(css).toContain('background:var(--dsh-dialog-muted-surface)')
})

it.each(['http://203.0.113.10:8080', 'http://bisheng.example.com'])('requires risk confirmation before starting HTTP sign-in: %s', async (base) => {
  const { text, click, requests } = await mountEnterprise({ ...idleAccount(), base })
  await click('在浏览器中登录')
  expect(text()).toContain('登录信息会明文传输')
  expect(text()).toContain(base)
  expect(requests.some(item => item.path === '/api/enterprise.login.start')).toBe(false)
  await click('确认为可信来源')
  expect(requests.find(item => item.path === '/api/enterprise.login.start').body).toEqual({ base, confirmInsecurePrivateHttp: true })
})

it('starts loopback HTTP sign-in without a risk prompt', async () => {
  const base = 'http://127.0.0.1:17860'
  const { text, click, requests } = await mountEnterprise({ ...idleAccount(), base })
  await click('在浏览器中登录')
  expect(text()).not.toContain('登录信息会明文传输')
  expect(requests.find(item => item.path === '/api/enterprise.login.start').body).toEqual({ base })
})

it('drops the trusted-source prompt after sign-in and shows it again only on the next browser login', async () => {
  const { text, click, requests, deliverLoginLink } = await mountEnterprise(idleAccount())
  expect(document.querySelector('input[type="url"]').value).toBe(SERVICE)
  expect(document.querySelector('input[type="url"]').disabled).toBe(false)
  expect(document.querySelector('input[type="url"]').hasAttribute('data-board-input')).toBe(false)
  const login = [...document.querySelectorAll('button')].find(item => item.textContent === '在浏览器中登录')
  expect(login.getAttribute('data-primitive-variant')).toBe('primary')

  await click('在浏览器中登录')
  expect(text()).toContain('确认为可信来源')
  expect(requests.some(item => item.path === '/api/enterprise.login.start')).toBe(false)
  expect(document.querySelectorAll('[role="dialog"] [data-board-button]')).toHaveLength(0)

  await click('确认为可信来源')
  expect(requests.find(item => item.path === '/api/enterprise.login.start').body).toEqual({
    base: SERVICE,
    confirmInsecurePrivateHttp: true
  })
  expect(text()).toContain('退出登录')
  expect(text()).not.toContain('确认为可信来源')
  const refresh = document.querySelector('button[aria-label="刷新"]')
  expect(refresh.hasAttribute('data-board-button')).toBe(false)
  await act(async () => refresh.click())
  expect(requests.some(item => item.path === '/api/enterprise.refresh')).toBe(true)

  await deliverLoginLink(LOGIN_LINK)
  expect(requests.some(item => item.path === '/api/enterprise.deep-link.inspect')).toBe(true)
  expect(text()).toContain('退出登录')
  expect(text()).not.toContain('确认为可信来源')

  await click('退出登录')
  expect(text()).not.toContain('确认为可信来源')
  expect(text()).toContain('在浏览器中登录')
  expect(document.querySelector('input[type="url"]').value).toBe(SERVICE)

  await click('在浏览器中登录')
  expect(text()).toContain('确认为可信来源')
  expect(text()).toContain(SERVICE)
})

it('displays and submits the locked address ahead of the saved address', async () => {
  const lastBase = 'https://previous.example.test'
  const { click, requests } = await mountEnterprise({ ...idleAccount(), configuredBase: SERVICE }, { lastBase, language: 'en' })
  const address = document.querySelector('input[type="url"]')
  expect(address.value).toBe(SERVICE)
  expect(address.disabled).toBe(true)
  expect(localStorage.getItem('dshDesktopEnterprise.lastBase')).toBe(SERVICE)
  await click('Sign in in browser')
  expect(requests.find(item => item.path === '/api/enterprise.base.inspect')?.body).toEqual({ base: SERVICE })
})

it('prefills an editable build origin for a fresh account and gives the saved manual address priority', async () => {
  const defaultBase = 'https://platform.example.test'
  const { document: page, requests, click } = await mountEnterprise({ ...idleAccount(), base: undefined, defaultBase })
  const address = page.querySelector('input[type="url"]')
  expect(address.value).toBe(defaultBase)
  expect(address.disabled).toBe(false)
  expect(page.defaultView.localStorage.getItem('dshDesktopEnterprise.lastBase')).toBeNull()
  await click('在浏览器中登录')
  expect(requests.find(item => item.path === '/api/enterprise.base.inspect')?.body).toEqual({ base: defaultBase })
})

it('restores a remembered manual address for editable builds', async () => {
  const lastBase = 'https://chosen.example.test'
  const { document: page } = await mountEnterprise({ ...idleAccount(), base: undefined, defaultBase: 'https://platform.example.test' }, { lastBase })
  expect(page.querySelector('input[type="url"]').value).toBe(lastBase)
  expect(page.querySelector('input[type="url"]').disabled).toBe(false)
})

it('notifies sidebar account listeners once when browser authorization completes during polling', async () => {
  const account = { ...idleAccount(), phase: 'authorizing', loginExpiresAt: new Date(Date.now() + 60_000).toISOString() }
  const onPoll = vi.fn()
  const page = await mountEnterprise(account, { onPoll })
  const changed = vi.fn()
  page.document.defaultView.addEventListener('dsh-desktop:enterprise-account-changed', changed)
  const poll = async (delay) => {
    const [read] = onPoll.mock.calls.find(([, ms]) => ms === delay)
    await act(async () => read())
  }
  await poll(1_000)
  expect(changed).not.toHaveBeenCalled()
  Object.assign(account, connectedAccount())
  await poll(1_000)
  expect(page.text()).toContain('退出登录')
  expect(changed).toHaveBeenCalledTimes(1)
  await poll(30_000)
  expect(changed).toHaveBeenCalledTimes(1)
})

it('ignores a same-origin login link while browser sign-in is already in progress', async () => {
  const { text, requests, deliverLoginLink } = await mountEnterprise({
    ...idleAccount(),
    phase: 'authorizing',
    loginExpiresAt: new Date(Date.now() + 60_000).toISOString()
  })
  expect(text()).toContain('等待浏览器授权…')
  expect(text()).not.toContain('确认为可信来源')

  await deliverLoginLink(LOGIN_LINK)
  expect(requests.some(item => item.path === '/api/enterprise.deep-link.inspect')).toBe(true)
  expect(text()).not.toContain('确认为可信来源')
  expect(text()).not.toContain('确认企业平台')
})

it('shows a pending spinner without blocking the one-time code', async () => {
  const { document: page, flushTimer, requests } = await mountEnterprise({
    ...idleAccount(),
    phase: 'authorizing',
    loginExpiresAt: new Date(Date.now() + 60_000).toISOString()
  }, { captureTimers: true })
  await flushTimer(8_000)
  const code = page.querySelector('input[autocomplete="one-time-code"]')
  expect(code.disabled).toBe(false)
  expect(page.querySelector('button[aria-label="刷新状态"]')).toBeNull()
  const pending = page.querySelector('.dshEnterprisePending')
  expect(pending?.getAttribute('role')).toBe('status')
  expect(pending?.querySelector('.dshEnterprisePendingSpinner')).toBeTruthy()
  expect(page.getElementById('root').textContent).toContain('重新登录')
  expect(page.getElementById('root').textContent).toContain('等待浏览器授权…')

  await act(async () => {
    const propsKey = Object.keys(code).find((key) => key.startsWith('__reactProps'))
    code[propsKey].onChange({ target: { value: 'ticket-1' } })
  })
  const submit = [...page.querySelectorAll('button')].find((item) => item.textContent === '完成登录')
  expect(submit.disabled).toBe(false)
  expect(requests.some((item) => item.path === '/api/enterprise.state')).toBe(true)
})


it.each(['zh', 'en'])('explains the account benefits, platform address and browser handoff in %s', async language => {
  const page = await mountEnterprise(idleAccount(), { language })
  expect(page.document.querySelector('h2').textContent).toBe(language === 'zh' ? '登录企业账号' : 'Sign in to your enterprise account')
  expect(page.document.querySelector('.dshEnterpriseLoginIntro').textContent).toContain(language === 'zh' ? '企业为你授权' : 'authorized by your organization')
  const field = page.document.querySelector('input[type=url]')
  const help = page.document.getElementById(field.getAttribute('aria-describedby'))
  expect(help.textContent).toContain(language === 'zh' ? '向管理员获取' : 'ask your administrator')
  expect(page.text()).toContain(language === 'zh' ? '将在浏览器中打开企业平台登录页' : 'opens the enterprise platform sign-in page in your browser')
})

it.each(['zh', 'en'])('guides browser authorization and the manual-code fallback in %s', async language => {
  const page = await mountEnterprise({ ...idleAccount(), phase: 'authorizing', loginExpiresAt: new Date(Date.now() + 60_000).toISOString() }, { captureTimers: true, language })
  expect(page.document.querySelector('[role=status]').textContent).toContain(language === 'zh' ? '请在浏览器中完成登录并授权，再回到客户端继续' : 'Complete sign-in and authorization in your browser')
  await page.flushTimer(8_000)
  expect(page.document.querySelector('.dshEnterpriseManual').textContent).toContain(language === 'zh' ? '粘贴页面提供的一次性登录码' : 'paste the one-time code')
})

it('replaces the login guidance with account details after successful sign-in', async () => {
  const page = await mountEnterprise(idleAccount(), { withUsage: true })
  await page.click('在浏览器中登录')
  await page.click('确认为可信来源')
  expect(page.document.querySelector('h2').textContent).toBe('账号与用量')
  expect(page.document.querySelector('.dshEnterpriseLoginIntro')).toBeNull()
  expect(page.text()).toContain('Alice')
})

it.each([
  ['zh', '重试', '请检查网络连接', '请联系管理员授权'],
  ['en', 'Retry', 'Check your connection', 'Ask your administrator']
])('distinguishes interrupted model discovery from a successful empty catalog in %s', async (language, retry, offline, denied) => {
  const initial = { ...connectedAccount(), phase: 'degraded', errorCode: 'network_error' }
  const refreshModels = vi.fn(async () => connectedAccount())
  const page = await mountEnterprise(initial, { language, withUsage: true, refreshModels })
  expect(page.text()).toContain(offline)
  expect(page.text()).not.toContain(denied)
  await page.click(retry)
  expect(refreshModels).toHaveBeenCalledOnce()
  expect(page.text()).not.toContain(offline)
  expect(page.text()).toContain(denied)
})

it.each([-1, null])('recovers cached models with unlimited credits (limit %s)', async limit => {
  const initial = {
    ...connectedAccount(), phase: 'degraded',
    usage: { source: 'live', quota_state: 'available', used: 5000000, limit },
    models: [{ id: 'm1', display_name: 'Model A' }]
  }
  const page = await mountEnterprise(initial, { withUsage: true,
    refreshModels: async state => ({ ...state, phase: 'connected', modelsAvailable: true }) })
  expect(page.text()).toContain('Model A')
  expect(page.text()).toContain('不限额度')
  expect(page.document.querySelector('.dshEnterpriseModelStatus')).toBeNull()
  await page.click('重试')
  expect(page.document.querySelector('.dshEnterpriseModelStatus')?.getAttribute('aria-label')).toBe('可用')
  expect(page.text()).not.toContain('请检查网络连接')
})

it('keeps a failed catalog retry actionable and clears the failure after recovery', async () => {
  const refreshModels = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(connectedAccount())
  const page = await mountEnterprise({ ...connectedAccount(), phase: 'degraded' }, { withUsage: true, refreshModels })
  await page.click('重试')
  expect(page.text()).toContain('模型列表刷新失败')
  expect(page.text()).not.toContain('联系管理员授权')
  await page.click('重试')
  expect(page.text()).not.toContain('模型列表刷新失败')
  expect(page.text()).toContain('联系管理员授权')
})

it('keeps an explicit authorization denial distinct from a catalog timeout', async () => {
  const page = await mountEnterprise({
    ...connectedAccount(), phase: 'degraded', errorCode: 'model_not_allowed',
    models: [{ id: 'old', display_name: 'Old model' }]
  }, { withUsage: true })
  expect(page.text()).toContain('联系管理员授权')
  expect(page.text()).not.toContain('请检查网络连接')
  expect(page.text()).not.toContain('Old model')
})

it('shows a retry without disabling the current session catalog after an outage', async () => {
  const state = { ...connectedAccount(), modelsAvailable: true, errorCode: 'catalog_stale',
    models: [{ id: 'm1', display_name: 'Model A' }] }
  const page = await mountEnterprise(state, { withUsage: true,
    refreshModels: async next => ({ ...next, errorCode: undefined }) })
  expect(page.text()).toContain('正在使用上次授权的模型')
  expect(page.text()).toContain('Model A')
  await page.click('重试')
  expect(page.text()).not.toContain('正在使用上次授权的模型')
})
