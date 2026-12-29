import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' })
const globals = ['window', 'document', 'CustomEvent', 'IS_REACT_ACT_ENVIRONMENT']
const previous = globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)])
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, CustomEvent: dom.window.CustomEvent, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
}
const links = new Set()
dom.window.dshDesktopEnterprise = { onLoginLink(callback) { links.add(callback); return () => links.delete(callback) } }
const primitives = {
  Menu: ({ anchor, open, children }) => React.createElement(React.Fragment, null, anchor, open ? children : null),
  MenuItemButton: ({ children, onSelect, disabled }) => React.createElement('button', { onClick: onSelect, disabled }, children),
  Modal: ({ open, children }) => open ? React.createElement('div', null, children) : null
}
const source = await readFile(new URL('../packages/dsh-desktop-enterprise/client.js', import.meta.url), 'utf8')
let definition
dom.window.__ModuleLoader__ = { load: value => { definition = value } }
// The account surface reads display metadata from the host; drive it per case.
let accountState = { connected: false }
const requests = []
runInNewContext(source.replace('exports.apply = apply', 'exports.launcherTest = { AccountLauncher, RemoteSettings, SidebarAccountLauncher, WorkspaceAccountLauncher, DesktopUsage }; exports.apply = apply'), {
  window: dom.window, document: dom.window.document, CustomEvent: dom.window.CustomEvent, AbortController,
  fetch: async (path, init) => {
    requests.push({ path, reason: init?.body ? JSON.parse(init.body).reason : undefined })
    return Response.json(accountState)
  }
})
const { AccountLauncher, RemoteSettings, SidebarAccountLauncher, WorkspaceAccountLauncher, DesktopUsage } = definition.factory(name => {
  if (name === 'react') return React
  if (name === 'react-dom') return { createPortal }
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return primitives
  throw Error('Unexpected enterprise client import: ' + name)
}).launcherTest
const root = createRoot(dom.window.document.getElementById('root'))
const sections = [], fallback = [], close = [], focus = []
const t = key => key === 'numberLocale' ? 'en-US' : key
try {
  await act(async () => root.render(React.createElement(AccountLauncher, { wide: true, settingsOpen: false, openSettings: () => fallback.push('open'), openSettingsSection: id => sections.push(id), t })))
  assert.equal(links.size, 1)
  await act(async () => { for (const callback of links) callback('bisheng://enterprise-login') })
  // Signed-out sign-in keeps the real enterprise login section instead of the static profile page.
  assert.deepEqual(sections, ['enterprise-account'])
  assert.deepEqual(fallback, [])
  await act(async () => {
    for (const id of ['desktop-ai-access', 'desktop-about', 'unowned-section']) dom.window.dispatchEvent(new dom.window.CustomEvent('dsh-desktop:open-settings-section', { detail: { id } }))
  })
  assert.deepEqual(sections, ['enterprise-account'])
  assert.deepEqual(fallback, ['open', 'open'])
  fallback.length = 0
  await act(async () => root.render(React.createElement(AccountLauncher, { wide: false, settingsOpen: false, openSettings: () => fallback.push('fallback'), t })))
  assert.equal(links.size, 1)
  await act(async () => { for (const callback of links) callback('bisheng://enterprise-login') })
  assert.deepEqual(fallback, ['fallback'])
  await act(async () => root.render(React.createElement(RemoteSettings, { section: 'ai-access', close: () => close.push('close'), focusShell: direction => focus.push(direction), t })))
  assert.equal(links.size, 0)
  await act(async () => {
    dom.window.dispatchEvent(new dom.window.CustomEvent('dsh-desktop:close-settings'))
    for (const detail of [{ section: 'ai-access', direction: 'previous' }, { section: 'other', direction: 'next' }, { section: 'ai-access', direction: 'invalid' }, { section: 'ai-access', direction: 'next' }]) dom.window.dispatchEvent(new dom.window.CustomEvent('dsh-desktop:settings-focus', { detail }))
  })
  assert.deepEqual(close, ['close'])
  assert.deepEqual(focus, ['previous', 'next'])
  await act(async () => root.unmount())
  dom.window.dispatchEvent(new dom.window.CustomEvent('dsh-desktop:close-settings'))
  dom.window.dispatchEvent(new dom.window.CustomEvent('dsh-desktop:settings-focus', { detail: { section: 'ai-access', direction: 'next' } }))
  assert.deepEqual(close, ['close'])
  assert.deepEqual(focus, ['previous', 'next'])

  // The account circle shows the platform avatar, and falls back to one initial of the login name.
  const avatarRoot = createRoot(dom.window.document.getElementById('root'))
  const avatar = () => dom.window.document.querySelector('.dshAccountAvatar')
  const mountAvatar = async key => {
    requests.length = 0
    await act(async () => avatarRoot.render(React.createElement(AccountLauncher, { key, wide: true, settingsOpen: false, openSettings: () => {}, t })))
  }
  try {
    await mountAvatar('signed-out')
    assert.equal(avatar().dataset.avatarVariant, 'signed-out')
    assert.equal(avatar().textContent, '')
    assert.equal(avatar().querySelector('svg') !== null, true)

    accountState = { connected: true, connectionKey: 'tenant-a', user: { id: 'u1', username: 'bella', display_name: 'Bella Chen', avatar: 'https://enterprise.example/avatar.png?sig=1' } }
    await mountAvatar('with-image')
    await act(async () => avatar().closest('button').click())
    const shown = [...dom.window.document.querySelectorAll('.dshAccountAvatar')]
    assert.equal(shown.length, 2)
    for (const node of shown) {
      assert.equal(node.dataset.avatarVariant, 'image')
      assert.equal(node.querySelector('img').getAttribute('src'), 'https://enterprise.example/avatar.png?sig=1')
      assert.equal(node.textContent, '')
    }
    assert.equal(requests.some(entry => entry.path === '/api/enterprise.profile.refresh' && entry.reason === 'account'), true)

    // A failed image asks once for a fresh signature, then stays on the letter.
    // Applying that signature immediately would retry a broken image whenever the signature changes.
    accountState = { ...accountState, user: { ...accountState.user, avatar: 'https://enterprise.example/avatar.png?sig=2' } }
    requests.length = 0
    await act(async () => {
      for (const img of dom.window.document.querySelectorAll('.dshAccountAvatar img')) img.dispatchEvent(new dom.window.Event('error'))
    })
    assert.deepEqual(requests.map(entry => entry.reason), ['image'])
    for (const node of dom.window.document.querySelectorAll('.dshAccountAvatar')) {
      assert.equal(node.dataset.avatarVariant, 'initial')
      assert.equal(node.textContent, 'B')
      assert.equal(node.querySelector('img'), null)
    }
    assert.equal(dom.window.document.body.textContent.includes('Bella Chen'), true)

    accountState = { connected: true, connectionKey: 'tenant-a', user: { id: 'u1', username: 'bella', display_name: 'Bella Chen' } }
    await mountAvatar('no-image')
    assert.equal(avatar().dataset.avatarVariant, 'initial')
    assert.equal(avatar().textContent, 'B')
    assert.equal(avatar().querySelector('img'), null)
  } finally { await act(async () => avatarRoot.unmount()) }
  const launcherRoot = createRoot(dom.window.document.getElementById('root'))
  const seat = dom.window.document.createElement('div')
  const changed = () => dom.window.document.dispatchEvent(new dom.window.Event('luokui:workspace-account-slot-ready'))
  const updates = new Set()
  const subscribe = listener => { updates.add(listener); return () => updates.delete(listener) }
  dom.window.dshEnterpriseChat = {
    subscribe, state: async () => ({ connected: true }),
    profile: async () => ({ avatar: 'https://enterprise.example/profile.png' })
  }
  accountState = {
    ...accountState, user: { ...accountState.user, avatar_url: 'https://enterprise.example/login.png' },
    usage: { used: 3000000, limit: -1, source: 'live', quota_state: 'available' }
  }
  const props = { wide: true, settingsOpen: false, openSettingsSection: id => sections.push(id), t }
  const update = async revision => act(async () => {
    for (const listener of updates) listener({ connected: true, epoch: 1, accountRevision: revision })
  })
  try {
    await act(async () => launcherRoot.render(React.createElement(React.Fragment, null,
      React.createElement(SidebarAccountLauncher, props), React.createElement(WorkspaceAccountLauncher, props))))
    assert.equal(dom.window.document.querySelectorAll('.dshAccountTrigger').length, 1)
    for (const density of ['expanded', 'compact']) {
      await act(async () => {
        seat.dataset.workspaceAccountSlot = density
        dom.window.document.body.appendChild(seat)
        changed()
      })
      assert.equal(dom.window.document.querySelectorAll('.dshAccountTrigger').length, 1)
      assert.equal(seat.querySelector('.dshAccountTrigger').classList.contains('dshAccountTriggerRail'), density === 'compact')
      assert.equal(links.size, 1)
      sections.length = 0
      await act(async () => {
        for (const id of ['general', 'models', 'enterprise-account']) {
          dom.window.dispatchEvent(new dom.window.CustomEvent('dsh-desktop:open-settings-section', { detail: { id } }))
        }
      })
      assert.deepEqual(sections, ['general', 'models', 'enterprise-account'])
    }
    await act(async () => avatar().closest('button').click())
    assert.equal(dom.window.document.querySelector('.dshAccountMenuWorkspace, [data-dsh-sidebar-account-menu]')?.className.includes('dshAccountMenuProfile'), true)
    assert.equal(dom.window.document.querySelector('.dshAccountMenuCredits'), null)
    assert.equal(avatar().querySelector('img').src, 'https://enterprise.example/profile.png')
    await act(async () => avatar().querySelector('img').dispatchEvent(new dom.window.Event('error')))
    assert.equal(avatar().querySelector('img').src, accountState.user.avatar_url)
    accountState.usage.limit = null
    accountState.user.avatar = 'https://enterprise.example/saved.png'
    await update(2)
    assert.equal(avatar().querySelector('img').src, accountState.user.avatar)
    accountState.user.avatar = null
    accountState.usage.limit = 4300000
    await update(3)
    assert.equal(avatar().dataset.avatarVariant, 'initial')
    accountState.usage.source = 'unavailable'
    await update(4)
    await act(async () => { seat.remove(); changed() })
    assert.equal(dom.window.document.querySelectorAll('#root .dshAccountTrigger').length, 1)
    assert.equal(links.size, 1)
  } finally { await act(async () => launcherRoot.unmount()) }
  assert.equal(links.size, 0)
  assert.equal(updates.size, 0)
  const usageRoot = createRoot(dom.window.document.getElementById('root'))
  const stats = { total_tokens: 12, input_tokens: 9, output_tokens: 3, message_count: 2 }
  const point = { ...stats, start_at: '2026-10-22T00:00:00+08:00', end_at: '2026-10-23T00:00:00+08:00' }
  const profileComponents = {
    AiProfileCard: ({ avatar, name, stats, department, children }) => React.createElement('section', null,
      React.createElement('img', { src: avatar, alt: name }), department, stats.map(item => item.value).join(' '), children),
    TokensChartCard: ({ series }) => React.createElement('output', null, series[0].value),
    contributionCellPresentation: (_row, _column, tier) => ({ 'data-tier': tier })
  }
  const activity = () => dom.window.document.querySelector('[data-usage-activity]')
  const choose = async label => act(async () => {
    const option = [...activity().querySelectorAll('button')].find(button => button.textContent === label)
    option.click()
  })
  try {
    await act(async () => usageRoot.render(React.createElement(DesktopUsage, {
      t, identity: accountState.user, avatar: 'https://enterprise.example/card.png',
      profile: { department_name: 'QA' }, credits: 'Unlimited', creditsLabel: 'Credits',
      data: { totals: stats, points: [point] }, profileComponents
    })))
    const card = dom.window.document.querySelector('#root')
    assert.equal(card.querySelector('img').src, 'https://enterprise.example/card.png')
    assert.match(card.textContent, /QAUnlimited/)
    assert.equal(card.querySelector('[data-usage-trend] output').textContent, '12')
    assert.equal(activity().dataset.usageActivity, 'year')
    await choose('modeMonth')
    assert.equal(activity().querySelectorAll('[role=listitem]').length, 42)
    await choose('modeWeek')
    assert.equal(activity().querySelectorAll('[role=listitem]').length, 7)
    await choose('messages')
    assert.equal(activity().querySelector('.dshUsageMetricSwitch [aria-pressed=true]').textContent, 'messages')
  } finally { await act(async () => usageRoot.unmount()) }
  console.log('PASS')
} finally {
  dom.window.close()
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
}
