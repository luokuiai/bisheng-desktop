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
  const frontend = join(root, 'node_modules/@deepseek-ai/dsh-web-frontend/dist')
  const html = await readFile(join(frontend, 'index.html'), 'utf8')
  const entry = html.match(/<script[^>]*src="([^"?]+)/)?.[1]
  assert.ok(entry, 'Shipped frontend entry exists')
  await build({ entryPoints: [join(frontend, entry)], bundle: true, format: 'iife', outfile: join(dir, 'shared.js') })
  const theme = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-theme/lib/client.js'), 'utf8')
  const themeCss = theme.match(/var design_platform_css_default = ("[^\n]+");/)?.[1]
  assert.ok(themeCss, 'Shipped theme palette exists')
  const workspaceCss = [...workspace.matchAll(/const css(?:\$\d+)? = ("[^\n]+");/g)].map(match => JSON.parse(match[1])).join('\n')
  const boardCss = await readFile(join(frontend, 'desktop-workspace/workspace.css'), 'utf8')
  const chromeCss = await readFile(join(desktopWorkspace, 'static/workspace-chrome.css'), 'utf8')
  await build({ stdin: { contents: `
    import * as desktopControls from './packages/dsh-desktop-client-ui/workspace/chat-controls.tsx'
    import { createSessionSearchFixture } from './test/helpers/session-search-fixture.mjs'
    const workspace = ${JSON.stringify(workspace)}
    const desktop = ${JSON.stringify(desktop)}
    window.mountSearch = async options => {
      window.fixture?.unmount()
      const { chatSidebar, ...searchOptions } = options
      window.fixture = createSessionSearchFixture(workspace, desktop, {
        ...searchOptions, desktopControls: chatSidebar ? desktopControls : undefined,
        icons: window.fixtureModules['@deepseek-ai/dsh-client-ui-primitives']
      })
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
        const { left, right, width, height, top } = element.getBoundingClientRect()
        return { left, right, width, height, top }
      }
      const field = fixture.host.querySelector('.dshChatSearchPill')
      const trigger = fixture.host.querySelector('.dshChatSearchTrigger')
      const header = fixture.host.querySelector('[data-dsh-sidebar-search-header]')
      const actionGroup = header.querySelector('[data-dsh-sidebar-header-actions]')
      const actions = [...actionGroup.querySelectorAll('button')]
      const appearance = button => {
        const icon = button.querySelector('svg')
        const style = getComputedStyle(button)
        return { ...bounds(button), iconWidth: bounds(icon).width, stroke: getComputedStyle(icon).strokeWidth,
          color: style.color, background: style.backgroundColor }
      }
      return {
        expanded: Boolean(field),
        context: bounds(fixture.host.querySelector('.pI_x6G_sidebarCol')),
        header: bounds(header),
        field: field ? bounds(field) : null,
        trigger: trigger ? appearance(trigger) : null,
        actions: actions.map(appearance),
        actionsInert: getComputedStyle(actionGroup).interactivity === 'inert',
        actionsCovered: Boolean(field) && actions.every(action => {
          const { left, width, top, height } = bounds(action)
          return field.contains(document.elementFromPoint(left + width / 2, top + height / 2))
        }),
        newSession: bounds(fixture.host.querySelector('.dshChatSidebarNew button'))
      }
    }
    window.openSearchMidAnimation = async () => {
      const search = fixture.host.querySelector('.dshChatSearch')
      fixture.openSearch()
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const animations = search.getAnimations()
      const width = animations.find(animation => animation.transitionProperty === 'width')
      if (!width) return null
      for (const animation of animations) {
        animation.pause()
        animation.currentTime = animation.effect.getTiming().duration / 2
      }
      const bounds = sidebarBounds()
      for (const animation of animations) animation.play()
      return bounds
    }
    window.searchFocusAppearance = () => {
      const field = fixture.host.querySelector('.dshChatSearchPill')
      const { backgroundColor, boxShadow } = getComputedStyle(field)
      const probe = document.createElement('span')
      field.append(probe)
      const color = value => {
        probe.style.color = value
        return getComputedStyle(probe).color
      }
      const base = color('var(--dsw-alias-bg-layer-1)')
      const border = color('var(--dsw-alias-state-business-primary)')
      const ring = color('color-mix(in srgb, var(--dsw-alias-state-business-primary) 20%, transparent)')
      probe.remove()
      return { focused: field.contains(document.activeElement), backgroundColor, boxShadow, base, border, ring }
    }
  `, resolveDir: root }, bundle: true, jsx: 'automatic', alias: { '@': desktopWorkspace },
  platform: 'browser', outfile: join(dir, 'renderer.js'), define: { 'process.env.NODE_ENV': '"production"' } })
  await writeFile(join(dir, 'index.html'), `<!doctype html><meta charset="UTF-8"><title>Session search fixture</title>
    <style>${JSON.parse(themeCss)}${workspaceCss}${boardCss}${chromeCss}
      .chat-sidebar-fixture { display: grid; height: 500px; }
      .chat-sidebar-fixture [data-dsh-sidebar-root] {
        --dsh-sidebar-inline-padding: 12px;
        flex-direction: column;
      }
    </style><div id="root" hidden></div>
    <script>window.__ModuleLoader__ = { create(options) {
      window.fixtureModules = options.staticModules
      return { manifest: { plugins: [{ id: 'fixture', immediately: true }] }, prefetch: () => new Promise(() => {}) }
    } }</script><script src="shared.js"></script><script src="renderer.js"></script>`)
  await writeFile(join(dir, 'main.cjs'), `
    const assert = require('node:assert/strict')
    const { app, BrowserWindow } = require('electron')
    app.setPath('userData', ${JSON.stringify(join(dir, 'profile'))})
    app.whenReady().then(async () => {
      const win = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { sandbox: true } })
      win.webContents.on('console-message', event => { if (event.level === 'error') console.error(event.message) })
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
      await run('mountSearch({chatSidebar: true, workspacePath: "/chat", groupBy: "workspace-tree", workspaceItems: [{workspaceId: "existing", title: "Existing workspace", path: "/fixture/existing", sessionIds: ["one"]}]})')
      await step('fixture.addWorkspace({workspaceId: "empty", title: "Empty workspace", path: "/fixture/empty", sessionIds: []})')
      assert.deepEqual(await run('[...fixture.host.querySelectorAll("[data-row-key^=workspace]")].filter(row => row.checkVisibility()).map(row => row.dataset.rowKey)'), ['workspace:existing', 'workspace:empty'])
      let compactLeft
      for (const density of ['compact', 'expanded']) {
        await step('document.body.dataset.dshWorkspaceNavDensity = ' + JSON.stringify(density))
        const { context } = await run('sidebarBounds()')
        if (density === 'compact') compactLeft = context.left
        else assert.ok(context.left > compactLeft, 'The session list follows the expanded navigation')
        for (const phase of ['collapsed', 'expanded', 'closed']) {
          if (phase === 'expanded') {
            const mid = await run('openSearchMidAnimation()')
            assert.ok(mid && mid.field.width > 28 && mid.field.width < mid.header.width, 'Search animates between the trigger and the full row')
            await step('')
          }
          if (phase === 'closed') await step('fixture.escape()')
          const { expanded, header, field, trigger, actions, actionsInert, actionsCovered, newSession } = await run('sidebarBounds()')
          assert.equal(expanded, phase === 'expanded', 'Search reaches the expected ' + phase + ' state')
          assert.ok(newSession.right > newSession.left, 'New session is visible')
          assert.ok(newSession.left >= context.left && newSession.right <= context.right, 'New session fits its content column')
          assert.equal(actions.length, 2, 'Workspace actions remain visible')
          if (trigger) {
            assert.equal(actionsInert, false, 'Workspace actions are available after search closes')
            assert.equal(actions[0].left - trigger.right, actions[1].left - actions[0].right, 'The trigger sits one gap before its neighbors')
            const { width, height, top, iconWidth, stroke, color, background } = trigger
            for (const action of actions) {
              assert.deepEqual({ width, height, top, iconWidth, stroke, color, background }, {
                width: action.width, height: action.height, top: action.top, iconWidth: action.iconWidth,
                stroke: action.stroke, color: action.color, background: action.background
              })
            }
            assert.equal(background, 'rgba(0, 0, 0, 0)')
          } else {
            assert.ok(Math.abs(field.left - header.left) < 1 && Math.abs(field.right - header.right) < 1, 'Expanded search occupies the full header width')
            assert.ok(actionsInert && actionsCovered, 'Expanded search covers both workspace actions and disables their interaction')
            const { focused, backgroundColor, boxShadow, base, border, ring } = await run('searchFocusAppearance()')
            assert.ok(focused, 'Clicking search focuses the Board UI input')
            assert.equal(backgroundColor, base, 'Focused search uses the content surface')
            assert.equal(boxShadow, border + ' 0px 0px 0px 1px inset, ' + ring + ' 0px 0px 0px 2px')
          }
        }
      }
      await step('fixture.requestSearch()')
      assert.ok((await run('searchFocusAppearance()')).focused, 'The keyboard command focuses search')
      await step('fixture.leave()')
      await step('fixture.mount()')
      assert.equal((await run('sidebarBounds()')).expanded, false, 'Remounting does not replay the search command')
      await step('fixture.requestSearch()')
      assert.ok((await run('searchFocusAppearance()')).focused, 'A fresh request opens search after returning')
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
