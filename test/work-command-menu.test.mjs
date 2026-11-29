// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import * as jsx from 'react/jsx-runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const source = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-commands/lib/client.js', 'utf8')
const regions = ['locales', 'resolution', 'option-groups', 'popup', 'presentation', 'service', 'PopupSelectView'].map(name => {
  const prefix = `//#region lib/types/client/${name}.js`
  const start = source.indexOf(prefix)
  const end = source.indexOf('//#endregion', start)
  if (start < 0 || end < 0) throw new Error(`Missing commands runtime region: ${name}`)
  return source.slice(start, end)
})

const { CommandUiRuntime, PopupSelectController, PopupSelectView } = runInNewContext(
  `${regions.join('\n')}\n({ CommandUiRuntime, PopupSelectController, PopupSelectView })`, {
    document, Node, AbortController,
    react: React,
    react_jsx_runtime: jsx,
    _deepseek_ai_cordis: { Service: class {} },
    _deepseek_ai_dsh_client_store: {
      createSnapshotStore(initial) {
        let snapshot = initial
        const listeners = new Set()
        return {
          getSnapshot: () => snapshot,
          subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
          set(value) { snapshot = value; listeners.forEach(fn => fn()) }
        }
      }
    },
    _deepseek_ai_dsh_client_ui_primitives: {
      MenuSurface: React.forwardRef((props, ref) => React.createElement('div', { ...props, ref })),
      observeStickyMenuGroups() {},
      useAnchoredMaxHeight: (_, cap) => cap,
      rankByName: (rows, query) => rows.filter(row => row.name.includes(query))
    },
    PopupSelectView_module_css_default: new Proxy({}, { get: (_, key) => String(key) }),
    clsx: (...values) => values.filter(Boolean).join(' ')
  }
)

describe('Work command menus', () => {
  beforeEach(() => {
    document.body.dataset.dshWorkspaceScene = 'chat'
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  })

  afterEach(() => {
    delete document.body.dataset.dshWorkspaceScene
    vi.unstubAllGlobals()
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
