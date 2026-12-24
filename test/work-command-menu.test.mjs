// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { runInThisContext } from 'node:vm'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import * as jsx from 'react/jsx-runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const source = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-commands/lib/client.js', 'utf8')
const nop = () => null
const primitivesStub = {
  MenuSurface: React.forwardRef((props, ref) => React.createElement('div', { ...props, ref })),
  MenuGroup: ({ label, children }) => React.createElement('div', { role: 'group', 'aria-label': label }, children),
  observeStickyMenuGroups() {},
  useAnchoredMaxHeight: (_, cap) => cap,
  isMobileDevice: () => false,
  rankByName: (rows, query) => rows.filter(row => row.name.includes(query)),
  IconCompactOutlineRegular: nop,
  IconDownloadOutlineRegular: nop,
  IconGoalOutlineRegular: nop,
  IconPaperPlaneOutlineRegular: nop,
  IconPlanOutlineRegular: nop,
  PermissionIconFullAccessRegular: nop,
  IconCheckOutlineRegular: nop,
  RiskConfirmation: nop
}
const storeStub = {
  createSnapshotStore(initial) {
    let snapshot = initial
    const listeners = new Set()
    return {
      getSnapshot: () => snapshot,
      subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
      set(value) { snapshot = value; listeners.forEach(fn => fn()) }
    }
  }
}
const modules = {
  react: React,
  'react/jsx-runtime': jsx,
  '@deepseek-ai/cordis': { Service: class {} },
  '@deepseek-ai/dsh-client-store': storeStub,
  '@deepseek-ai/dsh-client-ui-primitives': primitivesStub,
  '@deepseek-ai/dsh-client-ui-primitives/client': primitivesStub,
  '@deepseek-ai/dsh-client-ui-slots/client': {}
}
let loaded
const previousLoader = window.__ModuleLoader__
window.__ModuleLoader__ = { load({ factory }) { loaded = factory(id => modules[id] ?? {}) } }
try {
  runInThisContext(source.replace(
    'return module.exports}})',
    'return Object.assign({}, module.exports, { PopupSelectView })}})'
  ))
} finally {
  if (previousLoader === undefined) delete window.__ModuleLoader__
  else window.__ModuleLoader__ = previousLoader
}
const { CommandUiRuntime, PopupSelectController, PopupSelectView } = loaded

describe('Work command menus', () => {
  beforeEach(() => {
    document.body.dataset.dshWorkspaceScene = 'chat'
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  })

  afterEach(() => {
    delete document.body.dataset.dshWorkspaceScene
    vi.unstubAllGlobals()
  })

  it('matches web composer typography without shrinking other workspace menus', () => {
    const style = document.head.appendChild(document.createElement('style'))
    const host = document.body.appendChild(document.createElement('div'))
    try {
      style.textContent = ['workspace-chrome', 'work-conversation'].map(name =>
        readFileSync(`packages/dtt-desktop-ui/workspace/static/${name}.css`, 'utf8')).join('\n')
      host.innerHTML = `
        <div data-trigger-menu="/">
          <div role="presentation">添加</div>
          <div role="listbox"><button role="option">
            <span aria-hidden="true"><svg></svg></span><span>目标</span>
            <span data-trigger-detail="alias">goal</span>
            <span data-trigger-detail="description">设置或查看长期任务目标</span>
          </button></div>
        </div>
        <div data-dsh-command-popup>
          <input aria-label="Search commands">
          <div role="listbox"><button role="option">
            <span>Word</span><span data-dsh-command-detail>Create a document</span>
          </button></div>
        </div>
        <div class="dshWorkspacePopup"><button class="dshWorkspacePopupRow">Settings</button></div>`
      for (const row of host.querySelectorAll('[role=option]')) {
        expect(getComputedStyle(row).fontSize).toBe('13px')
        expect(getComputedStyle(row).fontWeight).toBe('400')
        expect(getComputedStyle(row).lineHeight).toBe('20px')
      }
      expect(getComputedStyle(host.querySelector('[role=presentation]')).fontSize).toBe('13px')
      expect(getComputedStyle(host.querySelector('[role=presentation]')).fontWeight).toBe('400')
      expect(getComputedStyle(host.querySelector('input')).fontSize).toBe('13px')
      for (const detail of host.querySelectorAll('[data-trigger-detail], [data-dsh-command-detail]')) {
        expect(getComputedStyle(detail).fontSize).toBe('12px')
        expect(getComputedStyle(detail).fontWeight).toBe('400')
      }
      for (const icon of host.querySelectorAll('[aria-hidden=true], svg')) {
        expect(getComputedStyle(icon).width).toBe('16px')
        expect(getComputedStyle(icon).height).toBe('16px')
      }
      expect(getComputedStyle(host.querySelector('.dshWorkspacePopupRow')).fontSize).toBe('14px')
    } finally {
      style.remove()
      host.remove()
    }
  })

  it('omits the footer controls from command candidates only in Work', async () => {
    const runtime = Object.create(CommandUiRuntime.prototype)
    runtime.directory = { ensureReady: async () => [{ name: 'permission' }, { name: 'compact' }] }
    runtime.live = { contributions: new Map(['model', 'skills', 'model-help'].map(name =>
      [name, { name, available: () => true }]
    )) }
    runtime.t = key => key
    const candidates = async query => (await runtime.candidates(
      { sessionId: 'fixture' }, { position: 'leading', query }
    )).map(candidate => candidate.name)

    expect(await candidates('')).toEqual(['compact', 'skills', 'model-help'])
    expect(await candidates('permission')).toEqual([])
    expect(await candidates('model')).toEqual(['model-help'])
    delete document.body.dataset.dshWorkspaceScene
    expect(await candidates('')).toEqual(['compact', 'permission', 'model', 'skills', 'model-help'])
    expect(await candidates('model')).toEqual(['model', 'model-help'])
  })

  it('puts the Bot reference-chat row first in the Add section', async () => {
    delete document.body.dataset.dshWorkspaceScene
    const runtime = Object.create(CommandUiRuntime.prototype)
    runtime.directory = { ensureReady: async () => [{ name: 'goal' }, { name: 'compact' }] }
    runtime.live = {
      contributions: new Map(['file', 'model-help', 'reference-chat'].map(name =>
        [name, { name, available: () => true }]
      ))
    }
    runtime.t = key => key

    const rows = await runtime.candidates(
      { sessionId: 'fixture' }, { position: 'leading', query: '' }
    )
    expect(rows.map(row => row.name)).toEqual([
      'reference-chat', 'file', 'goal', 'compact', 'model-help'
    ])
    expect(rows.slice(0, 3).map(row => row.section)).toEqual([
      'section.add', 'section.add', 'section.add'
    ])
  })

  it('applies a per-session filter before contributions and execution', async () => {
    delete document.body.dataset.dshWorkspaceScene
    const runtime = Object.create(CommandUiRuntime.prototype)
    runtime.directory = {
      ensureReady: async () => [{ name: 'permission' }],
      resolve: () => ({ name: 'permission', input: {}, handler: () => {} })
    }
    runtime.t = key => key
    runtime.ctx = { logger: { warn: vi.fn() } }
    const run = vi.fn()
    runtime.live = {
      contributions: new Map([[
        'model',
        { name: 'model', available: () => true, ui: { kind: 'action', run } },
      ]]),
      decorations: new Map(),
      filters: new Set([(session, name) => {
        if (session.sessionId === 'broken' && name === 'model') throw new Error('filter failed')
        return !(session.sessionId === 'bot' && (name === 'model' || name === 'permission'))
      }]),
    }
    runtime.invoke = vi.fn()

    const visible = async session => (await runtime.candidates(
      session, { position: 'leading', query: '' }
    )).map(candidate => candidate.name)
    expect(await visible({ sessionId: 'bot' })).toEqual([])
    expect(await visible({ sessionId: 'broken' })).toEqual(['permission'])
    expect(await visible({ sessionId: 'other' })).toEqual(['permission', 'model'])

    expect(runtime.dispatch({
      candidate: { name: 'model' }, session: { sessionId: 'bot' }, span: {},
    })).toBe('handled')
    expect(runtime.invoke).not.toHaveBeenCalled()
    expect(await runtime.matchEnter(
      { sessionId: 'bot' }, '/model', new AbortController().signal, { attachments: 0 }
    )).toBe('handled')
    expect(runtime.invoke).not.toHaveBeenCalled()
    expect(runtime.claimOf({ sessionId: 'bot' }, '/permission')).toBeUndefined()

    runtime.dispatch({
      candidate: { name: 'model' }, session: { sessionId: 'other' }, span: {},
    })
    expect(runtime.invoke).toHaveBeenCalledTimes(1)
    expect(runtime.claimOf({ sessionId: 'other' }, '/permission')).toMatchObject({ name: 'permission' })
  })

  it('resolves localized aliases before applying a filter', async () => {
    delete document.body.dataset.dshWorkspaceScene
    const runtime = Object.create(CommandUiRuntime.prototype)
    const descriptors = {
      permission: { name: 'permission', input: {} },
      plan: { name: 'plan', input: {} },
      compact: { name: 'compact' },
      model: { name: 'model', input: {} },
    }
    const aliases = { 权限: 'permission', 计划: 'plan', 压缩: 'compact' }
    runtime.directory = {
      ensureReady: async () => Object.values(descriptors),
      resolve: (_sessionId, name) => descriptors[aliases[name] ?? name],
    }
    runtime.t = key => key
    runtime.scopeFor = () => undefined
    runtime.ctx = {
      logger: { warn: vi.fn() },
      events: { dispatch: () => [] },
      remote: { commands: { execute: vi.fn(async () => ({ ok: true, value: { result: { kind: 'success' } } })) } },
    }
    runtime.live = {
      contributions: new Map(),
      decorations: new Map(),
      filters: new Set([(session, name) => (
        session.sessionId !== 'bot' || !['permission', 'plan', 'compact'].includes(name)
      )]),
    }
    const bot = { sessionId: 'bot' }
    const other = { sessionId: 'other' }
    const signal = new AbortController().signal
    const envelope = { attachments: 0 }

    expect(runtime.claimOf(bot, '/权限')).toBeUndefined()
    expect(runtime.claimOf(bot, '/计划')).toBeUndefined()
    expect(runtime.matchSpace(bot, '/权限')).toBeUndefined()
    expect(await runtime.matchEnter(bot, '/权限', signal, envelope)).toBe('handled')
    expect(await runtime.matchEnter(bot, '/计划 value', signal, envelope)).toBe('handled')
    expect(await runtime.matchEnter(bot, '/压缩', signal, envelope)).toBe('handled')
    expect(runtime.dispatch({
      candidate: { name: '权限' }, session: bot, span: {},
    })).toBe('handled')
    await expect(runtime.execute(bot, '/权限')).rejects.toThrow(/not available/)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(runtime.ctx.remote.commands.execute).not.toHaveBeenCalled()

    expect(runtime.claimOf(other, '/权限')).toMatchObject({ name: 'permission' })
    expect(await runtime.matchEnter(other, '/权限', signal, envelope)).toMatchObject({
      claim: { name: 'permission' },
    })
    expect(await runtime.matchEnter(other, '/压缩', signal, envelope)).toBe('handled')
    await vi.waitFor(() => expect(runtime.ctx.remote.commands.execute).toHaveBeenCalledWith(
      'other', '/compact', []
    ))
  })

  it('re-checks a filter when a popup settles', async () => {
    const consume = vi.fn(() => true)
    const focusComposer = vi.fn()
    const onSelect = vi.fn()
    let admitted = true
    const popup = new PopupSelectController({
      consume,
      focusComposer,
      admit: () => admitted,
    })
    popup.open('model', {
      options: async () => [{ id: 'one', label: 'One' }],
      onSelect,
    }, { sessionId: 'bot' }, { via: 'menu', span: {} })
    await vi.waitFor(() => expect(popup.state.getSnapshot().status).toBe('ready'))
    admitted = false
    await popup.select(0)
    expect(onSelect).not.toHaveBeenCalled()
    expect(consume).not.toHaveBeenCalled()
    expect(popup.state.getSnapshot().open).toBe(false)
    expect(focusComposer).toHaveBeenCalled()
    popup.dispose()
  })

  it('registers every filter independently and fails closed on non-boolean results', () => {
    const runtime = Object.create(CommandUiRuntime.prototype)
    const disposers = []
    runtime.live = { filters: new Set() }
    runtime.ctx = {
      logger: { warn: vi.fn() },
      effect(factory) {
        const dispose = factory()
        disposers.push(dispose)
        return dispose
      },
    }
    const filter = () => false
    const disposeFirst = runtime.registerFilter(filter)
    const disposeSecond = runtime.registerFilter(filter)
    expect(runtime.live.filters.size).toBe(2)
    expect(runtime.allowed({ sessionId: 'bot' }, 'model')).toBe(false)
    disposeFirst()
    expect(runtime.live.filters.size).toBe(1)
    expect(runtime.allowed({ sessionId: 'bot' }, 'model')).toBe(false)
    disposeSecond()
    expect(runtime.allowed({ sessionId: 'bot' }, 'model')).toBe(true)

    expect(() => runtime.registerFilter(null)).toThrow(/must be a function/)
    expect(() => runtime.registerFilter(() => true, { onBlocked: 'nope' })).toThrow(/onBlocked/)
    for (const value of [undefined, 0, null, Promise.resolve(false)]) {
      const isolated = Object.create(CommandUiRuntime.prototype)
      isolated.live = { filters: new Set([() => value]) }
      isolated.ctx = { logger: { warn: vi.fn() } }
      expect(isolated.allowed({ sessionId: 'bot' }, 'model')).toBe(false)
    }
    const throwing = Object.create(CommandUiRuntime.prototype)
    throwing.live = { filters: new Set([() => { throw new Error('filter failed') }]) }
    throwing.ctx = { logger: { warn: vi.fn() } }
    expect(throwing.allowed({ sessionId: 'bot' }, 'model')).toBe(false)
  })

  it('advertises the complete filter contract and notifies only user-initiated refusals', async () => {
    delete document.body.dataset.dshWorkspaceScene
    const runtime = Object.create(CommandUiRuntime.prototype)
    runtime.directory = {
      ensureReady: async () => [{ name: 'permission' }, { name: 'compact' }],
      resolve: (_sessionId, name) => (
        name === 'permission' || name === '权限' ? { name: 'permission', input: {} } : undefined
      )
    }
    runtime.t = key => key
    runtime.ctx = {
      logger: { warn: vi.fn() },
      effect(factory) {
        return factory()
      },
    }
    const onBlocked = vi.fn()
    runtime.live = { contributions: new Map(), decorations: new Map(), filters: new Set() }
    runtime.registerFilter(
      (session, name) => session.sessionId !== 'bot' || name !== 'permission',
      { onBlocked },
    )
    expect(runtime.commandFilterContract).toBe(1)

    const bot = { sessionId: 'bot' }
    const names = (await runtime.candidates(bot, { position: 'leading', query: '' }))
      .map(candidate => candidate.name)
    expect(names).toEqual(['compact'])
    expect(onBlocked).not.toHaveBeenCalled()

    expect(runtime.claimOf(bot, '/permission')).toBeUndefined()
    expect(onBlocked).toHaveBeenCalledTimes(1)
    expect(onBlocked).toHaveBeenLastCalledWith(bot, 'permission')
    expect(await runtime.matchEnter(
      bot, '/permission', new AbortController().signal, { attachments: 0 }
    )).toBe('handled')
    expect(onBlocked).toHaveBeenCalledTimes(2)
    expect(await runtime.matchEnter(
      bot, '/权限', new AbortController().signal, { attachments: 0 }
    )).toBe('handled')
    expect(onBlocked).toHaveBeenCalledTimes(3)
    expect(onBlocked).toHaveBeenLastCalledWith(bot, 'permission')
  })

  it('keeps a filter refusal notice from breaking command execution', async () => {
    delete document.body.dataset.dshWorkspaceScene
    const runtime = Object.create(CommandUiRuntime.prototype)
    runtime.directory = { ensureReady: async () => [{ name: 'permission' }] }
    runtime.t = key => key
    runtime.ctx = {
      logger: { warn: vi.fn() },
      effect(factory) {
        return factory()
      },
    }
    runtime.live = { contributions: new Map(), decorations: new Map(), filters: new Set() }
    runtime.registerFilter(() => false, {
      onBlocked() { throw new Error('notice failed') },
    })
    expect(runtime.claimOf({ sessionId: 'bot' }, '/permission')).toBeUndefined()
    expect(runtime.ctx.logger.warn).toHaveBeenCalled()
  })

  it('does not consult a filtered contribution availability or labels', async () => {
    delete document.body.dataset.dshWorkspaceScene
    const runtime = Object.create(CommandUiRuntime.prototype)
    const available = vi.fn(() => { throw new Error('filtered contribution was probed') })
    runtime.directory = { ensureReady: async () => [{ name: 'permission' }, { name: 'model' }] }
    runtime.t = key => key
    runtime.live = {
      contributions: new Map([['model', {
        name: 'model',
        available,
        label: () => 'Model',
        ui: { kind: 'action', run() {} },
      }]]),
      decorations: new Map(),
      filters: new Set([(session, name) => name !== 'model']),
    }
    const names = (await runtime.candidates(
      { sessionId: 'bot' }, { position: 'leading', query: '' }
    )).map(candidate => candidate.name)
    expect(names).toEqual(['permission'])
    expect(available).not.toHaveBeenCalled()
  })

  it('renders the same searchable submenu shell for skills and other commands', async () => {
    const scrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
    const host = document.body.appendChild(document.createElement('div'))
    const composer = host.appendChild(document.createElement('textarea'))
    const mount = host.appendChild(document.createElement('div'))
    const root = createRoot(mount)
    const consume = vi.fn(() => true)
    const select = vi.fn()
    const popup = new PopupSelectController({ consume, focusComposer: () => composer.focus() })
    const badgeIcon = props => React.createElement('svg', { ...props, 'data-skill-badge': '' })
    const options = [
      { id: 'word', label: 'Word', detail: 'Create a document', badgeIcon },
      { id: 'ppt', label: 'PPT', detail: 'Create a slideshow' }
    ]
    const context = { sessionId: 'fixture' }
    const spec = { options: async () => options, onSelect: select.mockResolvedValue(undefined) }
    const segment = { via: 'menu' }
    const open = command => act(async () => popup.open(command, spec, context, segment))
    const press = (target, key) => act(async () => target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key })))
    try {
      await act(async () => root.render(React.createElement(PopupSelectView, { popup, t: key => key })))
      await open('skills')
      const surface = mount.querySelector('[data-dsh-command-popup]')
      const search = surface.querySelector('input')
      expect(document.activeElement).toBe(search)
      expect(surface.querySelector('[data-skill-badge]').getAttribute('aria-hidden')).toBe('true')
      expect([...surface.querySelectorAll('[role=option]')].map(row => row.title))
        .toEqual(['Word\nCreate a document', 'PPT\nCreate a slideshow'])
      expect([...surface.querySelectorAll('[data-dsh-command-detail]')].map(detail => detail.textContent))
        .toEqual(['Create a document', 'Create a slideshow'])
      await act(async () => popup.setSearch('slide'))
      expect(search.value).toBe('slide')
      expect(surface.querySelectorAll('[role=option]')).toHaveLength(1)
      await press(search, 'Enter')
      expect(select).toHaveBeenCalledWith(options[1], context)
      expect(consume).toHaveBeenCalledWith(segment)
      expect(mount.querySelector('[data-dsh-command-popup]')).toBeNull()
      expect(document.activeElement).toBe(composer)

      await open('other')
      const nextSearch = mount.querySelector('[data-dsh-command-popup] input')
      await press(nextSearch, 'Escape')
      expect(mount.querySelector('[data-dsh-command-popup]')).toBeNull()
      expect(document.activeElement).toBe(composer)
      expect(select).toHaveBeenCalledTimes(1)
    } finally {
      await act(async () => root.unmount())
      popup.dispose()
      host.remove()
      if (scrollIntoView) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', scrollIntoView)
      else delete HTMLElement.prototype.scrollIntoView
    }
  })
})
