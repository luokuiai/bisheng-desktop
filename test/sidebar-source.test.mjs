// @vitest-environment jsdom
import React, { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SidebarRoot } from '../packages/dsh-client-ui-source/ui-sidebar/src/client/SidebarRoot'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Tooltip: ({ children }) => children, ShortcutKeys: () => null,
  FishLogo: () => null, IconNewChatOutlineMedium: () => null,
  IconNewChatOutlineRegular: () => null, IconPanelLeftOutlineRegular: () => null,
  isDarwinDesktop: () => false,
}))
const h = React.createElement
let container, root, props, slots
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  document.documentElement.setAttribute('data-windows-titlebar', '')
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  slots = {}
  props = { collapsed: false, width: 280, startSession: vi.fn(), toggleSidebar: vi.fn(), selectPanel: vi.fn(),
    usePanels: selector => selector([{ id: 'test-panel', label: 'Test panel' }]),
    useShortcuts: selector => selector([]), usePanelInfo: selector => selector({ activePanelId: 'test-panel' }),
    t: key => key, renderSlot: (name, values, options) => { slots[name] = values; return options?.fallback ?? null } }
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  document.documentElement.removeAttribute('data-windows-titlebar')
  vi.unstubAllGlobals()
})
const render = () => act(async () => root.render(h(SidebarRoot, props)))
it('preserves native panel, new-session and collapse callbacks with accessible current state', async () => {
  await render()
  const panel = container.querySelector('[data-navigation-id="test-panel"]')
  expect(panel.getAttribute('aria-current')).toBe('page')
  await act(async () => { panel.click(); container.querySelector('[aria-label="session.new.label"]').click(); container.querySelector('[data-dsh-sidebar-toggle]').click() })
  expect(props.selectPanel).toHaveBeenCalledWith('test-panel')
  expect(props.startSession).toHaveBeenCalledTimes(1)
  expect(props.toggleSidebar).toHaveBeenCalledTimes(1)
})
it('passes rail state and only expands the sidebar when requested while collapsed', async () => {
  await render()
  slots['sidebar.workspaces'].expandSidebar()
  expect(props.toggleSidebar).not.toHaveBeenCalled()
  props.collapsed = true
  await render()
  expect(container.querySelector('[data-dsh-sidebar-root]').getAttribute('data-dsh-sidebar-wide')).toBe('false')
  expect(slots['sidebar.workspaces'].wide).toBe(false)
  slots['sidebar.workspaces'].expandSidebar()
  expect(props.toggleSidebar).toHaveBeenCalledTimes(1)
  slots['sidebar.content'].renderWorkspaces()
  expect(slots['sidebar.workspaces']).toMatchObject({ wide: true, desktopSearch: true })
})
it('lets Desktop own content without duplicating stateful default contributions', async () => {
  let mounts = 0, unmounts = 0
  function Probe() { useEffect(() => { mounts++; return () => { unmounts++ } }, []); return h('span', { 'data-sidebar-probe': '' }) }
  const fallback = props.renderSlot
  props.renderSlot = (name, values, options) => name === 'sidebar.content'
    ? values.renderContent(h(Probe)) : fallback(name, values, options)
  await render()
  props.collapsed = true
  await render()
  expect(container.querySelectorAll('[data-dsh-sidebar-root]')).toHaveLength(1)
  expect(container.querySelectorAll('[data-sidebar-probe]')).toHaveLength(1)
  expect(container.querySelector('[data-navigation-id]')).toBeNull()
  expect(mounts).toBe(1)
  expect(unmounts).toBe(0)
})
