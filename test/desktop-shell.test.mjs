// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createDesktopNavigation } from '../packages/dsh-desktop-client-ui/workspace/static/desktop-shell/desktop-navigation.js'
import { createDesktopTitlebar } from '../packages/dsh-desktop-client-ui/workspace/static/desktop-shell/desktop-titlebar.js'
import { createDesktopContent } from '../packages/dsh-desktop-client-ui/workspace/static/desktop-shell/desktop-content.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, host
const Icon = () => null
beforeEach(() => { host = document.body.appendChild(document.createElement('div')); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

it('renders independent navigation with owner actions and the current light/dark product artwork', async () => {
  const Navigation = createDesktopNavigation(React, { Icon })
  const navigate = vi.fn(), openRemote = vi.fn(), openPlugin = vi.fn()
  const props = { compact: true, directoryId: 'shell-directory', t: key => key, navigate, openRemote,
    destinations: [
      { id: 'chat', kind: 'local', route: '/chat', label: 'Chat' },
      { id: 'plugins', kind: 'panel', route: '/plugins', label: 'Plugins', open: openPlugin },
      { id: 'knowledge', kind: 'remote', route: '/knowledge', moduleId: 'knowledge', label: 'Knowledge' }
    ], activeId: 'plugins', railRef: React.createRef(), navRef: React.createRef() }
  await act(async () => root.render(React.createElement(Navigation, props)))
  expect(props.navRef.current.hasAttribute('inert')).toBe(true)
  expect(props.railRef.current.hasAttribute('inert')).toBe(false)
  expect(props.railRef.current.querySelector('.dshWorkspaceNavMarkLight').getAttribute('alt')).toBe('TanTan-AI')
  expect(props.railRef.current.querySelector('.dshWorkspaceNavMarkDark').getAttribute('src')).toBe('/desktop-workspace/luokui-ai-logo-dark.png')
  const account = host.querySelector('[data-workspace-account-slot]')
  await act(async () => {
    for (const path of ['/chat', '/plugins', '/knowledge']) props.railRef.current.querySelector(`[data-workspace-route="${path}"]`).click()
  })
  expect(navigate).toHaveBeenCalledWith('/chat')
  expect(openPlugin).toHaveBeenCalledOnce()
  expect(openRemote).toHaveBeenCalledWith('knowledge')
  await act(async () => root.render(React.createElement(Navigation, { ...props, compact: false })))
  expect(host.querySelector('[data-workspace-account-slot]')).toBe(account)
  expect(account.dataset.workspaceAccountSlot).toBe('expanded')
  expect(host.querySelectorAll('#dsh-workspace-safe-mode-seat')).toHaveLength(1)
  expect(host.querySelector('#dsh-workspace-safe-mode-seat').parentElement).toBe(props.navRef.current)
})

it('preserves titlebar contribution nodes and callbacks across route changes', async () => {
  const Titlebar = createDesktopTitlebar(React, { Icon })
  const toggle = vi.fn(), navigate = vi.fn()
  const props = { headerRef: React.createRef(), toggleRef: React.createRef(), scene: 'chat', compact: true,
    directoryId: 'shell-directory', path: '/chat', navigate, sessionToolbar: true, toggle, t: key => key }
  await act(async () => root.render(React.createElement(Titlebar, props)))
  const actions = host.querySelector('[data-workspace-actions-slot]')
  const right = host.querySelector('[data-workspace-right-sidebar-slot]')
  const contributed = actions.appendChild(document.createElement('button'))
  const activate = vi.fn()
  contributed.onclick = activate
  await act(async () => root.render(React.createElement(Titlebar, { ...props, path: '/templates/dashboard', scene: 'page', sessionToolbar: false })))
  expect(host.querySelector('[data-workspace-actions-slot]')).toBe(actions)
  expect(host.querySelector('[data-workspace-right-sidebar-slot]')).toBe(right)
  expect(host.querySelector('[data-workspace-session-toolbar]')).toBeNull()
  expect(props.headerRef.current).toBe(host.querySelector('header'))
  await act(async () => { props.toggleRef.current.click(); contributed.click(); host.querySelector('button[aria-label="templates"]').click() })
  expect(toggle).toHaveBeenCalledOnce()
  expect(activate).toHaveBeenCalledOnce()
  expect(navigate).toHaveBeenCalledWith('/templates')
})

it('retains one Work tree and its draft while chat, remote and workspace contents change', async () => {
  const Content = createDesktopContent(React)
  const mounted = vi.fn(), unmounted = vi.fn()
  function Work() {
    React.useEffect(() => { mounted(); return unmounted }, [])
    return React.createElement('textarea', { defaultValue: 'draft' })
  }
  const workSeat = React.createRef(), chatSeat = React.createRef(), remoteSeat = React.createRef()
  const props = { workSeat, workLabel: 'Work', workVisible: true, rightbarWidth: 320,
    work: React.createElement(Work), resizeHandle: React.createElement('button', { 'data-resize': '' }),
    chat: { seat: chatSeat, label: 'Chat', visible: false, children: 'Loading' } }
  await act(async () => root.render(React.createElement(Content, props)))
  const draft = host.querySelector('textarea')
  draft.value = 'kept draft'
  for (const patch of [
    { workVisible: false, chat: { ...props.chat, visible: true } },
    { workVisible: false, remote: { seat: remoteSeat, id: 'knowledge', label: 'Knowledge', showNavigationToggle: true } },
    { workVisible: false, workspace: React.createElement('main', null, 'Components') },
    { workVisible: true }
  ]) {
    await act(async () => root.render(React.createElement(Content, { ...props, ...patch })))
    expect(host.querySelector('textarea')).toBe(draft)
    expect(draft.value).toBe('kept draft')
    expect(host.querySelectorAll('#dsh-panel-work')).toHaveLength(1)
    expect(host.querySelectorAll('[data-resize]')).toHaveLength(1)
    expect(chatSeat.current).toBe(host.querySelector('#dsh-panel-chat'))
  }
  expect(workSeat.current.style.getPropertyValue('--dsh-work-rightbar-width')).toBe('320px')
  expect(mounted).toHaveBeenCalledOnce()
  expect(unmounted).not.toHaveBeenCalled()
})
