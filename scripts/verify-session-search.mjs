/** Native Chromium check of the shipped search and shared history components with fixture stores. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'
import electron from 'electron'

const root = resolve(import.meta.dirname, '..')
const dir = await mkdtemp(join(tmpdir(), 'bisheng-session-search-'))
try {
  const workspace = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js'), 'utf8')
  const desktop = await readFile(join(root, 'packages/dsh-desktop-client-ui/client.js'), 'utf8')
  const desktopWorkspace = join(root, 'packages/dsh-desktop-client-ui/workspace')
  const workspaceCss = [...workspace.matchAll(/const css(?:\$\d+)? = ("[^\n]+");/g)].map(match => JSON.parse(match[1])).join('\n')
  const boardCss = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-web-frontend/dist/desktop-workspace/workspace.css'), 'utf8')
  const chromeCss = await readFile(join(desktopWorkspace, 'static/workspace-chrome.css'), 'utf8')
  await build({ stdin: { contents: `
    import * as desktopControls from './packages/dsh-desktop-client-ui/workspace/chat-controls.tsx'
    import { createSessionSearchFixture } from './test/helpers/session-search-fixture.mjs'
    const workspace = ${JSON.stringify(workspace)}
    const desktop = ${JSON.stringify(desktop)}
    window.mountSearch = async options => {
      window.fixture?.unmount()
      const { chatSidebar, ...searchOptions } = options
      window.fixture = createSessionSearchFixture(workspace, desktop, { ...searchOptions, desktopControls: chatSidebar ? desktopControls : undefined })
      if (chatSidebar) {
        document.body.dataset.dshWorkspaceScene = 'chat'
        document.body.dataset.dshWorkspaceNavDensity = 'compact'
        window.fixture.host.className = 'pI_x6G_frame chat-sidebar-fixture'
      }
      window.fixture.mount()
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    window.sidebarBounds = () => {
      const bounds = element => {
        const { left, right } = element.getBoundingClientRect()
        return { left, right }
      }
      const search = fixture.host.querySelector('.dshChatSearchPill')
      return {
        expanded: Boolean(search.querySelector('input')),
        context: bounds(fixture.host.querySelector('.pI_x6G_sidebarCol')),
        search: bounds(search),
        newSession: bounds(fixture.host.querySelector('.dshChatSidebarNew button'))
      }
    }
  `, resolveDir: root }, bundle: true, jsx: 'automatic', alias: { '@': desktopWorkspace },
  platform: 'browser', outfile: join(dir, 'renderer.js'), define: { 'process.env.NODE_ENV': '"production"' } })
  await writeFile(join(dir, 'index.html'), `<!doctype html><meta charset="UTF-8"><title>Session search fixture</title>
    <style>${workspaceCss}${boardCss}${chromeCss}
      .chat-sidebar-fixture { display: grid; height: 500px; }
      .chat-sidebar-fixture [data-dsh-sidebar-root] {
        --dsh-sidebar-inline-padding: 12px;
        flex-direction: column;
      }
    </style><script src="renderer.js"></script>`)
  await writeFile(join(dir, 'main.cjs'), `
    const assert = require('node:assert/strict')
    const { app, BrowserWindow } = require('electron')
    app.setPath('userData', ${JSON.stringify(join(dir, 'profile'))})
    app.whenReady().then(async () => {
      const win = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { sandbox: true } })
      await win.loadFile(${JSON.stringify(join(dir, 'index.html'))})
      const run = code => win.webContents.executeJavaScript(code)
      const step = code => run('(async () => { ' + code + '; await new Promise(r => setTimeout(r, 350)) })()')
      const history = async () => {
        const text = await run('document.body.textContent')
        assert.ok(text.includes('会话 one') && text.includes('会话 two'), 'Both sessions visible')
      }
      let cases = 0
      for (const shared of [false, true]) for (const groupBy of ['flat', 'workspace-tree']) {
        await run('mountSearch(' + JSON.stringify({ shared, groupBy }) + ')')
        await history()
        await step('fixture.openSearch()')
        await history()
        await step('fixture.type("one")')
        assert.ok((await run('document.body.textContent')).includes('会话 one'))
        await step('fixture.host.querySelector("[role=treeitem]").click()')
        assert.deepEqual(await run('fixture.opened'), ['work:one'])
        await history()
        await step('fixture.openSearch()')
        await step('fixture.type("missing")')
        assert.ok((await run('document.body.textContent')).includes(shared ? 'recentSearchEmpty' : 'search.noMatches'))
        await step('fixture.clear()')
        await history()
        if (shared) {
          await step('fixture.openSearch()')
          await step('fixture.type("云端")')
          await step('fixture.host.querySelector("[data-history-kind=chat]").click()')
          assert.deepEqual(await run('fixture.opened'), ['work:one', 'chat:cloud'])
          await step('fixture.escape()')
          await history()
        }
        cases++
      }
      await run('mountSearch({chatSidebar: true, groupBy: "workspace-tree"})')
      let compactLeft
      for (const density of ['compact', 'expanded']) {
        await step('document.body.dataset.dshWorkspaceNavDensity = ' + JSON.stringify(density))
        const { context } = await run('sidebarBounds()')
        if (density === 'compact') compactLeft = context.left
        else assert.ok(context.left > compactLeft, 'The session list follows the expanded navigation')
        for (const phase of ['collapsed', 'expanded', 'closed']) {
          if (phase === 'expanded') await step('fixture.openSearch()')
          if (phase === 'closed') await step('fixture.escape()')
          const { expanded, search, newSession } = await run('sidebarBounds()')
          assert.equal(expanded, phase === 'expanded', 'Search reaches the expected ' + phase + ' state')
          assert.ok(newSession.right > newSession.left, 'New session is visible')
          assert.ok(newSession.left >= context.left && newSession.right <= context.right, 'New session fits its content column')
          assert.deepEqual(search, newSession, 'Search aligns with New session when ' + phase)
        }
      }
      console.log(JSON.stringify({ cases, sidebarStates: 6, hostPlatform: process.platform, electron: process.versions.electron, scope: 'shipped components with fixture stores' }))
      win.destroy(); app.exit(0)
    }).catch(error => { console.error(error); app.exit(1) })
  `)
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(electron, [join(dir, 'main.cjs')], { env, stdio: 'inherit', signal: AbortSignal.timeout(60_000) })
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve) })
  assert.equal(code, 0, 'Native search fixture passed')
} finally { await rm(dir, { recursive: true, force: true }) }
