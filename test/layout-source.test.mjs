// @vitest-environment jsdom
import React, { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AppFrame } from '../packages/dsh-client-ui-source/ui-layout/src/client/AppFrame'

let container, root, layout, mounts, unmounts, sidebar, props
const h = React.createElement
function WorkProbe() {
  useEffect(() => { mounts++; return () => { unmounts++ } }, [])
  return h('article', { 'data-work-probe': '' }, 'Work content')
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  mounts = 0
  unmounts = 0
  layout = { sidebar: 280, rightbar: 320, viewportWidth: 1280, narrowExpanded: false,
    rightbarShown: true, rightbarTrack: true, rightbarFullscreen: false, rightbarInstant: false }
  props = { useStore: selector => selector({ layoutInfo: layout }),
    useSessions: selector => selector({ byId: {} }), usePanelInfo: selector => selector({ activePanelId: null }),
    actions: { setViewportWidth: vi.fn(), setSidebar: vi.fn(), setRightbar: vi.fn() }, t: key => key }
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})
it.each([true, false])('keeps Work and the rightbar handle mounted once with Desktop content slot=%s', async desktop => {
  const renderSlot = (name, values, options) => {
    if (name === 'main') return h(WorkProbe)
    if (name === 'sidebar') { sidebar = values; return h('aside', { 'data-sidebar-probe': '' }) }
    if (name === 'desktop.mode.content') return desktop
      ? h('section', { 'data-desktop-content-probe': '' }, values.work, values.resizeHandle)
      : options.fallback
    return null
  }
  const render = () => act(async () => root.render(h(AppFrame, { ...props, renderSlot })))
  await render()
  expect(container.querySelectorAll('[data-work-probe]')).toHaveLength(1)
  expect(container.querySelectorAll('[data-side=rightbar]')).toHaveLength(1)
  expect(mounts).toBe(1)
  expect(sidebar).toMatchObject({ collapsed: false, width: 280 })
  layout = { ...layout, viewportWidth: 920, rightbarShown: false, rightbarTrack: false }
  await render()
  expect(container.querySelectorAll('[data-work-probe]')).toHaveLength(1)
  expect(container.querySelectorAll('[data-side=rightbar]')).toHaveLength(0)
  expect(sidebar.collapsed).toBe(true)
  expect(mounts).toBe(1)
  expect(unmounts).toBe(0)
})
