import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

const root = resolve(import.meta.dirname, '..')
const temporary = await mkdtemp(join(tmpdir(), 'workspace-bottom-panel-'))
const evidence = process.env.DSH_BOTTOM_PANEL_EVIDENCE
try {
  const layout = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-layout/lib/client.js'), 'utf8')
  const layoutCss = layout.match(/const css = ("(?:[^"\\]|\\.)*");/)
  assert.ok(layoutCss, 'Installed AppFrame stylesheet is available')
  const inspector = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-experimental-inspector/lib/client.page.js'), 'utf8')
  const start = inspector.indexOf('//#region lib/types/client/bottom/keyboard.js')
  const end = inspector.indexOf('function registerInspectorPage(')
  assert.ok(start >= 0 && end > start, 'Installed InspectorPage and resize handle are available')
  const chromeCss = await readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css'), 'utf8')
  const html = join(temporary, 'index.html')
  await writeFile(html, `<!doctype html><html data-platform="darwin"><head><style>
    ${JSON.parse(layoutCss[1])}\n${chromeCss}
    html,body,#root{height:100%;margin:0}
    body{--dsw-alias-bg-base:white;--dsw-alias-bg-layer-1:white;--dsw-alias-bg-module-platform:#f5f6f7;--dsw-alias-label-primary:#222;--dsw-alias-label-secondary:#555;--dsw-alias-border-l3:#ddd;font:14px sans-serif}
    body[data-theme=dark]{--dsw-alias-bg-base:#18181b;--dsw-alias-bg-layer-1:#18181b;--dsw-alias-bg-module-platform:#252528;--dsw-alias-label-primary:#eee;--dsw-alias-label-secondary:#bbb}
    .fixture-content{grid-area:1/content-start/2/end;min-height:0;overflow:auto;padding:24px}
    [data-workspace-account-slot] button{width:100%;height:36px}
  </style></head><body><div id="root"></div><script src="./renderer.js"></script></body></html>`)
  await build({ stdin: { resolveDir: root, loader: 'jsx', contents: `
    import React from 'react'
    import * as react from 'react'
    import * as react_jsx_runtime from 'react/jsx-runtime'
    import { createRoot } from 'react-dom/client'
    import { flushSync } from 'react-dom'
    import { createWorkspaceChrome } from './packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.js'
    const _deepseek_ai_dsh_client_ui_primitives = {
      Tooltip: ({children}) => children,
      Button: ({variant,size,icon,...props}) => <button {...props}>{icon}</button>,
      IconCloseOutlineRegular: () => <span>×</span>
    }
    ${inspector.slice(start, end)}
    let panel = 'unopened'
    const listeners = new Set()
    const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener) }
    const usePanel = selector => selector(react.useSyncExternalStore(subscribe, () => panel))
    const setPanel = state => flushSync(() => { panel = state; listeners.forEach(listener => listener()) })
    const bindFrame = frame => { frame.srcdoc = '<style>body{margin:0;background:#eef4ff}</style><button id="left-control">Inspector left control</button>'; return () => {} }
    const Chrome = createWorkspaceChrome(React)
    const navigation = { navigate() {}, snapshot: () => snapshot }
    const snapshot = { mode: 'work', nativeWork: true, workspaceEntries: [] }
    const renderer = createRoot(document.getElementById('root'))
    window.renderScene = path => flushSync(() => renderer.render(
      <div className="pI_x6G_frame">
        <main className="fixture-content">{path === '/chat' ? 'AI conversation' : 'Plugin page'}</main>
        <div className="pI_x6G_bottomRow" data-shell-bottom>
          <InspectorPage t={key => en[key]} frontendUrl="about:blank" close={() => setPanel('hidden')} bindFrame={bindFrame} usePanel={usePanel} />
        </div>
        <div className="pI_x6G_overlayLayer" data-shell-overlay>
          <Chrome path={path} navigation={navigation} t={key => key} />
        </div>
      </div>))
    window.setPanel = setPanel
    window.measure = () => {
      const bounds = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { x:r.x, y:r.y, width:r.width, height:r.height, bottom:r.bottom } }
      const bottom = bounds('[data-shell-bottom]')
      const account = document.querySelector('[data-workspace-account-slot]')
      if (!account.firstChild) account.innerHTML = '<button>Personal account</button>'
      const active = document.querySelector('aside:not([aria-hidden=true])')
      const rail = active.getBoundingClientRect()
      return { bottom, account: bounds('[data-workspace-account-slot]'), rail: { x:rail.x,y:rail.y,width:rail.width,bottom:rail.bottom },
        backgroundHeight: parseFloat(getComputedStyle(document.querySelector('.pI_x6G_frame'), '::after').height),
        content: bounds('.fixture-content'), viewport: innerHeight,
        panelHit: bottom.height === 0 || Boolean(document.elementFromPoint(10, bottom.y + 12)?.closest('[data-shell-bottom]')),
        iframeHit: panel === 'visible' && document.elementFromPoint(10, bottom.y + bottom.height - 10)?.matches('iframe[data-inspector-devtools]'),
        frameCount: document.querySelectorAll('iframe[data-inspector-devtools]').length }
    }
    window.renderScene('/')
  ` }, outfile: join(temporary, 'renderer.js'), bundle: true, platform: 'browser', format: 'iife' })
  const entry = join(temporary, 'main.cjs')
  await writeFile(entry, `
    const assert = require('node:assert/strict')
    const fs = require('node:fs')
    const { app, BrowserWindow } = require('electron')
    app.setPath('userData', ${JSON.stringify(join(temporary, 'profile'))})
    app.whenReady().then(async () => {
      const window = new BrowserWindow({ width:1100,height:800,show:true,titleBarStyle:'hiddenInset',
        webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false} })
      await window.loadFile(${JSON.stringify(html)})
      const run = script => window.webContents.executeJavaScript(script)
      const settle = () => run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
      const check = async visible => {
        await settle()
        const state = await run('window.measure()')
        assert.ok(Math.abs(state.rail.bottom - state.bottom.y) <= 1, JSON.stringify(state))
        assert.ok(Math.abs(state.account.bottom + 8 - state.bottom.y) <= 1, JSON.stringify(state))
        assert.ok(state.backgroundHeight <= state.bottom.y + 1, 'Sidebar fill stops above the bottom panel')
        assert.equal(state.panelHit, true, 'Left panel controls are not covered by fixed chrome')
        assert.equal(state.iframeHit, visible)
        if (visible) assert.ok(state.bottom.height > 0)
        else assert.equal(state.bottom.height, 0)
      }
      for (const platform of ['darwin','win32']) {
        for (const zoom of [0.8,1,1.25]) {
          window.webContents.setZoomFactor(zoom)
          for (const fullscreen of [false,true]) {
            await run('document.documentElement.dataset.platform=' + JSON.stringify(platform) + ';document.documentElement.dataset.fullscreen=' + JSON.stringify(String(fullscreen)))
            for (const path of ['/', '/chat', '/plugins']) {
              await run('window.renderScene(' + JSON.stringify(path) + ')')
              for (const expanded of [false,true]) {
                const current = await run('document.querySelector("[data-workspace-sidebar-toggle]").getAttribute("aria-expanded") === "true"')
                if (current !== expanded) await run('document.querySelector("[data-workspace-sidebar-toggle]").click()')
                await run('document.body.dataset.theme=' + JSON.stringify(expanded ? 'dark' : 'light'))
                await run('window.setPanel("visible")')
                for (const key of ['Home','End','ArrowDown']) {
                  await run('document.querySelector("[data-inspector-panel] [role=separator]").dispatchEvent(new KeyboardEvent("keydown", {key:' + JSON.stringify(key) + ',bubbles:true}))')
                  await check(true)
                }
                await run('document.querySelector("[data-inspector-panel] button").click()')
                await check(false)
                assert.equal(await run('document.querySelectorAll("iframe[data-inspector-devtools]").length'), 1, 'Collapsing preserves the inspector iframe')
              }
            }
          }
          console.log('PASS bottom panel: platform=' + platform + ' zoom=' + zoom + '; compact/expanded, routes, resize, collapse and fullscreen caption')
        }
      }
      window.webContents.setZoomFactor(1)
      await run('document.documentElement.dataset.platform="darwin";document.documentElement.dataset.fullscreen="false";window.renderScene("/plugins");window.setPanel("visible")')
      await check(true)
      if (${JSON.stringify(Boolean(evidence))}) fs.writeFileSync(${JSON.stringify(evidence ? join(evidence, 'bottom-panel.png') : '')}, (await window.capturePage()).toPNG())
      window.destroy(); app.exit(0)
    }).catch(error => {console.error(error);app.exit(1)})
  `)
  if (evidence) await mkdir(evidence, { recursive: true })
  const environment = { ...process.env }
  delete environment.ELECTRON_RUN_AS_NODE
  const child = spawn(createRequire(import.meta.url)('electron'), [entry], {
    env: environment, stdio: 'inherit', signal: AbortSignal.timeout(60_000)
  })
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve) })
  assert.equal(code, 0, 'Native workspace bottom panel verification failed')
} finally {
  await rm(temporary, { recursive: true, force: true })
}
