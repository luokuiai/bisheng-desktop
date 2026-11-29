import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { expect, it, vi } from 'vitest'

// Exercise the installed Harness restoration policy with its actual packaged HTML.
const frontend = 'node_modules/@deepseek-ai/dsh-web-frontend/dist/index.html'
const workspaceClient = 'node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js'
const [html, source] = await Promise.all([readFile(frontend, 'utf8'), readFile(workspaceClient, 'utf8')])
const desktopDocument = new JSDOM(html).window.document
const classicDocument = new JSDOM().window.document
const method = source.slice(source.indexOf('async restoreSelection('), source.indexOf('async initializeDefaultWorkspace(')).trim()
const workspace = { workspaceId: 'project', path: '/project', sessionIds: ['previous'] }

function restore({ saved = {}, previous, items = [workspace], desktop = true } = {}) {
  const navigation = new AbortController()
  const session = {
    selection: { getSnapshot: () => saved },
    lifetime: new AbortController(),
    ctx: { layout: { beginNavigation: () => navigation.signal } },
    replaceMain: vi.fn(),
    connectBlank: vi.fn(async () => 'fresh'),
    connectWorkspace: vi.fn(async () => 'reuse'),
    restoreBlank: vi.fn(async () => 'previous'),
    initializeDefaultWorkspace: vi.fn(async () => ({ workspaceId: 'default' }))
  }
  const restoreSelection = runInNewContext(`({ ${method} }).restoreSelection`, {
    AbortSignal, document: desktop ? desktopDocument : classicDocument,
    recentWorkspace: workspaces => workspaces[0]?.workspaceId
  })
  const pending = restoreSelection.call(session, { items, archivedSessionIds: [] }, {
    ids: previous ? [previous.id] : [], byId: previous ? { [previous.id]: previous } : {}
  })
  return { session, pending, navigation }
}

it.each([
  ['history', { sessionId: 'previous' }, false],
  ['unsent draft', { sessionId: 'previous' }, true],
  ['subagent', { sessionId: 'previous', subagentAddress: { agentId: 'child' } }, false]
])('opens a fresh session in the previous workspace after leaving a %s selected', async (_case, saved, blank) => {
  const { session, pending } = restore({ saved, previous: { id: 'previous', blank, cwd: workspace.path } })
  await pending
  expect(session.connectBlank).toHaveBeenCalledExactlyOnceWith('project')
  expect(session.replaceMain).toHaveBeenCalledExactlyOnceWith('fresh', expect.any(AbortSignal), 'preserve')
  expect(session.restoreBlank).not.toHaveBeenCalled()
})

it('initializes the default workspace on first launch', async () => {
  const { session, pending } = restore({ items: [] })
  await pending
  expect(session.initializeDefaultWorkspace).toHaveBeenCalledOnce()
  expect(session.connectBlank).toHaveBeenCalledExactlyOnceWith('default')
  expect(session.replaceMain).toHaveBeenCalledOnce()
})

it('leaves a later navigation in control while the new session is being acquired', async () => {
  const { navigation, session, pending } = restore()
  navigation.abort()
  await pending
  expect(session.replaceMain).not.toHaveBeenCalled()
})

it('retains the original restore behavior for a host without the desktop startup policy', async () => {
  const { session, pending } = restore({ desktop: false, saved: { sessionId: 'previous' }, previous: { id: 'previous', blank: false } })
  await pending
  expect(session.connectBlank).not.toHaveBeenCalled()
  expect(session.replaceMain).toHaveBeenCalledExactlyOnceWith('previous', session.lifetime.signal, 'preserve')
})
