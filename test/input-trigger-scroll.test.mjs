// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import React, { act } from 'react'
import * as jsx from 'react/jsx-runtime'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const source = readFileSync(path.resolve('node_modules/@deepseek-ai/dsh-client-ui-input-trigger/lib/client.js'), 'utf8')
let runtime
vm.runInNewContext(source.replace('return module.exports}})', 'return { menuReduce, MenuView, InputTriggerController }}})'), {
  window: { innerHeight: window.innerHeight, visualViewport: window.visualViewport,
    addEventListener: window.addEventListener.bind(window), removeEventListener: window.removeEventListener.bind(window),
    __ModuleLoader__: { load({ factory }) { runtime = factory(name => {
    if (name === 'react') return React
    if (name === 'react/jsx-runtime') return jsx
    if (name === '@deepseek-ai/cordis') return { Service: class {} }
    if (name === '@deepseek-ai/dsh-client-store') return {
      createSnapshotStore(initial) {
        let snapshot = initial
        return { getSnapshot: () => snapshot, set: value => { snapshot = value } }
      },
    }
    if (name === '@deepseek-ai/dsh-client-ui-primitives') return {
      MenuSurface: React.forwardRef((props, ref) => React.createElement('div', { ...props, ref })),
    }
    throw new Error(`Unexpected input-trigger dependency: ${name}`)
  }) } } },
  // The menu uses the actual jsdom window for layout events, while the
  // registration queue above remains a test-local global.
  document,
  // Expose layout APIs through the same registration window below.
  getComputedStyle,
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
  Node,
  HTMLElement,
  AbortController,
})
const { menuReduce, MenuView, InputTriggerController } = runtime

it('preserves a manually opened menu across editor refocus and dismisses on toggle or draft change', async () => {
  const command = { name: 'command', candidates: async () => [{ name: 'file' }] }
  const controller = new InputTriggerController({
    sessionId: 'fixture',
    roster: { all: () => [command], sources: () => [command] }
  })
  const hit = { trigger: '/', query: '', quoted: false, position: 'leading', span: { start: 0, end: 0, draftRev: 1 } }
  try {
    controller.toggleSource('command', hit)
    await Promise.resolve()
    controller.track('', 0, { tier: 'plain' }, 1)
    expect(controller.launcher.getSnapshot()).toBe('command')
    expect(controller.menu.getSnapshot().open).toBe(true)
    controller.toggleSource('command', hit)
    expect(controller.menu.getSnapshot().open).toBe(false)
    controller.toggleSource('command', hit)
    controller.track('a', 1, { tier: 'plain' }, 2)
    expect(controller.launcher.getSnapshot()).toBeNull()
    expect(controller.menu.getSnapshot().open).toBe(false)
  } finally {
    controller.dispose()
  }
})

describe('input trigger menu scroll ownership', () => {
  let root, host, state, listeners, dispatch, scrollIntoView
  const headers = { subscribe: () => () => {}, getSnapshot: () => emptyHeaders }
  const emptyHeaders = new Map()
  beforeEach(async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    listeners = new Set()
    state = {
      open: true, hit: { trigger: '/' }, generation: 1,
      groups: [{
        source: 'command', status: 'ready',
        items: Array.from({ length: 10 }, (_, i) => ({ name: `command-${i}`, section: i < 4 ? '添加' : '指令' }))
      }],
      highlight: { source: 'command', index: 0 }
    }
    scrollIntoView = vi.fn()
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
      if (this.getAttribute('role') === 'listbox') return { top: 100, bottom: 492 }
      if (this.getAttribute('role') === 'option') {
        const index = Number(this.id.split('-').at(-1))
        const scroll = this.parentElement.scrollTop
        return { top: 123 + index * 40 - scroll, bottom: 157 + index * 40 - scroll, height: 34 }
      }
      return { top: 96, bottom: 496 }
    })
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(1000)
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView })
    dispatch = event => {
      state = menuReduce(state, event)
      listeners.forEach(fn => fn())
    }
    await act(async () => root.render(React.createElement(MenuView, {
      menu: { subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn) }, getSnapshot: () => state },
      headers, t: key => key, onDismiss() {}, onPick() {}, onCrumb() {},
      onHover: (source, index) => dispatch({ type: 'hover', source, index })
    })))
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    delete HTMLElement.prototype.scrollIntoView
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  const hoverLast = async host => act(async () => {
    host.querySelectorAll('[role=option]')[9].dispatchEvent(new MouseEvent('mousemove', { bubbles: true }))
  })

  it('opens at the top and preserves the menu height when hovering a clipped last row', async () => {
    const list = host.querySelector('[role=listbox]')
    const menu = host.querySelector('[data-trigger-menu]')
    expect(list.scrollTop).toBe(0)
    const height = menu.style.maxHeight
    await hoverLast(host)
    expect(host.querySelectorAll('[role=option]')[9].getAttribute('aria-selected')).toBe('true')
    expect(list.scrollTop).toBe(0)
    expect(menu.style.maxHeight).toBe(height)
    expect(scrollIntoView).toHaveBeenCalledTimes(0)
  })

  it('updates the overflow fade when the viewport is scrolled or the results shrink', async () => {
    const list = host.querySelector('[role=listbox]')
    const menu = host.querySelector('[data-trigger-menu]')
    Object.defineProperty(list, 'clientHeight', { value: 200 })
    Object.defineProperty(list, 'scrollHeight', { value: 340, configurable: true })
    await act(async () => list.dispatchEvent(new Event('scroll')))
    expect(menu.hasAttribute('data-overflow-below')).toBe(true)
    list.scrollTop = 140
    await act(async () => list.dispatchEvent(new Event('scroll')))
    expect(menu.hasAttribute('data-overflow-below')).toBe(false)
    list.scrollTop = 0
    await act(async () => list.dispatchEvent(new Event('scroll')))
    expect(menu.hasAttribute('data-overflow-below')).toBe(true)
    Object.defineProperty(list, 'scrollHeight', { value: 160 })
    await act(async () => dispatch({ type: 'source-settled', source: 'command', generation: 1, items: [{ name: 'replacement' }] }))
    expect(menu.hasAttribute('data-overflow-below')).toBe(false)
  })

  it('exposes complete desktop command labels and descriptions on hover', async () => {
    const previousScene = document.body.getAttribute('data-dsh-workspace-scene')
    const items = [
      { name: 'skills', label: '技能', description: '选择本次任务使用的技能' },
      { name: 'file', label: '文件' }
    ]
    try {
      document.body.dataset.dshWorkspaceScene = 'chat'
      await act(async () => dispatch({ type: 'source-settled', source: 'command', generation: 1, items }))
      expect([...host.querySelectorAll('[role=option]')].map(row => row.title))
        .toEqual(['技能\n选择本次任务使用的技能', '文件'])
      await act(async () => dispatch({ type: 'close' }))
      expect(host.querySelector('[role=option]')).toBeNull()
    } finally {
      if (previousScene === null) delete document.body.dataset.dshWorkspaceScene
      else document.body.setAttribute('data-dsh-workspace-scene', previousScene)
    }
  })

  it('preserves a manually scrolled position across pointer highlights and result refreshes', async () => {
    const list = host.querySelector('[role=listbox]')
    list.scrollTop = 12
    await hoverLast(host)
    await act(async () => dispatch({ type: 'source-settled', source: 'command', generation: 1, items: [...state.groups[0].items] }))
    expect(list.scrollTop).toBe(12)
    expect(scrollIntoView).toHaveBeenCalledTimes(0)
  })

  it('reveals an offscreen row for keyboard navigation and wraps back without scrolling ancestors', async () => {
    const list = host.querySelector('[role=listbox]')
    host.scrollTop = 41
    await act(async () => dispatch({ type: 'move', dir: -1 }))
    expect(list.scrollTop).toBe(25)
    expect(host.scrollTop).toBe(41)
    await act(async () => dispatch({ type: 'move', dir: 1 }))
    expect(list.scrollTop).toBe(23)
    expect(host.scrollTop).toBe(41)
    expect(scrollIntoView).toHaveBeenCalledTimes(0)
  })

  it('resumes keyboard reveal after a pointer highlight', async () => {
    const list = host.querySelector('[role=listbox]')
    await hoverLast(host)
    await act(async () => dispatch({ type: 'move', dir: -1 }))
    await act(async () => dispatch({ type: 'move', dir: 1 }))
    expect(list.scrollTop).toBe(25)
    expect(state.highlight.origin).toBe('keyboard')
  })

  it('reveals the first row when the animated list has a fractional layout height', async () => {
    const list = host.querySelector('[role=listbox]')
    const first = list.querySelector('[role=option]')
    await act(async () => dispatch({ type: 'move', dir: -1 }))
    list.style.height = '391.5px'
    list.scrollTop = 300
    Object.defineProperty(list, 'offsetHeight', { value: 392 })
    Object.defineProperty(list, 'getBoundingClientRect', {
      value: () => ({ top: 100, bottom: 471.925, height: 371.925 })
    })
    Object.defineProperty(first, 'getBoundingClientRect', {
      value: () => ({
        top: 100 + (23 - list.scrollTop) * 0.95,
        bottom: 100 + (57 - list.scrollTop) * 0.95,
        height: 34 * 0.95
      })
    })
    await act(async () => dispatch({ type: 'move', dir: 1 }))
    expect(list.scrollTop).toBeCloseTo(23, 6)
  })

  it('retains inert options only during the exit animation and cancels removal on reopen', async () => {
    const surface = host.querySelector('[data-trigger-menu="/"]')
    const opened = state
    const setOpen = open => act(async () => {
      state = open ? opened : { ...opened, open: false, groups: [], highlight: null }
      listeners.forEach(fn => fn())
    })
    let finish
    surface.getAnimations = () => [{
      playState: 'running',
      finished: new Promise(resolve => { finish = resolve })
    }]
    await setOpen(false)
    expect(surface.hasAttribute('data-exiting')).toBe(true)
    expect(surface.getAttribute('aria-hidden')).toBe('true')
    expect(surface.inert).toBe(true)
    expect(surface.querySelectorAll('[role=option]')).toHaveLength(10)
    await setOpen(true)
    await act(async () => finish())
    expect(host.querySelector('[data-trigger-menu="/"]')).toBe(surface)
    expect(surface.inert).toBe(false)
    expect(surface.hasAttribute('data-exiting')).toBe(false)
    await setOpen(false)
    await act(async () => finish())
    expect(host.querySelector('[data-trigger-menu]')).toBeNull()
  })

  it('removes the menu immediately when there is no exit animation', async () => {
    await act(async () => dispatch({ type: 'close' }))
    expect(host.querySelector('[data-trigger-menu]')).toBeNull()
  })
})
