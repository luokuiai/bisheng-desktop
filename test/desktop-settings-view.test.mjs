import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import * as jsxRuntime from 'react/jsx-runtime'
import { createPortal } from 'react-dom'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { JSDOM } from 'jsdom'
import { Context } from '@deepseek-ai/cordis'

let SlotCore
{
  const slotsCode = readFileSync(new URL('../node_modules/@deepseek-ai/dsh-client-ui-slots/lib/client.js', import.meta.url), 'utf8')
  let def
  vm.runInNewContext(slotsCode, { queueMicrotask, window: { __ModuleLoader__: { load: next => { def = next } } } })
  SlotCore = def.factory(id => ({ react: React, 'react/jsx-runtime': jsxRuntime, '@deepseek-ai/cordis': { Context } })[id]).SlotCore
}
import { afterEach, expect, it, vi } from 'vitest'
import * as usageProfile from '../packages/dsh-desktop-client-ui/workspace/usage-profile'
import { createWorkspaceChrome } from '../packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.js'

const source = await readFile(new URL('../packages/dsh-desktop-settings/client.js', import.meta.url), 'utf8')
const usageData = ({ storage, ...summary }) => ({ summary: { status: 'ready', data: summary }, storage: { status: 'ready', data: storage } })
let cleanup
afterEach(async () => { await cleanup?.(); cleanup = undefined; vi.unstubAllGlobals() })

async function fixture(language = 'zh', settingsProtocolVersion = 1, signedIn = true, board = false) {
  const dom = new JSDOM('<html><head></head><body><div id="root"></div></body></html>', { url: 'http://localhost/' })
  vi.stubGlobal('window', dom.window)
  vi.stubGlobal('document', dom.window.document)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let definition
  const subscribers = new Set()
  const unregister = vi.fn()
  let account = signedIn ? { connected: true, user: { display_name: '张三', username: 'zhangsan' } } : { connected: false }
  const request = vi.fn(async (path) => {
    if (path === '/api/enterprise.logout') account = { connected: false }
    return { ok: true, json: async () => account }
  })
  const primitives = {
    // Exercise the usage-to-primitive contract; the packaged app verifies the native bubble.
    Tooltip: ({ label, portal, children }) => {
      const [open, setOpen] = React.useState(false)
      expect(portal).toBe(true)
      return React.createElement(React.Fragment, null,
        React.cloneElement(children, { onMouseEnter: () => setOpen(true), onMouseLeave: () => setOpen(false), onFocus: () => setOpen(true), onBlur: () => setOpen(false) }),
        open && React.createElement('span', { role: 'tooltip' }, label))
    },
    SegmentedControl: ({ id, value, options, onChange, label }) => React.createElement('div', { role: 'tablist', 'aria-label': label }, options.map(option => React.createElement('button', { key: option.value, role: 'tab', id: `${id}-${option.value}`, 'aria-selected': option.value === value, onClick: () => onChange(option.value) }, option.label))),
    Menu: vi.fn(({ open, anchor, children, listClassName }) => React.createElement('div', null, anchor, open && React.createElement('div', { role: 'menu', className: listClassName }, children))),
    MenuItemButton: ({ children, onSelect, disabled }) => React.createElement('button', { type: 'button', role: 'menuitem', disabled, onClick: onSelect }, children),
    Modal: ({ open, onClose, title, description, children, footer, className }) => open ? React.createElement('div', { role: 'dialog', 'aria-label': title, className, onKeyDown: event => { if (event.key === 'Escape') onClose() } }, description, children, footer) : null,
    StateDot: ({ state, size }) => React.createElement('svg', { 'aria-hidden': true, 'data-state': state, width: size }),
    ...Object.fromEntries(['IconSettingsOutlineRegular', 'IconChecklistOutlineRegular', 'IconChecklistOutlineMedium', 'IconPaperPlaneOutlineMedium', 'IconAlarmClockOutlineMedium', 'IconGaugeOutlineMedium', 'IconApiOutlineMedium', 'IconInfoOutlineMedium', 'IconUserOutlineMedium', 'IconChevronDownOutlineRegular', 'IconCloseOutlineRegular'].map(name => [name, () => React.createElement('svg', { 'aria-hidden': true, 'data-icon': name })]))
  }
  const registrations = [], effects = [], dictionaries = new Map()
  const state = { connected: true, phase: 'ready', settingsProtocolVersion, navigation: { settings: { aiAccess: false } } }
  dom.window.dshEnterpriseChat = { state: async () => state, subscribe: listener => { subscribers.add(listener); return () => { subscribers.delete(listener); unregister() } }, retry: vi.fn(async () => {}) }
  dom.window.dshDesktop = { openPhonePairing: vi.fn(async () => {}), settingsInfo: async () => ({ desktopVersion: '1.0.1', harnessVersion: '0.2.0-rc.2' }), settingsAction: vi.fn(async () => {}) }
  dom.window.__ModuleLoader__ = { load: entry => { definition = entry } }
  const resize = vi.fn()
  const ResizeObserver = class { observe = resize; disconnect = vi.fn() }
  if (board) {
    const sheet = document.head.appendChild(document.createElement('link'))
    sheet.href = '/desktop-workspace/workspace.css'
    dom.window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    vi.stubGlobal('ResizeObserver', ResizeObserver)
    const measure = dom.window.HTMLElement.prototype.getBoundingClientRect
    dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
      return this.classList.contains('recharts-responsive-container')
        ? new dom.window.DOMRect(0, 0, 520, 200)
        : measure.call(this)
    }
  }
  const client = board ? source
    .replaceAll("import('/desktop-workspace/host-runtime.js')", 'loadHost()')
    .replace("import('/desktop-workspace/usage-profile.js')", 'loadUsageProfile()')
    : source
  vm.runInNewContext(client, {
    window: dom.window, document: dom.window.document, AbortController, fetch: request,
    CustomEvent: dom.window.CustomEvent, ResizeObserver,
    loadHost: async () => ({ bindHost() {} }),
    loadUsageProfile: async () => usageProfile
  })
  const plugin = definition.factory(id => {
    if (id === 'react') return React
    if (id === 'react-dom') return { createPortal }
    if (id === '@deepseek-ai/dsh-client-ui-primitives/client') return primitives
    throw new Error(id)
  })
  await act(async () => plugin.apply({
    locale: { register: (ns, values) => { dictionaries.set(ns, values) }, bind: ns => (key, params = {}) => dictionaries.get(ns)[language][key]?.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? '')) },
    effect: fn => { const dispose = fn(); if (dispose) effects.push(dispose) },
    slots: {
      inject: (_slot, fn) => fn(),
      register: (options, Component) => {
        const entry = { options, Component, active: true }
        registrations.push(entry)
        return () => { entry.active = false }
      }
    }
  }))
  const root = createRoot(document.getElementById('root'))
  cleanup = async () => { await act(async () => { root.unmount(); effects.reverse().forEach(dispose => dispose()) }); dom.window.close() }
  const render = async (name, props = {}) => {
    const entry = registrations.find(row => row.options.name === name && row.active)
    expect(entry).toBeDefined()
    await act(async () => root.render(React.createElement(entry.Component, { ...entry.options.inject?.(), ...props })))
  }
  const mount = async (Component, props) => { await act(async () => root.render(React.createElement(Component, props))) }
  const renderSlot = (name, props, options) => {
    const entry = registrations.find(row => row.options.name === name && row.active)
    return entry ? React.createElement(entry.Component, { ...entry.options.inject?.(), ...props }) : options?.fallback
  }
  return { mount, renderSlot, render, registrations, primitives, update: next => subscribers.forEach(listener => listener(next)), root, dom, unregister, request, subscribers, setAccount: next => { account = next } }
}

it.each(['zh', 'en'])('renders the enterprise identity, metrics, rolling heatmap and trend (%s)', async language => {
  const f = await fixture(language, 1, true, true)
  const totals = { total_tokens: 1200, input_tokens: 1000, output_tokens: 200, message_count: 12, missing_usage_count: 1 }
  const end = Date.parse('2026-11-26T00:00:00+08:00')
  const points = Array.from({ length: 40 }, (_, index) => {
    const start = new Date(end - (39 - index) * 86400000).toISOString()
    return { ...totals, start_at: start, end_at: new Date(Date.parse(start) + 86400000).toISOString() }
  })
  const usage = vi.fn(async () => usageData({ totals, storage: { used: 0.05, limit: -1 }, points }))
  window.dshEnterpriseChat.usage = usage
  window.dshEnterpriseChat.profile = vi.fn(async () => ({ avatar: 'https://example.test/avatar.png', department_name: '临时访客' }))
  const surface = vi.fn()
  window.addEventListener('dsh-desktop:settings-surface', surface)
  const entry = f.registrations.find(row => row.options.id === 'desktop-usage')
  await f.mount(entry.Component, { ...entry.options.inject(), identity: { username: 'zhangsan', display_name: '张三' } })
  const ownedStyle = document.querySelector('style[data-plugin-css="dsh-desktop-settings"]')
  expect(ownedStyle.dataset.plugin).toBe('dsh-desktop-settings')
  for (const style of document.querySelectorAll('style:not([data-plugin])')) style.dataset.plugin = 'unrelated-lazy-plugin'
  document.querySelectorAll('style[data-plugin="unrelated-lazy-plugin"]').forEach(style => style.remove())
  expect(ownedStyle.isConnected).toBe(true)
  expect(ownedStyle.textContent).toContain('prefers-reduced-motion')
  expect(document.querySelector('[data-usage-identity]')).not.toBeNull()
  expect(document.querySelector('[data-usage-display-name]').textContent).toBe('zhangsan')
  expect(document.querySelector('.dshUsageHandle').textContent).toBe('@临时访客')
  expect(document.querySelector('.dshUsageAvatar img').getAttribute('src')).toBe('https://example.test/avatar.png')
  expect(document.querySelector('.dshUsageCover').getAttribute('aria-hidden')).toBe('true')
  expect(document.querySelector('.dshUsageCover img').getAttribute('src')).toBe('/desktop-workspace/templates/ai-profile-cover.png')
  expect(document.querySelector('[data-usage-contribution]').textContent).toContain('480')
  expect([...document.querySelectorAll('[data-usage-metric]')].map(node => node.dataset.usageMetric)).toEqual(language === 'zh'
    ? ['累计词元', '峰值词元', '最长连续记录']
    : ['Total tokens', 'Peak tokens', 'Longest streak'])
  expect(document.querySelectorAll('.dshUsageHeatmap [data-date]')).toHaveLength(266)
  expect(document.querySelector('.dshUsageHeatmap').style.getPropertyValue('--dsh-usage-columns')).toBe('38')
  expect(document.querySelector('.dshUsageStorage').textContent).toContain('51.2 MB')
  expect(document.body.textContent).not.toContain(language === 'zh' ? '剩余积分' : 'Credits remaining')
  // Mode switches only re-grid the existing buckets.
  const modes = () => [...document.querySelectorAll('.dshUsageModeSwitch button')]
  expect(modes().map(button => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true'])
  await click(modes()[1])
  expect(modes().map(button => button.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
  expect(document.querySelectorAll('.dshUsageHeatmap [data-date]')).toHaveLength(42)
  await click(modes()[0])
  expect(document.querySelectorAll('.dshUsageHeatmap [data-date]')).toHaveLength(7)
  expect(usage).toHaveBeenCalledTimes(1)
  await click(modes()[2])
  expect(document.querySelectorAll('.dshUsageHeatmap [data-date]')).toHaveLength(266)
  const observed = document.querySelector('.dshUsageHeatmap [data-state="observed"]')
  expect(observed.classList.contains('animate-cell-pop')).toBe(true)
  expect(observed.getAttribute('data-tier')).toBe('5')
  await act(async () => observed.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true })))
  expect(document.querySelector('[role=tooltip]').textContent).toContain(language === 'zh' ? '1,200 Token' : '1,200 tokens')
  expect(document.querySelector('[role=tooltip]').textContent).toContain(language === 'zh' ? '12 条消息' : '12 messages')
  const breakdown = document.querySelector('.dshUsageHeatmapFooter .dshUsageNote')
  expect(breakdown.style.visibility).toBe('visible')
  await click([...document.querySelectorAll('.dshUsageMetricSwitch button')][1])
  expect(breakdown.style.visibility).toBe('hidden')
  expect(breakdown.getAttribute('aria-hidden')).toBe('true')
  expect(observed.getAttribute('aria-label')).toContain('12')
  await act(async () => observed.focus())
  expect(document.querySelector('[role=tooltip]').textContent).toContain('12')
  const trend = document.querySelector('[data-usage-trend]')
  expect(trend.querySelector('.animate-chart-reveal')).not.toBeNull()
  expect(trend.textContent).toContain(language === 'zh' ? '1,200' : '1.2K')
  expect(trend.querySelector('svg')).not.toBeNull()
  expect(trend.textContent).not.toContain('+9.4%')
  expect(surface).not.toHaveBeenCalled()
  await act(async () => f.update({ epoch: 2, connected: false }))
  expect(document.querySelector('[data-usage-identity]')).toBeNull()
  expect(document.body.textContent).toContain(language === 'zh' ? '登录企业账号后可查看' : 'Sign in to view')
})

it.each([false, true])('omits unavailable metrics and preserves a measured zero (daily buckets=%s)', async hasPoint => {
  const f = await fixture('zh', 1, true, true)
  const totals = { total_tokens: null, input_tokens: null, output_tokens: null, message_count: 0, missing_usage_count: 0 }
  const points = hasPoint ? [{ ...totals, start_at: '2026-11-26T00:00:00+08:00', end_at: '2026-11-27T00:00:00+08:00' }] : []
  window.dshEnterpriseChat.usage = async () => usageData({ totals, storage: null, points })
  const entry = f.registrations.find(row => row.options.id === 'desktop-usage')
  await f.mount(entry.Component, entry.options.inject())
  expect(document.querySelector('[data-usage-trend]')).toBeNull()
  expect(document.querySelector('.dshUsageStorage')).toBeNull()
  expect(document.querySelector('.dshUsageMetricSwitch')).toBeNull()
  expect([...document.querySelectorAll('[data-usage-metric]')].map(node => node.textContent))
    .toEqual(hasPoint ? ['0 天最长连续记录'] : [])
  if (hasPoint) {
    expect(document.querySelector('.dshUsageHeatmap [data-state="observed"]').getAttribute('aria-label')).toBe('2026-11-26 · 0 条消息')
    expect(document.querySelector('.dshUsageHeatmap [data-state="outside"]').getAttribute('aria-label')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  } else {
    expect(document.querySelector('.dshUsageHeatmap')).toBeNull()
    expect(document.body.textContent).toContain('暂无用量记录')
  }
})

it.each(['zh', 'en'])('degrades a missing profile to initials without an organization row (%s)', async language => {
  const f = await fixture(language)
  const totals = { total_tokens: 0, input_tokens: 0, output_tokens: 0, message_count: 0, missing_usage_count: 0 }
  window.dshEnterpriseChat.usage = vi.fn(async () => usageData({ totals, storage: null, points: [] }))
  window.dshEnterpriseChat.profile = vi.fn(async () => ({ avatar: null, department_name: null }))
  const entry = f.registrations.find(row => row.options.id === 'desktop-usage')
  await f.mount(entry.Component, { ...entry.options.inject(), identity: { display_name: '张三' } })
  expect(document.querySelector('.dshUsageAvatar img')).toBeNull()
  expect(document.querySelector('.dshUsageAvatar').textContent).toBe('张三')
  expect(document.querySelector('.dshUsageHandle')).toBeNull()
  expect(document.querySelector('.dshUsageHeatmap')).toBeNull()
  expect(document.body.textContent).not.toContain(language === 'zh' ? '剩余积分' : 'Credits remaining')
})

it('retries native usage failures and ignores results finishing after identity change', async () => {
  const f = await fixture()
  const usage = vi.fn().mockRejectedValueOnce(new Error('offline'))
  window.dshEnterpriseChat.usage = usage
  const entry = f.registrations.find(row => row.options.id === 'desktop-usage')
  await f.mount(entry.Component, entry.options.inject())
  expect(document.querySelector('[role=alert]').textContent).toContain('用量统计加载失败')
  let finish
  usage.mockImplementation(() => new Promise(resolve => { finish = resolve }))
  await click(document.querySelector('.dshSettingsStatus button'))
  expect(document.querySelector('.dshUsage').getAttribute('aria-busy')).toBe('true')
  await act(async () => f.update({ epoch: 5, connected: false }))
  await act(async () => finish({ totals: {}, points: [], storage: null }))
  expect(document.body.textContent).toContain('登录企业账号后可查看')
  expect(document.querySelector('.dshUsageHeatmap')).toBeNull()
})

/** Exercise the installed DSH owners and their real fallbacks without copying their layouts. */
async function builtInComponents(packageName, names) {
  const require = createRequire(import.meta.url)
  const path = require.resolve(`${packageName}/package.json`).replace('package.json', 'lib/client.js')
  const code = (await readFile(path, 'utf8')).replace(/exports\.apply\s*=\s*apply;/, `${names.map(name => `exports.${name}=${name};`).join('')}exports.apply=apply;`)
  let definition
  const loader = window.__ModuleLoader__
  try {
    window.__ModuleLoader__ = { load: next => { definition = next } }
    vm.runInNewContext(code, { window, document, CustomEvent: window.CustomEvent })
  } finally { window.__ModuleLoader__ = loader }
  const svgIcon = () => React.createElement('svg')
  const primitivesStub = new Proxy({
    Tooltip: ({ children }) => children,
    ConnectionIndicator: () => null,
    useModalLayer() {},
    useAnchoredPosition: () => null,
    useDismissOnOutsidePointer() {},
    useDetailDocumentLabels: () => ({}),
    detailDocumentState: () => ({}),
    Modal: ({ open, children }) => open ? children : null,
    Menu: ({ anchor, open, items = [], onSelect }) => React.createElement(React.Fragment, null, anchor, open
      ? React.createElement('div', { role: 'menu' }, items.map(item => React.createElement('button', { key: item.id, role: 'menuitem', onClick: () => onSelect(item.id) }, item.label)))
      : null),
    SegmentedTabs: ({ items = [], value, onChange }) => React.createElement('div', {
      role: 'tablist',
      onKeyDown: event => {
        if (event.key !== 'ArrowRight') return
        const tabs = [...event.currentTarget.querySelectorAll('[role=tab]')]
        const index = tabs.indexOf(document.activeElement)
        const next = tabs[(index + 1) % tabs.length]
        next?.focus()
        if (next) onChange(items[(index + 1) % items.length].value)
      }
    }, items.map(item => React.createElement('button', {
      key: item.value, role: 'tab', 'aria-selected': item.value === value, onClick: () => onChange(item.value)
    }, item.label))),
    Switch: ({ disabled, checked, label, ariaLabel, onChange }) => React.createElement('button', {
      role: 'switch', disabled, 'aria-checked': checked, 'aria-label': ariaLabel ?? label, onClick: () => onChange(!checked)
    }, label)
  }, {
    get: (target, prop) => prop in target ? target[prop] : svgIcon
  })
  return definition.factory(id => ({
    react: React,
    'react/jsx-runtime': jsxRuntime,
    'react-dom': { createPortal },
    '@deepseek-ai/dsh-client-ui-primitives': primitivesStub,
    '@deepseek-ai/dsh-client-ui-primitives/client': primitivesStub,
    '@deepseek-ai/dsh-client-ui-slots': {},
    '@deepseek-ai/dsh-client-ui-slots/client': {},
    '@deepseek-ai/dsh-client-store': { createSnapshotStore: () => ({}), defineStore: () => ({ create: () => ({}) }) }
  })[id])
}

it.each(['zh', 'en'])('groups General rows without dropping extension sections or actions (%s)', async language => {
  const f = await fixture(language)
  const { SettingsPanel, GeneralSection } = await builtInComponents('@deepseek-ai/dsh-client-ui-settings-general', ['SettingsPanel', 'GeneralSection'])
  const mounted = new Map(), selected = vi.fn(), close = vi.fn(), actionClicked = vi.fn()
  function Entry({ id }) {
    React.useEffect(() => { mounted.set(id, (mounted.get(id) || 0) + 1) }, [id])
    return React.createElement('div', { 'data-row': id }, id)
  }
  const ids = ['permission', 'language', 'appearance', 'font-size', 'shortcuts', 'composer-enter', 'plugin-extra', 'current-version']
  const visibleIds = ids.filter(id => id !== 'current-version')
  const generalTitle = language === 'zh' ? '常规' : 'General'
  const rows = ['general', 'models', 'plugins', 'enterprise-account', 'desktop-usage', 'agent-presets', 'third-party-extra', 'desktop-about'].map(id => ({ id, label: id === 'general' ? generalTitle : id }))
  const actionItems = ['open-document', 'third-party-action']
  const renderSlot = (name, props, options) => {
    if (name === 'settings.header') return language === 'zh' ? '设置' : 'Settings'
    if (name === 'settings.action') return actionItems.filter(id => !options?.only || id === options.only)
      .map(id => React.createElement('button', { key: id, 'data-action': id, onClick: () => actionClicked(id) }, id))
    if (name === 'settings.close') return 'Close'
    if (name === 'settings.general.group') return ids.filter(id => id !== 'current-version').map(id => React.createElement(Entry, { key: id, id }))
    if (name === 'settings.general.item') return ids.filter(id => !options?.only || id === options.only).map(id => React.createElement(Entry, { key: id, id }))
    if (name === 'settings.section') return React.createElement(GeneralSection, { useGroups: fn => fn([{ id: 'general', items: ids }]), t: key => key, renderSlot, renderFactorySlot: renderSlot })
    return f.renderSlot(name, props, options)
  }
  const renderFactorySlot = (name, props, options) => name === 'settings.section.view'
    ? renderSlot('settings.section', props, { ...options, only: props.id })
    : f.renderSlot(name, props, options)
  await f.mount(SettingsPanel, { rows, activeId: 'general', actionItems, renderSlot, renderFactorySlot, onSelect: selected, onClose: close })
  expect([...document.querySelectorAll('nav button')].map(node => node.textContent)).toEqual(rows.map(row => row.label))
  expect(document.querySelector('[data-dsh-settings-title]').textContent).toBe(generalTitle)
  expect(document.querySelector('details')).toBeNull()
  expect([...document.querySelectorAll('[data-row]')].map(node => node.dataset.row)).toEqual(visibleIds)
  const groups = [...document.querySelectorAll('.dshSettingsGeneralGroup')]
  expect(groups.map(group => [...group.querySelectorAll('[data-row]')].map(row => row.dataset.row))).toEqual([
    ['permission'], ['language', 'appearance', 'font-size'], ['shortcuts', 'composer-enter'], ['plugin-extra']
  ])
  expect([...document.querySelectorAll('.dshSettingsGeneralGroup > h3')].map(node => node.textContent)).toEqual(language === 'zh'
    ? ['外观与语言', '交互'] : ['Appearance and language', 'Interaction'])
  expect([...mounted.values()]).toEqual(visibleIds.map(() => 1))
  expect([...document.querySelectorAll('[data-action]')].map(node => node.dataset.action)).toEqual(['third-party-action'])
  await click(document.querySelector('[data-action="third-party-action"]'))
  expect(actionClicked).toHaveBeenCalledWith('third-party-action')
  await click(document.querySelector('[data-dsh-settings-close]'))
  expect(close).toHaveBeenCalledOnce()
  await click([...document.querySelectorAll('nav button')].find(node => node.textContent === 'third-party-extra'))
  expect(selected).toHaveBeenCalledWith('third-party-extra')
})

it('keeps the three native appearance cards and their persisted selection', async () => {
  const f = await fixture()
  const { AppearanceRow } = await builtInComponents('@deepseek-ai/dsh-client-ui-theme', ['AppearanceRow'])
  const setTheme = vi.fn()
  const render = preference => f.mount(AppearanceRow, {
    setTheme, t: key => key, useStore: read => read({ preference })
  })
  await render('system')
  const buttons = [...document.querySelectorAll('button[aria-pressed]')]
  expect(buttons[0].parentElement.previousElementSibling.textContent).toBe('appearance.title')
  expect(buttons.map(button => button.textContent)).toEqual(['appearance.light', 'appearance.dark', 'appearance.system'])
  expect(buttons.every(button => button.firstElementChild?.tagName === 'svg')).toBe(true)
  expect(buttons.map(button => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true'])
  await click(buttons[1])
  expect(setTheme).toHaveBeenCalledExactlyOnceWith('dark')
  await render('dark')
  expect(buttons.map(button => button.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
})

it('keeps the active settings section visible and inert during exit and cancels exit on reopen', async () => {
  const f = await fixture()
  const { SettingsPanel } = await builtInComponents('@deepseek-ai/dsh-client-ui-settings-general', ['SettingsPanel'])
  window.matchMedia = () => ({ matches: true })
  vi.useFakeTimers()
  try {
    const selected = vi.fn()
    const visibility = vi.fn()
    window.addEventListener('dsh-desktop:settings-visibility', visibility)
    const render = (open, activeId) => f.mount(SettingsPanel, {
      open, activeId, rows: [{ id: 'general', label: 'General' }, { id: 'models', label: 'Models' }],
      actionItems: [], renderSlot: f.renderSlot, renderFactorySlot: f.renderSlot, onSelect: selected
    })
    await render(true, 'models')
    const panel = document.querySelector('[data-dsh-settings-section]')
    await render(false, undefined)
    expect(panel.getAttribute('data-dsh-settings-section')).toBe('models')
    expect(panel.hasAttribute('data-dsh-settings-exiting')).toBe(true)
    expect(panel.querySelector('nav').hasAttribute('inert')).toBe(true)
    expect(visibility.mock.calls.at(-1)[0].detail.open).toBe(true)
    await act(async () => vi.advanceTimersByTime(150))
    await render(true, 'general')
    await act(async () => vi.advanceTimersByTime(300))
    expect(panel.isConnected).toBe(true)
    expect(panel.querySelector('nav').hasAttribute('inert')).toBe(false)
    await render(false, undefined)
    await act(async () => vi.advanceTimersByTime(300))
    expect(panel.isConnected).toBe(false)
    expect(visibility.mock.calls.at(-1)[0].detail.open).toBe(false)
  } finally {
    vi.useRealTimers()
  }
})

it('passes desktop controls to feature-owned rows and keeps their settings writers', async () => {
  const f = await fixture()
  const { SettingsPanel, GeneralSection, DeveloperToolsRow } = await builtInComponents('@deepseek-ai/dsh-client-ui-settings-general', ['SettingsPanel', 'GeneralSection', 'DeveloperToolsRow'])
  const { LanguageRow } = await builtInComponents('@deepseek-ai/dsh-client-locale', ['LanguageRow'])
  const setLocale = vi.fn()
  const setEnabled = vi.fn(async () => { throw new Error('Save failed') })
  const controls = {
    Select: ({ value, label, options, onChange }) => React.createElement('select', {
      value, 'aria-label': label, onChange: event => onChange(event.target.value)
    }, options.map(option => React.createElement('option', { key: option.id, value: option.id }, option.label))),
    Switch: ({ disabled, checked, label, onChange }) => React.createElement('button', {
      role: 'switch', disabled, 'aria-checked': checked, onClick: () => onChange(!checked)
    }, label)
  }
  const items = {
    language: props => React.createElement(LanguageRow, {
      ...props, t: () => 'Language', setLocale,
      useStore: select => select({ active: 'zh', options: [{ id: 'zh', label: '简体中文' }, { id: 'en', label: 'English' }] })
    }),
    'developer-tools': props => React.createElement(DeveloperToolsRow, {
      ...props, t: key => key, useDeveloperTools: select => select(false), setEnabled
    })
  }
  const renderSlot = (name, props, options) => {
    if (name === 'settings.controls') return props.render(controls)
    if (name === 'settings.section') return React.createElement(GeneralSection, { ...props, useGroups: select => select([{ id: 'general', items: Object.keys(items) }]), t: key => key, renderSlot })
    if (name === 'settings.general.group') return Object.keys(items).map(key => React.createElement(React.Fragment, { key }, items[key]({ ...props, controls })))
    if (name === 'settings.general.item') return items[options?.only]?.(props)
    return f.renderSlot(name, props, options)
  }
  const renderFactorySlot = (name, props, options) => name === 'settings.section.view'
    ? renderSlot('settings.section', props, { ...options, only: props.id })
    : f.renderSlot(name, props, options)
  await f.mount(SettingsPanel, { rows: [{ id: 'general', label: 'General' }], actionItems: [], activeId: 'general', renderSlot, renderFactorySlot })
  const panel = document.querySelector('[data-dsh-settings-section]')
  const content = panel.querySelector('[data-dsh-settings-content]')
  expect(window.getComputedStyle(panel).overflow).toBe('visible')
  expect(window.getComputedStyle(content).overflowY).toBe('auto')
  const languageTrigger = document.querySelector('[aria-haspopup="menu"]')
  expect(languageTrigger.textContent).toContain('简体中文')
  await click(languageTrigger)
  await click([...document.querySelectorAll('[role=menuitem]')].find(item => item.textContent === 'English'))
  expect(setLocale).toHaveBeenCalledExactlyOnceWith('en')
  const toggle = document.querySelector('[role=switch]')
  await click(toggle)
  expect(setEnabled).toHaveBeenCalledExactlyOnceWith(true)
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  expect(toggle.disabled).toBe(false)
  expect(document.querySelector('[role=alert]').textContent).toBe('developerTools.error')
})

it('publishes the embedded settings bounds after the panel entrance finishes', async () => {
  const f = await fixture()
  const { SettingsPanel } = await builtInComponents('@deepseek-ai/dsh-client-ui-settings-general', ['SettingsPanel'])
  const state = { connected: true, settingsProtocolVersion: 1, navigation: { settings: { aiAccess: true } } }
  let resolveState
  window.dshEnterpriseChat.state = () => new Promise(resolve => { resolveState = resolve })
  await act(async () => f.update(state))
  const surface = vi.fn()
  window.addEventListener('dsh-desktop:settings-surface', surface)
  const aiAccess = f.registrations.find(row => row.options.id === 'desktop-ai-access')
  const controls = { Spinner: () => React.createElement('span') }
  const renderSlot = (name, props, options) => name === 'settings.section'
    ? React.createElement(aiAccess.Component, { ...aiAccess.options.inject(), controls })
    : f.renderSlot(name, props, options)
  await f.mount(SettingsPanel, {
    rows: [{ id: 'desktop-ai-access', label: 'AI 助手接入' }],
    activeId: 'desktop-ai-access',
    actionItems: [],
    renderSlot,
    renderFactorySlot: (name, props, options) => name === 'settings.section.view'
      ? renderSlot('settings.section', props, { ...options, only: props.id })
      : f.renderSlot(name, props, options),
    onClose() {}
  })
  const panel = document.querySelector('[data-dsh-settings-section]')
  const entrance = { animationName: 'dshSettingsEnter', playState: 'running' }
  panel.getAnimations = () => [entrance]
  await act(async () => resolveState(state))
  expect(panel.querySelector('.dshSettingsLoading [data-state="ongoing"]')?.getAttribute('width')).toBe('32')
  expect(surface).not.toHaveBeenCalled()
  entrance.playState = 'finished'
  const end = new window.Event('animationend')
  Object.defineProperty(end, 'animationName', { value: entrance.animationName })
  panel.dispatchEvent(end)
  expect(surface).toHaveBeenCalledOnce()
  expect(surface.mock.calls[0][0].detail.section).toBe('ai-access')
})

it('gives the Bisheng sections their own nav glyphs through the shell\'s native rows', async () => {
  const f = await fixture()
  const { SettingsPanel } = await builtInComponents('@deepseek-ai/dsh-client-ui-settings-general', ['SettingsPanel'])
  const rows = ['general', 'models', 'enterprise-account', 'desktop-usage', 'desktop-ai-access', 'desktop-about'].map(id => ({ id, label: id }))
  const selected = vi.fn()
  await f.mount(SettingsPanel, { rows, activeId: 'general', actionItems: [], renderSlot: f.renderSlot, renderFactorySlot: f.renderSlot, onSelect: selected, onClose() {} })
  const cells = [...document.querySelectorAll('nav button')]
  expect(cells.map(node => node.textContent)).toEqual(rows.map(row => row.label))
  const glyph = id => cells.find(node => node.textContent === id).querySelector('svg')?.getAttribute('data-icon') ?? null
  expect(glyph('enterprise-account')).toBe('IconUserOutlineMedium')
  expect(glyph('desktop-usage')).toBe('IconGaugeOutlineMedium')
  expect(glyph('desktop-ai-access')).toBe('IconApiOutlineMedium')
  expect(glyph('desktop-about')).toBe('IconInfoOutlineMedium')
  // Native sections keep the shell's own glyphs, and the row stays the shell's button: selection still works.
  expect(glyph('general')).toBeNull()
  expect(glyph('models')).toBeNull()
  expect(cells[0].getAttribute('aria-current')).toBe('true')
  await click(cells[3])
  expect(selected).toHaveBeenCalledWith('desktop-usage')
})

it.each(['zh', 'en'])('shows the desktop version and About actions without a divider (%s)', async language => {
  const f = await fixture(language)
  const entry = f.registrations.find(row => row.options.id === 'desktop-about')
  await f.mount(entry.Component, entry.options.inject())
  const versions = document.querySelector('.dshSettingsVersions')
  expect([...versions.children].map(node => node.textContent))
    .toEqual([language === 'zh' ? 'TanTan-AI 版本' : 'TanTan-AI version', '1.0.1'])
  const styles = document.querySelector('style[data-plugin-css="dsh-desktop-settings"]').sheet
  const versionRule = [...styles.cssRules].find(rule => rule.selectorText === '.dshSettingsVersions')
  expect(versionRule.style.getPropertyValue('border-bottom')).toBe('')
  expect(document.querySelector('details')).toBeNull()
  expect([...document.querySelectorAll('button')].map(node => node.textContent)).toEqual(language === 'zh' ? ['检查更新', '查看日志', '安全模式与插件恢复'] : ['Check for updates', 'Show logs', 'Safe Mode and plugin recovery'])
  await click(document.querySelectorAll('button')[2])
  expect(window.dshDesktop.settingsAction).toHaveBeenCalledWith('safe-mode')
})

it('shows enterprise models natively and embeds no account page in Account and security', async () => {
  const f = await fixture()
  f.setAccount({ connected: true, modelsAvailable: true, user: { username: 'employee' }, models: [{ id: 'example-model', display_name: 'Example provider / Example model' }] })
  const code = (await readFile(new URL('../packages/dsh-desktop-enterprise/client.js', import.meta.url), 'utf8')).replace('exports.apply = apply', 'exports.EnterpriseSection = EnterpriseSection\n    exports.apply = apply')
  const definitions = new Map()
  // Both plugins use the actual loader and Locale runtime; preserve their lifecycle contract.
  window.__ModuleLoader__.load = next => { definitions.set(next.id, next) }
  const localeCode = await readFile(new URL('../node_modules/@deepseek-ai/dsh-client-locale/lib/client.js', import.meta.url), 'utf8')
  vm.runInNewContext(localeCode + '\n' + code, { window, document, fetch: f.request, CustomEvent: window.CustomEvent, localStorage: window.localStorage, AbortController })
  const enterprise = definitions.get('dsh-desktop-enterprise').factory(id => {
    if (id === 'react') return React
    if (id === '@deepseek-ai/dsh-client-ui-primitives/client') return { Button: ({ variant, size, ...props }) => React.createElement('button', { ...props, 'data-native-variant': variant, 'data-native-size': size }) }
    throw new Error(id)
  })
  const { EnterpriseSection } = enterprise
  // Use the installed registry, not the permissive rendering stub: a misspelled
  // children declaration must fail before it can silently hide the usage panel.
  const core = new SlotCore()
  core.register({ name: 'root', children: { 'settings.section': { kind: 'list', scope: 'root' } } }, () => null)
  const { LocaleRuntime } = definitions.get('@deepseek-ai/dsh-client-locale').factory(id =>
    id === 'react' ? React : id === 'react/jsx-runtime' ? jsxRuntime : {})
  const localeContext = new Context()
  const locale = new LocaleRuntime(localeContext, undefined, { languages: ['zh-CN'], preference: null })
  const disposers = []
  try {
    enterprise.apply({
      locale,
      effect: fn => { const dispose = fn(); if (dispose) disposers.push(dispose) },
      slots: { inject: (_name, fn) => fn(), register: (config, Component) => core.register(config, Component) }
    })
    const usageEntry = f.registrations.find(row => row.options.id === 'desktop-usage')
    expect(() => core.register(usageEntry.options, usageEntry.Component)).not.toThrow()
  } finally {
    disposers.reverse().forEach(dispose => dispose())
    await localeContext.fiber.dispose()
  }
  window.dshEnterpriseChat.usage = vi.fn(async () => usageData({ totals: { total_tokens: 900, input_tokens: 800, output_tokens: 100, message_count: 9, missing_usage_count: 0 }, points: [], storage: { used: 0.05, limit: 1 } }))
  window.dshEnterpriseChat.profile = vi.fn(async () => ({ avatar: null, department_name: '研发部' }))
  const renderSlot = vi.fn((...args) => f.renderSlot(...args))
  await f.mount(EnterpriseSection, { t: key => key, renderSlot })
  expect(document.querySelector('.dshEnterpriseManagedModels').tagName).toBe('SECTION')
  expect(document.querySelector('.dshEnterpriseManagedModels h3').textContent).toBe('managedModels')
  const security = document.querySelector('.dshEnterpriseSecurity')
  expect(document.querySelector('.dshUsageModels .dshEnterpriseManagedModels')).not.toBeNull()
  const logout = document.querySelector('.dshEnterpriseLogout')
  expect(document.querySelector('.dshUsage').nextElementSibling).toBe(logout)
  expect(document.querySelectorAll('.dshEnterpriseManagedModels')).toHaveLength(1)
  expect(security).toBeNull()
  expect(logout.dataset.nativeVariant).toBe('ghost')
  expect(logout.dataset.nativeSize).toBe('md')
  expect(document.querySelector('.dshEnterpriseModels').textContent).toContain('Example model')
  // The profile and password block lived on the enterprise web page; the section embeds no page now.
  expect(renderSlot).toHaveBeenCalledOnce()
  expect(renderSlot.mock.calls[0][0]).toBe('desktop.account.usage')
  expect(document.querySelectorAll('.dshUsage')).toHaveLength(1)
  expect(document.querySelector('[data-usage-display-name]').textContent).toBe('employee')
  expect(document.querySelector('.dshUsageHandle').textContent).toBe('@研发部')
  expect(window.dshEnterpriseChat.usage).toHaveBeenCalledOnce()
  expect(document.querySelector('.dshUsageProgress').value).toBe(0.05)
  expect(document.querySelector('.dshEnterpriseIdentity')).toBeNull()
  expect(document.querySelectorAll('[data-usage-identity]')).toHaveLength(1)
  expect(document.querySelector('.dshSettingsRemote')).toBeNull()
  expect(f.registrations.some(row => row.options.name === 'desktop.settings.account')).toBe(false)
  expect(document.querySelector('details')).toBeNull()
})

it('uses account capabilities for personal access and releases listeners and owned styles', async () => {
  const f = await fixture()
  const entries = () => f.registrations.filter(row => row.options.id === 'desktop-ai-access' && row.active)
  expect(entries()).toHaveLength(0)
  await act(async () => f.update({ connected: true, navigation: { settings: { aiAccess: true } } }))
  expect(entries()).toHaveLength(1)
  await act(async () => f.update({ connected: true, navigation: { settings: { aiAccess: true } } }))
  expect(entries()).toHaveLength(1)
  await act(async () => f.update({ connected: false }))
  expect(entries()).toHaveLength(0)
  expect(document.querySelectorAll('style[data-plugin-css="dsh-desktop-settings"]')).toHaveLength(1)
  await cleanup(); cleanup = undefined
  expect(f.unregister).toHaveBeenCalledOnce()
})

it.each(['zh', 'en'])('does not present the previous enterprise page through an older desktop host (%s)', async language => {
  const f = await fixture(language, null)
  const surface = vi.fn()
  window.addEventListener('dsh-desktop:settings-surface', surface)
  const entry = f.registrations.find(row => row.options.id === 'desktop-usage')
  await f.mount(entry.Component, entry.options.inject())
  expect(document.body.textContent).toContain(language === 'zh' ? '请完全退出并重新启动客户端' : 'Quit and restart the desktop app')
  expect(document.querySelector('.dshSettingsRemote')).toBeNull()
  expect(surface).not.toHaveBeenCalled()
  // Native usage never requests an embedded web surface, even on newer hosts.
  await act(async () => f.update({ connected: true, phase: 'ready', settingsProtocolVersion: 1 }))
  expect(surface).not.toHaveBeenCalled()
})

it('uses DSH plugin tabs for inventory and enterprise contributions without an Advanced group', async () => {
  const f = await fixture()
  const { PluginManagerWithControls, IDLE_INSTALL } = await builtInComponents('@deepseek-ai/dsh-client-ui-plugin-manager', ['PluginManagerWithControls', 'IDLE_INSTALL'])
  const mounted = new Map()
  function PluginPage({ id }) {
    React.useEffect(() => { mounted.set(id, (mounted.get(id) || 0) + 1) }, [id])
    return React.createElement('div', { 'data-plugin-page': id }, id)
  }
  const extraTabs = ['enterprise-market', 'desktop-workbenches'].map(id => ({ id, label: id }))
  function Harness() {
    const [tab, setTab] = React.useState('installed')
    const [view, setView] = React.useState({ kind: 'list' })
    const renderSlot = (name, props, options) => {
      if (name === 'plugins.tab') return React.createElement(PluginPage, { id: options.only })
      if (name === 'plugins.controls') return options.fallback
      return f.renderSlot(name, props, options)
    }
    return React.createElement(PluginManagerWithControls, {
      t: key => key, ensure() {}, resolveText: text => text, renderSlot, renderFactorySlot: () => null,
      useConfigurations: select => select({}),
      usePluginManager: select => select({ status: 'ready', refreshStatus: 'idle', busy: [], notice: null, highlight: null, confirm: null, update: null, install: IDLE_INSTALL, versions: {}, packages: [] }),
      useConfigLedger: select => select({ items: [], rows: new Set(), bundles: new Set(), sections: [] }),
      useStore: select => select({ view, tab }), usePluginTabs: select => select(extraTabs),
      useDocumentPortal: () => ({ children }) => children,
      useBundleDetails: select => select({ status: 'idle', data: null }),
      useLocale: select => select({ active: 'en' }),
      useClientSync: select => select({ syncing: false, failures: [] }),
      createHeaderRef: () => () => {}, clearHighlight() {}, configForm: {},
      actions: { setView, setTab }, setEnabled() {}, setRowEnabled() {}, refresh() {}, openInstall() {},
      retryClient() {}, installFrom() {}, openGitUpdate() {}, dismissNotice() {}, loadBundleDetails() {}, loadDetail() {}, retryDetail() {}
    })
  }
  await f.mount(Harness, {})
  const tabs = [...document.querySelectorAll('[role=tab]')]
  expect(tabs.map(node => node.textContent)).toEqual(['installedTab', 'enterprise-market', 'desktop-workbenches'])
  expect(document.querySelector('details')).toBeNull()
  expect(document.querySelector('[role=tabpanel]:not([hidden])')).not.toBeNull()
  await act(async () => {
    tabs[0].focus()
    tabs[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  })
  expect(document.activeElement).toBe(tabs[1])
  await click(tabs[1])
  expect(document.querySelector('[data-plugin-page="enterprise-market"]')).not.toBeNull()
  await click(tabs[2])
  expect(document.querySelector('[data-plugin-page="desktop-workbenches"]')).not.toBeNull()
  expect(mounted.get('enterprise-market')).toBe(1)
  expect(mounted.get('desktop-workbenches')).toBe(1)
})

it('passes plugin tabs through PluginManagerWithControls without an Advanced group', async () => {
  const f = await fixture()
  const { PluginManagerWithControls, IDLE_INSTALL } = await builtInComponents('@deepseek-ai/dsh-client-ui-plugin-manager', ['PluginManagerWithControls', 'IDLE_INSTALL'])
  const extraTabs = ['enterprise-market', 'desktop-workbenches'].map(id => ({ id, label: id }))
  const mounted = vi.fn()
  function PluginPage({ id }) {
    React.useEffect(() => { mounted(id) }, [id])
    return React.createElement('div', { 'data-plugin-page': id }, id)
  }
  function Harness() {
    const [tab, setTab] = React.useState('enterprise-market')
    const [view, setView] = React.useState({ kind: 'list' })
    const renderSlot = (name, _props, options) => {
      if (name === 'plugins.tab') return React.createElement(PluginPage, { id: options.only })
      if (name === 'plugins.controls') return options.fallback
      return f.renderSlot(name, _props, options)
    }
    return React.createElement(PluginManagerWithControls, {
      t: key => key, ensure() {}, resolveText: text => text, renderSlot, renderFactorySlot: () => null,
      useConfigurations: select => select({}),
      usePluginManager: select => select({ status: 'ready', refreshStatus: 'idle', busy: [], notice: null, highlight: null, confirm: null, update: null, install: IDLE_INSTALL, versions: {}, packages: [] }),
      useConfigLedger: select => select({ items: [], rows: new Set(), bundles: new Set(), sections: [] }),
      useStore: select => select({ view, tab }), usePluginTabs: select => select(extraTabs),
      useDocumentPortal: () => ({ children }) => children,
      useBundleDetails: select => select({ status: 'idle', data: null }),
      useLocale: select => select({ active: 'en' }),
      useClientSync: select => select({ syncing: false, failures: [] }),
      createHeaderRef: () => () => {}, clearHighlight() {}, configForm: {},
      actions: { setView, setTab }, setEnabled() {}, setRowEnabled() {}, refresh() {}, openInstall() {},
      retryClient() {}, installFrom() {}, openGitUpdate() {}, dismissNotice() {}, loadBundleDetails() {}, loadDetail() {}, retryDetail() {}
    })
  }
  await f.mount(Harness, {})
  expect(mounted).toHaveBeenCalledWith('enterprise-market')
  await click([...document.querySelectorAll('[role=tab]')][2])
  expect(mounted).toHaveBeenCalledWith('desktop-workbenches')
  expect(document.querySelector('[data-plugin-page="desktop-workbenches"]')).not.toBeNull()
})

const click = async node => { expect(node).not.toBeNull(); await act(async () => node.click()) }
const menuItem = label => [...document.querySelectorAll('[role=menuitem]')].find(node => node.textContent === label)

it.each(['zh', 'en'])('shows remaining enterprise credits in the account menu and refreshes on open (%s)', async language => {
  const f = await fixture(language)
  f.setAccount({ connected: true, user: { username: 'admin' }, usage: { used: 100_000_000, limit: 12_000_000_000, quota_state: 'available' } })
  await f.render('settings.launcher', { wide: true })
  await click(document.querySelector('.dshAccountTrigger'))
  expect(document.querySelector('.dshAccountMenuCredits strong').textContent).toBe('11,900.0')
  expect(document.querySelector('.dshAccountMenuCredits small').textContent).toBe(language === 'zh' ? '剩余积分' : 'Credits remaining')
  await click(document.querySelector('.dshAccountTrigger'))
  f.setAccount({ connected: true, user: { username: 'admin' }, usage: { source: 'unavailable' } })
  await click(document.querySelector('.dshAccountTrigger'))
  expect(document.querySelector('.dshAccountMenuCredits strong').textContent).toBe('—')
  expect(document.querySelector('.dshAccountMenuCredits small').textContent).toBe(language === 'zh' ? '积分暂不可用' : 'Credits unavailable')
})

it.each([true, false])('keeps Chat visible while the sidebar account menu opens and closes (wide=%s)', async wide => {
  const f = await fixture()
  const overlay = vi.fn(), surface = vi.fn(), openSettings = vi.fn()
  window.addEventListener('dsh-desktop:settings-overlay', overlay)
  window.addEventListener('dsh-desktop:settings-surface', surface)
  await f.render('settings.launcher', { wide, openSettings, settingsOpen: false })
  await click(document.querySelector('.dshAccountTrigger'))
  expect(document.querySelector('[role=menu]')).not.toBeNull()
  expect(overlay).not.toHaveBeenCalled()
  expect(surface).not.toHaveBeenCalled()
  expect(openSettings).not.toHaveBeenCalled()
  await click(document.querySelector('.dshAccountTrigger'))
  expect(document.querySelector('[role=menu]')).toBeNull()
  await cleanup(); cleanup = undefined
  expect(overlay).not.toHaveBeenCalled()
  expect(surface).not.toHaveBeenCalled()
})

it.each([true, false])('dismisses the account menu when focus moves to native Chat and cleans up (wide=%s)', async wide => {
  const f = await fixture()
  const remove = vi.spyOn(window, 'removeEventListener')
  await f.render('settings.launcher', { wide })
  const trigger = document.querySelector('.dshAccountTrigger')
  await click(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  await act(async () => window.dispatchEvent(new window.Event('blur')))
  expect(document.querySelector('[role=menu]')).toBeNull()
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(remove.mock.calls.some(([name]) => name === 'blur')).toBe(true)
  await click(trigger)
  expect(document.querySelector('[role=menu]')).not.toBeNull()
  const removed = remove.mock.calls.filter(([name]) => name === 'blur').length
  await cleanup(); cleanup = undefined
  expect(remove.mock.calls.filter(([name]) => name === 'blur').length).toBe(removed + 1)
  remove.mockRestore()
})

it('renders one account launcher as the workspace footer appears, changes density and disappears', async () => {
  const f = await fixture()
  const openSettings = vi.fn()
  function Launchers() {
    const props = { wide: false, openSettings }
    return React.createElement(React.Fragment, null, f.renderSlot('settings.launcher', props), f.renderSlot('settings.workspace.account', props))
  }
  await f.mount(Launchers)
  expect(document.querySelectorAll('#root .dshAccountTriggerRail')).toHaveLength(1)
  const signal = () => document.dispatchEvent(new window.Event('luokui:workspace-account-slot-ready'))
  const seat = document.createElement('div')
  seat.dataset.workspaceAccountSlot = 'expanded'
  await act(async () => { document.body.append(seat); signal() })
  const trigger = seat.querySelector('.dshAccountTrigger')
  expect(document.querySelectorAll('.dshAccountTrigger')).toHaveLength(1)
  expect(trigger.textContent).toContain('张三')
  await click(trigger)
  expect(seat.querySelector('[role="menu"]').classList.contains('dshAccountMenuWorkspace')).toBe(true)
  expect(seat.querySelector('[role="menu"]').classList.contains('dshWorkspacePopup')).toBe(true)
  expect(seat.querySelector('[role="menu"]').classList.contains('dshAccountMenuWide')).toBe(false)
  expect(f.primitives.Menu.mock.lastCall[0].animatePresence).toBe(true)
  const settings = [...seat.querySelectorAll('[role="menuitem"]')].find(item => item.textContent === '设置')
  await click(settings)
  expect(openSettings).toHaveBeenCalledOnce()
  await act(async () => { seat.dataset.workspaceAccountSlot = 'compact'; signal() })
  expect(seat.querySelector('.dshAccountTriggerRail')).toBe(trigger)
  expect(trigger.querySelector('.dshAccountTriggerCopy')).toBeNull()
  await click(trigger)
  expect(seat.querySelector('[role="menu"].dshAccountMenuWorkspace')).not.toBeNull()
  await click([...seat.querySelectorAll('[role="menuitem"]')].find(item => item.textContent === '设置'))
  expect(openSettings).toHaveBeenCalledTimes(2)
  await click(trigger)
  await act(async () => { seat.remove(); signal() })
  expect(document.querySelectorAll('#root .dshAccountTriggerRail')).toHaveLength(1)
  expect(document.querySelector('[role="menu"]')).toBeNull()
  await click(document.querySelector('#root .dshAccountTriggerRail'))
  expect(document.querySelector('#root [role="menu"]').classList.contains('dshWorkspacePopup')).toBe(false)
  expect(f.primitives.Menu.mock.lastCall[0].animatePresence).toBe(false)
})

it('preserves the workspace account and Team’s native settings action while Team overrides the launcher', async () => {
  const f = await fixture()
  vi.stubGlobal('Event', window.Event)
  const settings = await builtInComponents('@deepseek-ai/dsh-client-ui-settings-general', [])
  const Chrome = createWorkspaceChrome(React)
  const core = new SlotCore()
  core.register({ name: 'root', children: { 'sidebar.settings': { kind: 'single', scope: 'root' } } }, () => null)
  settings.apply({
    get: () => ({}), effect() {}, locale: { bind: () => key => key, register() {} }, shortcuts: { register: () => () => {} }, remote: { $host: { isLoopback: false } },
    remoteAccess: { whenAccess: (_cap, fn) => { const r = fn(); if (r && typeof r[Symbol.iterator] === 'function') for (const _ of r) {} return () => {} } },
    slots: { inject: (name, register) => { if (name === 'sidebar.settings') { const r = register(); if (r && typeof r[Symbol.iterator] === 'function') for (const _ of r) {} } }, register: (...args) => core.register(...args), registerFactory: (...args) => core.registerFactory(...args) }
  })
  const launchers = ['settings.launcher', 'settings.workspace.account']
  for (const name of launchers) {
    const desktop = f.registrations.find(entry => entry.options.name === name)
    core.register(desktop.options, desktop.Component)
  }
  const [owner] = core.entriesOfSlot('sidebar.settings')
  const team = {}
  // Team 1.0.5 claims the public launcher just to retain the native actions.
  function HostSettingsActions({ openSettings, openOnboarding }) {
    React.useLayoutEffect(() => {
      Object.assign(team, { openSettings, openOnboarding })
      return () => { delete team.openSettings; delete team.openOnboarding }
    }, [openSettings, openOnboarding])
    return null
  }
  const rows = [{ id: 'general', label: 'General' }]
  const snapshot = { mode: 'work', nativeWork: true }
  const none = select => select([])
  function Shell({ path }) {
    const [open, setOpen] = React.useState(false)
    React.useSyncExternalStore(listener => core.subscribe('settings.launcher', listener), () => core.getVersion('settings.launcher'))
    const renderSlot = (name, props, options) => {
      if (launchers.includes(name)) {
        const [active] = core.entriesOfSlot(name)
        return active && React.createElement(active.component, { ...active.inject?.(), ...props })
      }
      if (name === 'settings.controls') return options.fallback
      return f.renderSlot(name, props, options)
    }
    return React.createElement(React.Fragment, null,
      React.createElement(Chrome, { path, native: path === '/multi-agent-chat', t: key => key, navigation: { snapshot: () => snapshot } }),
      React.createElement(owner.component, {
        wide: true, useStore: select => select({ open, activeId: 'general' }), renderSlot,
        renderFactorySlot: (name, props, options) => name === 'settings.section.view'
          ? renderSlot('settings.section', props, { ...options, only: props.id })
          : f.renderSlot(name, props, options),
        useDocumentPortal: () => ({ children }) => children,
        actions: { open: () => setOpen(true), close: () => setOpen(false) }, t: key => key,
        useShortcuts: none, useSections: select => select(rows), useActionItems: none, useOnboardingSteps: none,
        useSessions: select => select({ phase: 'ready' }), useConnectionState: select => select('connected'), useDesktopUpdate: select => select({})
      }))
  }
  const account = () => {
    const buttons = document.querySelectorAll('.dshAccountTrigger')
    expect(buttons).toHaveLength(1)
    expect(buttons[0].closest('[data-workspace-account-slot]')).not.toBeNull()
    return buttons[0]
  }
  const checkSettings = async () => {
    const dialogs = document.querySelectorAll('[role=dialog][data-dsh-settings-section=general]')
    expect(dialogs).toHaveLength(1)
    await click(dialogs[0].querySelector('[data-dsh-settings-close]'))
    expect(document.querySelector('[role=dialog]')).toBeNull()
  }
  const openFromFooter = async () => {
    await click(account())
    await click([...document.querySelectorAll('[role=menuitem]')].find(item => item.textContent === '设置'))
    await checkSettings()
  }
  await f.mount(Shell, { path: '/chat' })
  await openFromFooter()
  let leaveTeam
  await act(async () => {
    leaveTeam = core.register({ name: 'settings.launcher', priority: -100 }, HostSettingsActions)
    await f.mount(Shell, { path: '/multi-agent-chat' })
  })
  expect(document.body.dataset.dshWorkspaceNative).toBe('agents')
  expect(team.openOnboarding).toBeTypeOf('function')
  for (const density of ['compact', 'expanded']) {
    if (density === 'expanded') await click(document.querySelector('[data-workspace-sidebar-toggle]'))
    expect(account().closest('[data-workspace-account-slot]').dataset.workspaceAccountSlot).toBe(density)
    await openFromFooter()
    await act(async () => team.openSettings())
    await checkSettings()
  }
  await act(async () => { leaveTeam(); await f.mount(Shell, { path: '/chat' }) })
  expect(team.openSettings).toBeUndefined()
  await openFromFooter()
})

it('matches the expanded account menu to its trigger without shrinking the collapsed menu', async () => {
  const f = await fixture()
  await f.render('settings.launcher', { wide: true })
  await click(document.querySelector('.dshAccountTrigger'))
  expect(document.querySelector('[role=menu]').classList.contains('dshAccountMenuWide')).toBe(true)
  const css = document.querySelector('[data-plugin-css="dsh-desktop-settings"]').textContent
  expect(css).toContain('anchor-name:--dsh-desktop-account-trigger')
  expect(css).toContain('.dshAccountMenuWide{position-anchor:--dsh-desktop-account-trigger;box-sizing:border-box;width:anchor-size(width);min-width:0;max-width:none;left:anchor(left)!important}')
  await f.render('settings.launcher', { wide: false })
  expect(document.querySelector('[role=menu]').classList.contains('dshAccountMenuWide')).toBe(false)
})

it.each(['zh', 'en'])('shows one account launcher with five ordered actions and preserves the Settings command (%s)', async language => {
  const f = await fixture(language)
  const openSettings = vi.fn()
  expect(f.registrations.some(row => row.options.id === 'desktop-messages')).toBe(false)
  expect(f.registrations.some(row => row.options.name === 'sidebar.footer.action')).toBe(false)
  await f.render('settings.launcher', { wide: true, openSettings, settingsOpen: false })
  expect(document.querySelector('.dshAccountTriggerCopy').textContent).toBe('张三')
  expect(document.querySelector('.dshAccountTriggerCopy small')).toBeNull()
  expect(document.querySelector('[role=menu]')).toBeNull()
  await click(document.querySelector('.dshAccountTrigger'))
  const labels = language === 'zh'
    ? ['设置', '账号设置', '消息', '连接手机', '退出登录']
    : ['Settings', 'Account settings', 'Messages', 'Connect phone', 'Log out']
  expect([...document.querySelectorAll('[role=menuitem]')].map(node => node.textContent)).toEqual(labels)
  await click(menuItem(labels[0]))
  expect(openSettings).toHaveBeenCalledOnce()
  expect(document.querySelector('[role=menu]')).toBeNull()
  await f.render('settings.launcher', { wide: false, openSettings, settingsOpen: false })
  expect(document.querySelector('.dshAccountTriggerCopy')).toBeNull()
  expect(document.querySelector('.dshAccountTrigger').getAttribute('aria-label')).toContain('张三')
})

it.each(['zh', 'en'])('opens the enterprise account page from the menu (%s)', async language => {
  const f = await fixture(language)
  const openSettings = vi.fn(), navigate = vi.fn()
  window.addEventListener('dsh-desktop:open-settings-section', navigate)
  await f.render('settings.launcher', { wide: true, openSettings, settingsOpen: false })
  await click(document.querySelector('.dshAccountTrigger'))
  await click(menuItem(language === 'zh' ? '账号设置' : 'Account settings'))
  expect(openSettings).toHaveBeenCalledOnce()
  expect(navigate.mock.calls.at(-1)[0].detail.id).toBe('enterprise-account')
  expect(document.querySelector('[role=menu]')).toBeNull()
})

it.each([true, false])('does not steal focus when startup sign-in closes inactive settings (wide=%s)', async wide => {
  const f = await fixture()
  await f.render('settings.launcher', { wide })
  const composer = document.createElement('textarea')
  document.body.appendChild(composer)
  composer.focus()
  const trigger = document.querySelector('.dshAccountTrigger')
  const focus = vi.spyOn(trigger, 'focus')
  await act(async () => window.dispatchEvent(new window.CustomEvent('dsh-desktop:close-settings')))
  expect(focus).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(composer)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(document.querySelector('[role=dialog]')).toBeNull()
})

it('opens approvals outside Settings and releases the document surface when dismissed', async () => {
  const f = await fixture()
  const openSettings = vi.fn(), visibility = vi.fn(), surface = vi.fn()
  window.addEventListener('dsh-desktop:approvals-visibility', visibility)
  window.addEventListener('dsh-desktop:settings-surface', surface)
  await f.render('settings.launcher', { wide: true, openSettings })
  await click(document.querySelector('.dshAccountTrigger'))
  await click(menuItem('消息'))
  expect(openSettings).not.toHaveBeenCalled()
  expect(document.querySelector('[role=dialog]').getAttribute('aria-label')).toBe('消息')
  expect(visibility.mock.calls.at(-1)[0].detail.open).toBe(true)
  expect(surface.mock.calls.at(-1)[0].detail.section).toBe('my-tasks')
  const rail = [...document.querySelectorAll('[data-dsh-approvals-nav] button')]
  expect(rail.map(cell => cell.textContent)).toEqual(['我的审批', '我的申请', '通知'])
  const title = document.querySelector('.dshApprovalsTitle')
  expect(title.textContent).toBe('我的审批')
  expect(rail[0].getAttribute('aria-current')).toBe('true')
  await click(rail[1])
  expect(title.textContent).toBe('我的申请')
  expect(surface.mock.calls.at(-1)[0].detail.section).toBe('my-requests')
  expect(rail[1].getAttribute('aria-current')).toBe('true')
  expect(rail[0].getAttribute('aria-current')).toBeNull()
  await act(async () => window.dispatchEvent(new window.CustomEvent('dsh-desktop:settings-focus', { detail: { section: 'my-requests', direction: 'previous' } })))
  expect(document.activeElement).toBe(rail[1])
  await act(async () => rail[1].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })))
  const notificationSurface = surface.mock.calls.at(-1)[0].detail
  expect(title.textContent).toBe('通知')
  expect(notificationSurface.section).toBe('notifications')
  expect(notificationSurface.element).toBe(document.querySelector('[data-dsh-approvals-content] .dshSettingsRemote'))
  expect(document.activeElement).toBe(rail[2])
  await act(async () => window.dispatchEvent(new window.CustomEvent('dsh-desktop:settings-focus', { detail: { section: 'notifications', direction: 'next' } })))
  expect(document.activeElement).toBe(document.querySelector('[data-dsh-approvals-close]'))
  await click(document.querySelector('[data-dsh-approvals-close]'))
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(visibility.mock.calls.at(-1)[0].detail.open).toBe(false)
  expect(surface.mock.calls.at(-1)[0].detail.close).toBe(true)
  expect(document.activeElement).toBe(document.querySelector('.dshAccountTrigger'))
  await click(document.querySelector('.dshAccountTrigger'))
  await click(menuItem('消息'))
  await act(async () => window.dispatchEvent(new window.CustomEvent('dsh-desktop:close-settings')))
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(document.activeElement).toBe(document.querySelector('.dshAccountTrigger'))
})

it.each(['animationend', 'animationcancel'])('publishes the message surface when the entrance emits %s', async eventName => {
  const f = await fixture()
  const surface = vi.fn()
  const state = { connected: true, settingsProtocolVersion: 1 }
  let resolveState
  window.dshEnterpriseChat.state = () => new Promise(resolve => { resolveState = resolve })
  window.addEventListener('dsh-desktop:settings-surface', surface)
  await f.render('settings.launcher', { wide: true })
  await click(document.querySelector('.dshAccountTrigger'))
  await click(menuItem('消息'))
  const dialog = document.querySelector('.dshApprovalsDialog')
  const entrance = { animationName: 'dshSettingsEnter', playState: 'running' }
  dialog.getAnimations = () => [entrance]
  await act(async () => resolveState(state))
  expect(surface).not.toHaveBeenCalled()
  entrance.playState = eventName === 'animationend' ? 'finished' : 'idle'
  const event = new window.Event(eventName, { bubbles: true })
  Object.defineProperty(event, 'animationName', { value: entrance.animationName })
  dialog.querySelector('.dshSettingsRemote').dispatchEvent(event)
  expect(surface).not.toHaveBeenCalled()
  dialog.dispatchEvent(event)
  expect(surface).toHaveBeenCalledOnce()
  expect(surface.mock.calls[0][0].detail.section).toBe('my-tasks')
})

it('withdraws the native message surface before the closing animation removes the modal', async () => {
  const f = await fixture()
  const surface = vi.fn(), visibility = vi.fn()
  window.matchMedia = () => ({ matches: true })
  window.addEventListener('dsh-desktop:settings-surface', surface)
  window.addEventListener('dsh-desktop:approvals-visibility', visibility)
  await f.render('settings.launcher', { wide: true })
  await click(document.querySelector('.dshAccountTrigger'))
  await click(menuItem('消息'))
  vi.useFakeTimers()
  try {
    await click(document.querySelector('[data-dsh-approvals-close]'))
    expect(document.querySelector('.dshSettingsExiting [data-dsh-approvals]').hasAttribute('inert')).toBe(true)
    expect(surface.mock.calls.at(-1)[0].detail.close).toBe(true)
    expect(visibility.mock.calls.at(-1)[0].detail.open).toBe(true)
    await act(async () => vi.advanceTimersByTime(300))
    expect(document.querySelector('.dshApprovalsDialog')).toBeNull()
    expect(visibility.mock.calls.at(-1)[0].detail.open).toBe(false)
    expect(document.activeElement).toBe(document.querySelector('.dshAccountTrigger'))
  } finally {
    vi.useRealTimers()
  }
})

it.each([
  ['zh', '消息', '正在加载...'],
  ['en', 'Messages', 'Loading...']
])('shows one spinner above the shared loading label in each message section (%s)', async (language, messagesLabel, loadingLabel) => {
  const f = await fixture(language)
  await f.render('settings.launcher', { wide: true })
  await click(document.querySelector('.dshAccountTrigger'))
  await click(menuItem(messagesLabel))
  const content = document.querySelector('[data-dsh-approvals-content]')
  const buttons = [...document.querySelectorAll('[data-dsh-approvals-nav] button')]
  expect(buttons).toHaveLength(3)
  for (const button of buttons) {
    await click(button)
    const status = content.querySelector('[role=status]')
    expect(status.children).toHaveLength(2)
    expect(status.firstElementChild.getAttribute('data-state')).toBe('ongoing')
    expect(status.firstElementChild.getAttribute('width')).toBe('32')
    expect(status.lastElementChild.textContent).toBe(loadingLabel)
  }

  const state = { connected: true, settingsProtocolVersion: 1, settingsSection: 'notifications' }
  await act(async () => f.update({ ...state, phase: 'error' }))
  expect(content.querySelector('[data-state=ongoing]')).toBeNull()
  await click(content.querySelector('[role=alert] button'))
  expect(window.dshEnterpriseChat.retry).toHaveBeenCalledOnce()
  expect(content.querySelector('[data-state=ongoing]')).not.toBeNull()

  await act(async () => f.update({ ...state, phase: 'ready', settingsReady: true }))
  expect(content.querySelector('[role=status]')).toBeNull()
})

it('uses native phone pairing and keeps a failed action retryable', async () => {
  const f = await fixture()
  await f.render('settings.launcher', { wide: true })
  await click(document.querySelector('.dshAccountTrigger'))
  window.dshDesktop.openPhonePairing.mockRejectedValueOnce(new Error('Pairing unavailable'))
  await click(menuItem('连接手机'))
  expect(document.querySelector('[role=alert]').textContent).toContain('操作未完成')
  expect(menuItem('连接手机').disabled).toBe(false)
  expect(document.querySelector('.dshAccountTrigger').textContent).toContain('张三')
  await click(menuItem('连接手机'))
  expect(window.dshDesktop.openPhonePairing).toHaveBeenCalledTimes(2)
  expect(document.querySelector('[role=menu]')).toBeNull()
})

it('offers sign-in while signed out and keeps device settings and phone pairing available', async () => {
  const f = await fixture('zh', 1, false)
  const openSettings = vi.fn(), navigate = vi.fn()
  window.addEventListener('dsh-desktop:open-settings-section', navigate)
  await f.render('settings.launcher', { wide: true, openSettings })
  // The sidebar entry only shows the identity, without a secondary account-type label.
  expect(document.querySelector('.dshAccountTriggerCopy').textContent).toBe('未登录')
  await click(document.querySelector('.dshAccountTrigger'))
  expect(menuItem('设置').disabled).toBe(false)
  expect(menuItem('连接手机').disabled).toBe(false)
  expect(menuItem('消息').disabled).toBe(true)
  expect(menuItem('账号设置')).toBeUndefined()
  expect(menuItem('退出登录')).toBeUndefined()
  expect(document.querySelector('.dshAccountMenuIdentity').textContent).toBe('未登录登录后可使用企业功能')
  await click(menuItem('登录企业账号'))
  expect(openSettings).toHaveBeenCalledOnce()
  expect(navigate.mock.calls.at(-1)[0].detail.id).toBe('enterprise-account')
})

const confirmButton = () => document.querySelector('[data-dsh-logout-confirm]')

it('confirms logout before it runs and leaves the account signed in when cancelled', async () => {
  const f = await fixture()
  const visibility = vi.fn()
  window.addEventListener('dsh-desktop:account-dialog-visibility', visibility)
  await f.render('settings.launcher', { wide: true })
  await click(document.querySelector('.dshAccountTrigger'))
  await click(menuItem('退出登录'))
  expect(document.querySelector('[role=menu]')).toBeNull()
  const dialog = document.querySelector('[role=dialog]')
  expect(dialog.getAttribute('aria-label')).toBe('退出登录')
  expect(dialog.textContent).toContain('退出后需要重新登录企业账号')
  expect(visibility.mock.calls.at(-1)[0].detail.open).toBe(true)
  expect(f.request.mock.calls.some(([path]) => path === '/api/enterprise.logout')).toBe(false)
  await click([...dialog.querySelectorAll('button')].find(node => node.textContent === '取消'))
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(visibility.mock.calls.at(-1)[0].detail.open).toBe(false)
  expect(document.activeElement).toBe(document.querySelector('.dshAccountTrigger'))
  expect(document.querySelector('.dshAccountTrigger').textContent).toContain('张三')
  expect(f.request.mock.calls.some(([path]) => path === '/api/enterprise.logout')).toBe(false)
})

it('retains the signed-in account after logout fails and discards profile reads completed after successful logout', async () => {
  const f = await fixture()
  await f.render('settings.launcher', { wide: true })
  await click(document.querySelector('.dshAccountTrigger'))
  await click(menuItem('退出登录'))
  f.request.mockRejectedValueOnce(new Error('Logout failed'))
  await click(confirmButton())
  expect(document.querySelector('[role=dialog] [role=alert]').textContent).toContain('退出登录未完成')
  expect(confirmButton().disabled).toBe(false)
  expect(document.querySelector('.dshAccountTrigger').textContent).toContain('张三')
  // Begin a slow profile refresh while the dialog is closed, then log out.
  await click([...document.querySelectorAll('[role=dialog] button')].find(node => node.textContent === '取消'))
  let finishRead
  f.request.mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve }))
  await click(document.querySelector('.dshAccountTrigger'))
  await click(menuItem('退出登录'))
  let finishLogout
  f.request.mockImplementationOnce(() => new Promise(resolve => { finishLogout = resolve }))
  await click(confirmButton())
  expect(confirmButton().disabled).toBe(true)
  expect(document.body.textContent).toContain('正在退出登录')
  f.setAccount({ connected: false })
  await act(async () => finishLogout({ ok: true, json: async () => ({ connected: false }) }))
  await act(async () => finishRead({ ok: true, json: async () => ({ connected: true, user: { display_name: '旧账号' } }) }))
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(document.querySelector('.dshAccountTrigger').textContent).toContain('未登录')
  expect(document.querySelector('.dshAccountTrigger').textContent).not.toContain('旧账号')
})

it('shows the account avatar when available and falls back to the app logo', async () => {
  const f = await fixture()
  await f.render('settings.launcher', { wide: true })
  const image = () => document.querySelector('.dshAccountTrigger .dshAccountAvatar img')
  const logo = '/dsh-desktop-logo-light.png'
  const first = 'https://example.test/avatar-one.png'
  const second = 'https://example.test/avatar-two.png'
  expect(image().getAttribute('src')).toBe(logo)
  const setAvatar = async (avatarUrl) => {
    f.setAccount(avatarUrl ? { connected: true, user: { display_name: '张三', avatar_url: avatarUrl } } : { connected: false })
    await act(async () => window.dispatchEvent(new window.CustomEvent('dsh-desktop:enterprise-account-changed')))
  }
  await setAvatar(first)
  expect(image().getAttribute('src')).toBe(first)
  await act(async () => image().dispatchEvent(new window.Event('error')))
  expect(image().getAttribute('src')).toBe(logo)
  await setAvatar(second)
  expect(image().getAttribute('src')).toBe(second)
  await setAvatar(undefined)
  expect(image().getAttribute('src')).toBe(logo)
})

it('loads the enterprise profile photo when the workspace account has no login avatar', async () => {
  const f = await fixture()
  const profilePhoto = 'https://example.test/employee-avatar.png'
  window.dshEnterpriseChat.profile = vi.fn(async () => ({ avatar: profilePhoto }))
  const seat = document.body.appendChild(document.createElement('div'))
  seat.dataset.workspaceAccountSlot = 'expanded'
  await f.render('settings.workspace.account', { wide: false })
  const image = () => seat.querySelector('.dshAccountTrigger .dshAccountAvatar img')
  expect(image().getAttribute('src')).toBe(profilePhoto)
  const triggerImage = image()
  const menuImage = () => seat.querySelector('.dshAccountMenuIdentity .dshAccountAvatar img')
  for (let index = 0; index < 3; index++) {
    await click(seat.querySelector('.dshAccountTrigger'))
    expect(menuImage().getAttribute('src')).toBe(profilePhoto)
    expect(image()).toBe(triggerImage)
    await click(seat.querySelector('.dshAccountTrigger'))
    expect(image()).toBe(triggerImage)
  }
  expect(window.dshEnterpriseChat.profile).toHaveBeenCalledOnce()
  await click(seat.querySelector('.dshAccountTrigger'))
  await act(async () => menuImage().dispatchEvent(new window.Event('error')))
  const fallback = image()
  expect(fallback.getAttribute('src')).toBe('/dsh-desktop-logo-light.png')
  await click(seat.querySelector('.dshAccountTrigger'))
  await click(seat.querySelector('.dshAccountTrigger'))
  expect(image()).toBe(fallback)
  expect(menuImage().getAttribute('src')).toBe('/dsh-desktop-logo-light.png')
})

it('discards a previous profile response and tries the login avatar before the default logo', async () => {
  const f = await fixture()
  const previous = Promise.withResolvers()
  const profileAvatar = 'https://example.test/current-profile.png'
  const loginAvatar = 'https://example.test/current-login.png'
  window.dshEnterpriseChat.profile = vi.fn()
    .mockReturnValueOnce(previous.promise)
    .mockResolvedValue({ avatar: profileAvatar })
  await f.render('settings.launcher', { wide: true })
  expect(window.dshEnterpriseChat.profile).toHaveBeenCalledOnce()
  f.setAccount({ connected: true, user: { id: 'next-account', display_name: '李四', avatar_url: loginAvatar } })
  await act(async () => window.dispatchEvent(new window.CustomEvent('dsh-desktop:enterprise-account-changed')))
  await act(async () => previous.resolve({ avatar: 'https://example.test/previous-avatar.png' }))
  const image = () => document.querySelector('.dshAccountTrigger .dshAccountAvatar img')
  expect(image().getAttribute('src')).toBe(profileAvatar)
  await act(async () => image().dispatchEvent(new window.Event('error')))
  expect(image().getAttribute('src')).toBe(loginAvatar)
  await act(async () => image().dispatchEvent(new window.Event('error')))
  expect(image().getAttribute('src')).toBe('/dsh-desktop-logo-light.png')
})

it('shows reported approvals on the account entry and the approvals action', async () => {
  const f = await fixture()
  await f.render('settings.launcher', { wide: true })
  expect(document.querySelector('.dshAccountBadge')).toBeNull()
  await act(async () => f.update({ connected: true, phase: 'ready', settingsProtocolVersion: 1, navigation: { entries: [], homeLabel: '', approvals: { pending: 7 } } }))
  expect(document.querySelector('.dshAccountAvatarWrap > .dshAccountBadge').textContent).toBe('7')
  expect(document.querySelector('.dshAccountTrigger').getAttribute('aria-label')).toContain('待处理审批 7')
  await click(document.querySelector('.dshAccountTrigger'))
  expect(document.querySelector('.dshAccountMenuRow').textContent).toBe('消息7')
  await act(async () => f.update({ connected: true, phase: 'ready', settingsProtocolVersion: 1, navigation: { entries: [], homeLabel: '', approvals: { pending: 120 } } }))
  expect(document.querySelector('.dshAccountMenuRow .dshAccountBadge').textContent).toBe('99+')
  // A host that stops reporting the backlog, or a signed-out account, clears the badge.
  await act(async () => f.update({ connected: true, phase: 'ready', settingsProtocolVersion: 1, navigation: { entries: [], homeLabel: '' } }))
  expect(document.querySelector('.dshAccountBadge')).toBeNull()
})

it('retries the failed account read and the failed action from the menu', async () => {
  const f = await fixture()
  await f.render('settings.launcher', { wide: true })
  window.dshDesktop.openPhonePairing.mockRejectedValueOnce(new Error('Pairing unavailable'))
  await click(document.querySelector('.dshAccountTrigger'))
  await click(menuItem('连接手机'))
  expect(document.querySelector('.dshAccountMenuError').textContent).toContain('操作未完成')
  await click(menuItem('重试'))
  expect(window.dshDesktop.openPhonePairing).toHaveBeenCalledTimes(2)
  expect(document.querySelector('[role=menu]')).toBeNull()
  // A failed profile read offers the same row and re-reads the account.
  await click(document.querySelector('.dshAccountTrigger'))
  f.request.mockRejectedValueOnce(new Error('Account unavailable'))
  await act(async () => window.dispatchEvent(new window.CustomEvent('dsh-desktop:enterprise-account-changed')))
  expect(document.querySelector('.dshAccountMenuError').textContent).toContain('暂时无法读取账号')
  const reads = f.request.mock.calls.filter(([path]) => path === '/api/enterprise.state').length
  await click(menuItem('重试'))
  expect(f.request.mock.calls.filter(([path]) => path === '/api/enterprise.state').length).toBeGreaterThan(reads)
  expect(document.querySelector('.dshAccountMenuError')).toBeNull()
})


it.each([[12057, '1.21万'], [100000000, '1亿'], [230000000, '2.3亿']])('formats daily Token usage %s as %s', async (count, expected) => {
  const f = await fixture('zh')
  const totals = { total_tokens: count, input_tokens: count, output_tokens: 0, message_count: 3, missing_usage_count: 0 }
  window.dshEnterpriseChat.usage = vi.fn(async () => usageData({ totals, storage: null, points: [{ ...totals, start_at: '2026-10-22T00:00:00+08:00', end_at: '2026-10-23T00:00:00+08:00' }] }))
  const entry = f.registrations.find(row => row.options.id === 'desktop-usage')
  await f.mount(entry.Component, entry.options.inject())
  const day = document.querySelector('.dshUsageHeatmap [data-state="observed"]')
  await act(async () => day.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true })))
  expect(document.querySelector('[role=tooltip]').textContent).toContain(new Intl.NumberFormat('zh-CN').format(count))
  expect(document.querySelector('[data-usage-metric="累计词元"] .dshUsageTileValue').textContent).toBe(expected)
})

it('retries an errored Chat session through the host usage operation', async () => {
  const f = await fixture()
  window.dshEnterpriseChat.state = async () => ({ connected: true, phase: 'error', epoch: 3 })
  const totals = { total_tokens: 12, input_tokens: 10, output_tokens: 2, message_count: 1, missing_usage_count: 0 }
  const usage = vi.fn().mockRejectedValueOnce(new Error('session exchange failed')).mockResolvedValue(usageData({ totals, points: [], storage: null }))
  window.dshEnterpriseChat.usage = usage
  const entry = f.registrations.find(row => row.options.id === 'desktop-usage')
  await f.mount(entry.Component, entry.options.inject())
  expect(usage).toHaveBeenCalledTimes(1)
  await click(document.querySelector('.dshSettingsStatus button'))
  expect(usage).toHaveBeenCalledTimes(2)
  expect(document.querySelector('[role=alert]')).toBeNull()
  expect(document.querySelector('[data-usage-identity]')).not.toBeNull()
})

it('loads after the same account epoch becomes ready and coalesces repeated ready events', async () => {
  const f = await fixture()
  window.dshEnterpriseChat.state = async () => ({ connected: true, phase: 'error', epoch: 3 })
  const totals = { total_tokens: 0, input_tokens: 0, output_tokens: 0, message_count: 0, missing_usage_count: 0 }
  const usage = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(usageData({ totals, points: [], storage: null }))
  window.dshEnterpriseChat.usage = usage
  const entry = f.registrations.find(row => row.options.id === 'desktop-usage')
  await f.mount(entry.Component, entry.options.inject())
  await act(async () => { f.update({ connected: true, phase: 'ready', epoch: 3 }); f.update({ connected: true, phase: 'ready', epoch: 3 }) })
  expect(usage).toHaveBeenCalledTimes(2)
  expect(document.querySelector('[role=alert]')).toBeNull()
})

it.each(['summary', 'storage'])('keeps the successful section visible when %s fails and retries both', async failed => {
  const f = await fixture()
  const totals = { total_tokens: 12, input_tokens: 10, output_tokens: 2, message_count: 1, missing_usage_count: 0 }
  const complete = usageData({ totals, points: [], storage: { used: 0.05, limit: 1 } })
  const usage = vi.fn().mockResolvedValueOnce({ ...complete, [failed]: { status: 'error' } }).mockResolvedValue(complete)
  window.dshEnterpriseChat.usage = usage
  const entry = f.registrations.find(row => row.options.id === 'desktop-usage')
  await f.mount(entry.Component, entry.options.inject())
  expect(document.querySelector(failed === 'storage' ? '[data-usage-identity]' : '.dshUsageStorage')).not.toBeNull()
  expect(document.querySelector('[role=alert]').textContent).toContain(failed === 'storage' ? '存储空间加载失败' : '用量统计加载失败')
  await click(document.querySelector('[role=alert] button'))
  expect(document.querySelector('[role=alert]')).toBeNull()
  expect(document.querySelector('.dshUsageStorage')).not.toBeNull()
  expect(document.querySelector('[data-usage-identity]')).not.toBeNull()
})

it('keeps a session failure bounded while the host publishes a new error epoch', async () => {
  const f = await fixture()
  window.dshEnterpriseChat.state = async () => ({ connected: true, phase: 'error', epoch: 3 })
  const usage = vi.fn(async () => { f.update({ connected: true, phase: 'error', epoch: 4 }); throw new Error('offline') })
  window.dshEnterpriseChat.usage = usage
  const entry = f.registrations.find(row => row.options.id === 'desktop-usage')
  await f.mount(entry.Component, entry.options.inject())
  expect(usage).toHaveBeenCalledTimes(1)
  expect(document.querySelector('[role=alert]')).not.toBeNull()
})
