// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createSessionSearchFixture } from './helpers/session-search-fixture.mjs'

const workspaceSource = await readFile(process.env.DSH_TEST_SEARCH_WORKSPACE_SOURCE || 'node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js', 'utf8')
const desktopSource = await readFile(process.env.DSH_TEST_SEARCH_DESKTOP_SOURCE || 'packages/dtt-desktop-ui/client.js', 'utf8')
const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')
let fixture
beforeEach(() => {
  vi.useFakeTimers()
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value() {} })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(async () => {
  if (fixture) await act(async () => fixture.unmount())
  fixture = undefined
  if (originalScroll) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScroll)
  else delete HTMLElement.prototype.scrollIntoView
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
async function mount(options) {
  fixture = createSessionSearchFixture(workspaceSource, desktopSource, options)
  await act(async () => fixture.mount())
  return fixture
}
async function settle() { await act(async () => vi.advanceTimersByTimeAsync(300)) }
function expectCatalog() {
  expect(fixture.host.textContent).toContain('会话 one')
  expect(fixture.host.textContent).toContain('会话 two')
}

it('opens only for a fresh search request after switching pages', async () => {
  const f = await mount()
  const input = () => f.host.querySelector('input[placeholder="search.placeholder"]')
  const expanded = () => f.host.querySelector('button[aria-label="search.sessions.aria"]').getAttribute('aria-expanded')
  await act(async () => f.requestSearch())
  expect(expanded()).toBe('true')
  expect(document.activeElement).toBe(input())
  await act(async () => f.leave())
  await act(async () => f.mount())
  expect(expanded()).toBe('false')
  expect(document.activeElement).not.toBe(input())
  await act(async () => f.requestSearch())
  expect(expanded()).toBe('true')
  expect(document.activeElement).toBe(input())
})

it('expands a narrow sidebar and focuses search on request', async () => {
  const f = await mount({ wide: false })
  const input = () => f.host.querySelector('input[placeholder="search.placeholder"]')
  expect(input()).toBeNull()
  await act(async () => f.requestSearch())
  await settle()
  expect(document.activeElement).toBe(input())
})

it.each([
  { groupBy: 'flat', shared: false },
  { groupBy: 'workspace-tree', shared: false },
  { groupBy: 'flat', shared: true },
  { groupBy: 'workspace-tree', shared: true }
])('keeps history usable through search and recovery: $groupBy, shared=$shared', async options => {
  const f = await mount(options)
  const original = JSON.stringify([f.catalog, f.cloud])
  expectCatalog()
  await act(async () => f.openSearch())
  expectCatalog()
  await act(async () => f.type('one'))
  await settle()
  expect(f.host.textContent).toContain('会话 one')
  expect(f.host.textContent).not.toContain('会话 two')
  await act(async () => f.host.querySelector('[role="treeitem"]').click())
  expect(f.opened).toEqual(['work:one'])
  expectCatalog()
  await act(async () => f.openSearch())
  await act(async () => f.type('missing'))
  await settle()
  expect(f.host.textContent).toContain(options.shared ? 'recentSearchEmpty' : 'search.noMatches')
  await act(async () => f.clear())
  expectCatalog()
  if (options.shared) {
    expect(f.host.textContent).toContain('云端会话')
    await act(async () => f.openSearch())
    await act(async () => f.type('云端'))
    await settle()
    await act(async () => f.host.querySelector('[data-history-kind="chat"]').click())
    expect(f.opened).toEqual(['work:one', 'chat:cloud'])
    await act(async () => f.escape())
    expectCatalog()
  }
  expect(JSON.stringify([f.catalog, f.cloud])).toBe(original)
})

it('clears pending search and ignores its late response without replacing history', async () => {
  let resolveSearch, signal
  const f = await mount({ searchSessions: (_, currentSignal) => {
    signal = currentSignal
    return new Promise(resolve => { resolveSearch = resolve })
  } })
  await act(async () => f.openSearch())
  await act(async () => f.type('missing'))
  await settle()
  expect(f.host.querySelector('[aria-label="search.pending"]')).toBeTruthy()
  await act(async () => f.clear())
  expect(signal.aborted).toBe(true)
  await act(async () => resolveSearch({ items: [], hasMore: false }))
  expectCatalog()
  expect(f.host.textContent).toContain('云端会话')
})

it('keeps local matches and restores history after a remote search error', async () => {
  const f = await mount({ searchSessions: async () => { throw new Error('Search unavailable') } })
  await act(async () => f.openSearch())
  await act(async () => f.type('one'))
  await settle()
  expect(f.host.textContent).toContain('会话 one')
  await act(async () => f.escape())
  expectCatalog()
})

it.each([false, true])('renders one empty search notice with shared=%s', async shared => {
  const f = await mount({ shared })
  await act(async () => f.openSearch())
  await act(async () => f.type('missing'))
  await settle()
  const text = f.host.textContent
  expect((text.match(/recentSearchEmpty|search.noMatches/g) || [])).toHaveLength(1)
  expect(text).toContain(shared ? 'recentSearchEmpty' : 'search.noMatches')
})

it('shows a cloud-only match without a local empty notice', async () => {
  const f = await mount()
  await act(async () => f.openSearch())
  await act(async () => f.type('云端'))
  await settle()
  expect(f.host.querySelectorAll('[data-history-kind=chat]')).toHaveLength(1)
  expect(f.host.textContent).not.toMatch(/recentSearchEmpty|search.noMatches/)
})

it('waits for the local search response before showing the merged empty state', async () => {
  let resolveSearch
  const f = await mount({ searchSessions: () => new Promise(resolve => { resolveSearch = resolve }) })
  await act(async () => f.openSearch())
  await act(async () => f.type('missing'))
  await settle()
  expect(f.host.querySelector('[aria-label="search.pending"]')).toBeTruthy()
  expect(f.host.textContent).not.toMatch(/recentSearchEmpty|search.noMatches/)
  await act(async () => resolveSearch({ items: [], hasMore: false }))
  expect(f.host.textContent.match(/recentSearchEmpty|search.noMatches/g)).toHaveLength(1)
})

it('waits for the initial cloud history before deciding the shared result is empty', async () => {
  const f = await mount()
  await act(async () => f.updateCloud({ items: [], page: 0, historyPhase: 'loading' }))
  await act(async () => f.openSearch())
  await act(async () => f.type('云端'))
  await settle()
  expect(f.host.textContent).toContain('historyLoading')
  expect(f.host.textContent).not.toMatch(/recentSearchEmpty|search.noMatches/)
  await act(async () => f.updateCloud({ items: [], page: 1, historyPhase: 'ready' }))
  expect(f.host.textContent.match(/recentSearchEmpty|search.noMatches/g)).toHaveLength(1)
})

it('shows one retry for the failed history request without suggesting the history is empty', async () => {
  const f = await mount()
  const refresh = vi.fn()
  f.navigation.refreshHistory = refresh
  await act(async () => f.updateCloud({ mode: 'chat', historyPhase: 'error', historyRetryMore: true, hasMore: true }))
  const actions = () => [...f.host.querySelectorAll('button.dshHistoryNotice')]
  expect(actions()).toHaveLength(1)
  await act(async () => actions()[0].click())
  expect(refresh).toHaveBeenCalledWith(true)
  await act(async () => f.updateCloud({ items: [], historyRetryMore: false, hasMore: false }))
  await act(async () => f.openSearch())
  await act(async () => f.type('云端'))
  await settle()
  expect(f.host.textContent).not.toContain('recentSearchEmpty')
  await act(async () => actions()[0].click())
  expect(refresh).toHaveBeenLastCalledWith(false)
})

it('keeps archived-only search empty when only cloud titles match', async () => {
  const f = await mount({ archivedOnly: true })
  await act(async () => f.openSearch())
  await act(async () => f.type('云端'))
  await settle()
  expect(f.host.querySelectorAll('[data-history-kind=chat]')).toHaveLength(0)
  expect(f.host.textContent.match(/recentSearchEmpty|search.noMatches/g)).toHaveLength(1)
})

it('lists newly added, empty and draft-only workspaces alongside the current workspace', async () => {
  const f = createSessionSearchFixture(workspaceSource, desktopSource, {
    workspacePath: '/chat',
    groupBy: 'workspace-tree',
    groupExpansion: { current: true, draft: true, empty: true, archived: true },
    archivedSessionIds: ['two'],
    workspaceItems: [
      { workspaceId: 'current', title: 'Current workspace', path: '/fixture/current', sessionIds: ['one'] },
      { workspaceId: 'draft', title: 'Draft workspace', path: '/fixture/draft', sessionIds: ['draft-session'] },
      { workspaceId: 'empty', title: 'Empty workspace', path: '/fixture/empty', sessionIds: [] },
      { workspaceId: 'archived', title: 'Archived workspace', path: '/fixture/archived', sessionIds: ['two'] }
    ]
  })
  fixture = f
  f.catalog.byId.one.blank = true
  f.catalog.byId.one.retainedBy.mainView = 1
  f.catalog.ids.push('draft-session')
  f.catalog.byId['draft-session'] = { id: 'draft-session', blank: true, retainedBy: {}, updatedAt: 1 }
  await act(async () => f.mount())
  const workspaceRows = () => [...f.host.querySelectorAll('[data-row-key^="workspace:"]')].map(row => row.dataset.rowKey)
  expect(workspaceRows()).toEqual(['workspace:current', 'workspace:draft', 'workspace:empty', 'workspace:archived'])
  expect(f.host.querySelector('[data-row-key="session:one"]')).toBeTruthy()
  expect(f.host.querySelector('[data-row-key="session:draft-session"]')).toBeNull()
  await act(async () => f.addWorkspace({ workspaceId: 'added', title: 'Added workspace', path: '/fixture/added', sessionIds: [] }))
  expect(workspaceRows()).toEqual(['workspace:current', 'workspace:draft', 'workspace:empty', 'workspace:archived', 'workspace:added'])
  await act(async () => f.setArchivedOnly(true))
  expect(workspaceRows()).toEqual(['workspace:archived'])
  expect(f.host.querySelector('[data-row-key="session:two"]')).toBeTruthy()
})

it('keeps explicit workspace and session visibility filters independent', async () => {
  const f = await mount({
    groupBy: 'workspace-tree',
    groupExpansion: { visible: true, hidden: true },
    isSessionVisible: id => id !== 'one',
    isWorkspaceVisible: id => id !== 'hidden',
    workspaceItems: [
      { workspaceId: 'visible', title: 'Visible workspace', path: '/fixture/visible', sessionIds: ['one', 'two'] },
      { workspaceId: 'hidden', title: 'Hidden workspace', path: '/fixture/hidden', sessionIds: [] }
    ]
  })
  expect(f.host.querySelector('[data-row-key="workspace:visible"]')).toBeTruthy()
  expect(f.host.querySelector('[data-row-key="workspace:hidden"]')).toBeNull()
  expect(f.host.querySelector('[data-row-key="session:one"]')).toBeNull()
  expect(f.host.querySelector('[data-row-key="session:two"]')).toBeTruthy()
})

it('hides a verified Bot workspace in classic grouped history and includes it in AI conversation', async () => {
  const dedicated = 'local-team-workspace'
  const ordinary = 'user-workspace'
  let workspaceId = dedicated
  const listeners = new Set()
  const entry = { inject: () => ({
    hooks: {
      surface: { getSnapshot: () => ({ mode: 'agent' }), subscribe: () => () => {} },
      roster: { getSnapshot: () => ({ workspaceId }), subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) } }
    },
    actions: { setSurface: () => {} }
  }) }
  const fetchWorkspace = vi.fn(async () => Response.json({ workspaceId: dedicated }))
  vi.stubGlobal('fetch', fetchWorkspace)
  vi.stubGlobal('dshDesktop', { restartHarness: () => {} })
  const f = await mount({
    groupBy: 'workspace-tree', groupExpansion: { [dedicated]: true, [ordinary]: true },
    botNavigation: { snapshot: () => entry, subscribe: () => () => {} },
    workspaceItems: [
      { workspaceId: dedicated, title: 'Renamed team', path: '/fixture/bot/workspace', sessionIds: ['one'] },
      { workspaceId: ordinary, title: 'Nested user project', path: '/fixture/bot/workspace/child', sessionIds: ['two'] }
    ]
  })
  const catalogBefore = JSON.stringify(f.workspaces)
  expect(fetchWorkspace).toHaveBeenCalledWith('/api/desktop-ds-bot-workspace', expect.objectContaining({ cache: 'no-store' }))
  expect(f.host.textContent).not.toMatch(/Renamed team|会话 one/)
  expect(f.host.textContent).toMatch(/Nested user project/)
  expect(f.host.textContent).toContain('会话 two')
  await act(async () => f.openSearch())
  await act(async () => f.type('one'))
  await settle()
  expect(f.host.textContent).toContain('会话 one')
  await act(async () => f.escape())
  await act(async () => f.setGrouping('flat'))
  expectCatalog()
  await act(async () => f.setGrouping('workspace-tree'))
  expect(f.host.textContent).not.toContain('Renamed team')
  await act(async () => f.updateCloud({ workspacePath: '/chat' }))
  expect(f.host.textContent).toContain('Renamed team')
  expect(f.host.textContent).toContain('Nested user project')
  await act(async () => f.updateCloud({ workspacePath: undefined }))
  expect(f.host.textContent).not.toContain('Renamed team')

  await act(async () => { workspaceId = ordinary; listeners.forEach(fn => fn()) })
  expect(f.host.textContent).toContain('Renamed team')
  expect(f.host.textContent).toContain('Nested user project')
  fetchWorkspace.mockResolvedValueOnce(Response.json({ workspaceId: null }, { status: 500 }))
  await act(async () => { workspaceId = dedicated; listeners.forEach(fn => fn()) })
  expect(f.host.textContent).toContain('Renamed team')
  expect(JSON.stringify(f.workspaces)).toBe(catalogBefore)
})

it.each(['workspace-tree', 'flat'])('skips fallback row construction and keeps AnimatedRows keys deduplicated when shared collection is active (%s)', async groupBy => {
  const realJsx = await import('react/jsx-runtime')
  const realReact = await import('react')
  let sessionNodeElements = 0
  let sharedRenders = 0
  let latestRowKeys = []
  const wrap = fn => (type, props, key) => {
    if (typeof type === 'function' && type.name === 'SessionNodeItem') sessionNodeElements += 1
    if (Array.isArray(props?.rowKeys)) latestRowKeys = [...props.rowKeys]
    return fn(type, props, key)
  }
  let WrappedShared
  const wrapCreateElement = (type, props, ...children) => {
    if (typeof type === 'function' && type.name === 'SharedCollection') {
      const Original = type
      WrappedShared ||= propsArg => {
        sharedRenders += 1
        return Original(propsArg)
      }
      type = WrappedShared
    }
    return realReact.default.createElement(type, props, ...children)
  }
  const f = createSessionSearchFixture(workspaceSource, desktopSource, {
    groupBy,
    shared: true,
    runtime: {
      react: { ...realReact.default, createElement: wrapCreateElement },
      'react/jsx-runtime': { ...realJsx, jsx: wrap(realJsx.jsx), jsxs: wrap(realJsx.jsxs) }
    },
    groupExpansion: { main: true },
    workspaceItems: [{ workspaceId: 'main', title: 'Main workspace', path: '/fixture/main', sessionIds: ['one', 'two'] }]
  })
  fixture = f
  await act(async () => f.mount())
  await act(async () => f.mount())
  expect(sharedRenders).toBeGreaterThanOrEqual(2)
  expect(sessionNodeElements).toBe(sharedRenders * 2)
  expect(new Set(latestRowKeys).size).toBe(latestRowKeys.length)
  expect(f.host.querySelectorAll('[data-row-key="session:one"]')).toHaveLength(1)
  expect(f.host.querySelectorAll('[data-row-key="session:two"]')).toHaveLength(1)
})
