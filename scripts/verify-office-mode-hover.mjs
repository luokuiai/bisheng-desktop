import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

// Real plugin buttons and production styles in native Electron; RPC is in memory.
const root = resolve(import.meta.dirname, '..')
const temporary = await mkdtemp(join(tmpdir(), 'dsh-office-hover-'))
const evidence = resolve(process.env.DSH_OFFICE_HOVER_EVIDENCE ?? join(root, '.ui-verify'))
await mkdir(join(evidence, 'shots'), { recursive: true })
try {
  const sources = await Promise.all([
    'packages/dsh-desktop-office/client.js',
    'packages/ppt-runtime/adapter/lib/client.js'
  ].map(file => readFile(join(root, file), 'utf8')))
  const styles = await readFile(process.env.DSH_OFFICE_HOVER_STYLES ?? join(root, 'packages/dsh-desktop-client-ui/workspace/static/work-conversation.css'), 'utf8')
  const themeSource = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-theme/lib/client.js'), 'utf8')
  const themeDeclaration = themeSource.match(/var design_platform_css_default = ("[^\n]+");/)
  assert.ok(themeDeclaration, 'Installed Harness theme tokens')
  const theme = JSON.parse(themeDeclaration[1])
  const workspace = await readFile(join(root, '.build/desktop-workspace/workspace.css'), 'utf8')
  await build({ stdin: { resolveDir: root, contents: `
    import React from 'react'
    import * as jsx from 'react/jsx-runtime'
    import { createRoot } from 'react-dom/client'
    const seats = [], dictionaries = new Map()
    let mode = null, presentationMode = null
    const connection = { rpc: { async call(route, endpoint, payload) {
      if (route === '/api') {
        if (payload.endpoint === 'mode') { mode = payload.mode; presentationMode = null }
        return { ok: true, value: { mode, presentationMode, selectedTemplateId: null, templates: [] } }
      }
      if (endpoint === 'presentation/mode') { presentationMode = payload.mode; mode = null }
      return { ok: true, value: { status: 'ok', data: { templates: [{ id: 'hover-example', name: 'Hover example', category: 'business' }], presentationMode, documentMode: mode, selectedTemplateId: null } } }
    } } }
    const ctx = {
      get: () => connection, effect: run => run(), on() {},
      locale: { register(ns, values) { dictionaries.set(ns, values) } },
      slots: { inject(_seat, run) { run() }, register(meta, component) { seats.push({ meta, component, props: meta.inject('hover-session') }) } }
    }
    for (const source of ${JSON.stringify(sources)}) {
      let plugin
      window.__ModuleLoader__ = { load({ factory }) { plugin = factory(name => name === 'react' ? React : name === 'react/jsx-runtime' ? jsx : {}) } }
      new Function(source)(); plugin.apply(ctx)
    }
    createRoot(document.getElementById('actions')).render(React.createElement(React.Fragment, null,
      ...seats.filter(({ meta }) => meta.name === 'conversation.hero.modeActions').sort((a, b) => a.meta.order - b.meta.order)
        .map(({ meta, component, props }) => React.createElement(component, { ...props, key: meta.id, sessionId: 'hover-session',
          t: key => dictionaries.get(meta.locale)?.zh[key] ?? key }))))
  ` }, bundle: true, outfile: join(temporary, 'renderer.js'), define: { 'process.env.NODE_ENV': '"production"' } })
  await writeFile(join(temporary, 'index.html'), `<!doctype html><html><head><meta charset="UTF-8"><style>
    ${theme}\n${workspace}\n${styles}
    body{margin:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:system-ui}
    main{margin:120px auto;width:calc(100% - 64px);max-width:900px}
    [data-dsh-hero-controls],#actions{display:flex;align-items:center;gap:8px}
    [data-dsh-hero-controls]{justify-content:flex-end}
    #actions button svg{width:18px;height:18px}
    /* Desktop's foreground override is white in both themes. */
    body{--dsw-alias-label-primary-foreground:var(--dsw-static-neutral-bluish-00)}
  </style></head><body data-dsh-workspace-scene="chat"><main>
    <div data-dsh-hero-controls><button id="unrelated">默认工作区</button><div id="actions"></div></div>
  </main><script src="renderer.js"></script></body></html>`)
  const entry = join(temporary, 'main.cjs')
  await writeFile(entry, `
    const assert = require('node:assert/strict')
    const { writeFile } = require('node:fs/promises')
    const { join } = require('node:path')
    const { app, BrowserWindow } = require('electron')
    const evidence = ${JSON.stringify(evidence)}, results = []
    app.setPath('userData', ${JSON.stringify(join(temporary, 'profile'))})
    app.whenReady().then(async () => {
      const win = new BrowserWindow({ show: true, width: 1280, height: 800,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } })
      await win.loadFile(${JSON.stringify(join(temporary, 'index.html'))})
      const js = code => win.webContents.executeJavaScript(code)
      // Allow the production 150ms color transitions to finish before sampling.
      const settle = () => js('new Promise(resolve => setTimeout(resolve, 250))')
      await js('document.fonts.ready.then(() => true)')
      await settle()
      assert.equal(await js('document.querySelectorAll("#actions button:enabled").length'), 3)
      const palette = () => js('Array.from(document.querySelectorAll("#actions button"), b => { const s = getComputedStyle(b); return [s.backgroundColor, s.color, s.borderColor] })')
      const luminance = rgb => {
        const values = rgb.match(/[\\d.]+/g).slice(0, 3).map(Number).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
        return values[0] * .2126 + values[1] * .7152 + values[2] * .0722
      }
      const move = async index => {
        const point = await js('(() => { const b = document.querySelectorAll("#actions button")[' + index + '].getBoundingClientRect(); return { x: Math.round(b.x + b.width/2), y: Math.round(b.y + b.height/2) } })()')
        win.webContents.sendInputEvent({ type: 'mouseMove', ...point })
        await settle()
      }
      const away = async () => { win.webContents.sendInputEvent({ type: 'mouseMove', x: 4, y: 4 }); await settle() }
      for (const theme of ['light', 'dark']) {
        await js('document.body.toggleAttribute("data-ds-dark-theme", ' + (theme === 'dark') + '); document.documentElement.classList.toggle("dark", ' + (theme === 'dark') + ')')
        for (const [width, height] of [[1280,800], [1024,700], [800,600]]) {
          console.log('Checking ' + theme + ' ' + width + 'x' + height)
          win.setSize(width, height)
          await away()
          const idle = await palette()
          const target = await js('(() => { const b = document.createElement("i"); b.style.cssText = "background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-label-primary)"; document.body.append(b); const s = getComputedStyle(b); const p = [s.backgroundColor,s.color,s.borderColor]; b.remove(); return p })()')
          assert.notEqual(target[0], target[1], 'Theme must provide contrasting foreground/background')
          const levels = target.slice(0, 2).map(luminance).sort((a, b) => a - b)
          const contrast = (levels[1] + .05) / (levels[0] + .05)
          assert.ok(contrast >= 4.5, 'Text contrast ratio: ' + contrast)
          const hovered = []
          for (let index = 0; index < 3; index++) {
            await move(index)
            assert.equal(await js('document.querySelectorAll("#actions button")[' + index + '].matches(":hover")'), true, 'Native pointer hover')
            const colors = await palette()
            assert.deepEqual(colors[index], target, 'Hover matches selection palette')
            assert.notDeepEqual(colors[index], idle[index], 'Hover is visible')
            assert.equal(await js('document.querySelectorAll("#actions button")[' + index + '].getAttribute("aria-pressed")'), 'false', 'Hover does not select mode')
            for (let other = 0; other < 3; other++) if (other !== index) assert.deepEqual(colors[other], idle[other], 'Sibling remains idle')
            await writeFile(join(evidence, 'shots', theme + '-' + width + 'x' + height + '-' + index + '.png'), (await win.webContents.capturePage()).toPNG())
            hovered.push(colors[index])
            await away()
            await js('document.querySelectorAll("#actions button")[' + index + '].click()')
            await settle()
            assert.equal(await js('document.querySelectorAll("#actions button")[' + index + '].getAttribute("aria-pressed")'), 'true')
            assert.deepEqual((await palette())[index], target, 'Selected matches hover, including after pointer leaves')
            await js('document.querySelectorAll("#actions button")[' + index + '].click()')
            await settle()
            await js('document.querySelectorAll("#actions button")[' + index + '].disabled = true')
            await settle()
            const disabledPalette = (await palette())[index]
            await move(index)
            assert.deepEqual((await palette())[index], disabledPalette, 'Disabled button does not highlight on hover')
            await js('document.querySelectorAll("#actions button")[' + index + '].disabled = false')
            await away()
          }
          const issues = await js('Array.from(document.querySelectorAll("#actions button"), b => { const r = b.getBoundingClientRect(); return { label: b.textContent, overflow: r.left < 0 || r.right > innerWidth || r.bottom > innerHeight, clipped: b.scrollWidth > b.clientWidth, covered: !b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)), small: r.width < 24 || r.height < 24 } }).filter(b => b.overflow || b.clipped || b.covered || b.small)')
          assert.deepEqual(issues, [], 'Button layout, clipping, hit targets and coverage')
          results.push({ theme, width, height, hovered, contrast, issues })
        }
      }
      assert.notDeepEqual(results[0].hovered, results[3].hovered, 'Theme switch changes actual colors')
      await writeFile(join(evidence, 'report.json'), JSON.stringify({ status: 'PASS', platform: process.platform, results }, null, 2))
      await writeFile(join(evidence, 'report.md'), '# Office mode hover: PASS\\n\\nNative Electron with actual PPT / Word / Excel plugin buttons and production CSS; in-memory RPC.\\n\\nThemes: light, dark. Window sizes: 1280x800, 1024x700, 800x600.\\n\\n18 hover cases: hover equals selection, pointer leave restores idle, hover does not change selection, siblings remain idle, disabled hover stays unchanged. Layout assertions: no overflow, clipping, covered buttons or targets below 24px. Text contrast is at least 4.5:1; actual colors and ratios are in report.json.\\n\\nScreenshots: shots/{light,dark}-{1280x800,1024x700,800x600}-{0,1,2}.png (PPT, Word, Excel).\\n\\nLimitations: isolated component fixture on ' + process.platform + '; full signed app and native macOS acceptance not run.\\n')
      console.log('PASS: 18 native hover cases; evidence: ' + evidence)
      win.destroy(); app.exit(0)
    }).catch(async error => {
      console.error(error)
      await writeFile(join(evidence, 'report.json'), JSON.stringify({ status: 'FAIL', error: error.message, results }, null, 2))
      app.exit(1)
    })
  `)
  const environment = { ...process.env }
  delete environment.ELECTRON_RUN_AS_NODE
  const child = spawn(createRequire(import.meta.url)('electron'), [entry], { env: environment, stdio: 'inherit', signal: AbortSignal.timeout(90_000) })
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve) })
  assert.equal(code, 0, 'Office mode hover verification failed')
} finally {
  await rm(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}
