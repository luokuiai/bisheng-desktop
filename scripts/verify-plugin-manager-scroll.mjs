import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

// Exercise the installed page and production host styles in native Chromium.
// Account and plugin-manager services are in-memory fixtures; user data is isolated.
const root = resolve(import.meta.dirname, '..')
const temporary = await mkdtemp(join(tmpdir(), 'opencode', 'dsh-plugin-scroll-'))
try {
  const manager = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-plugin-manager/lib/client.js'), 'utf8')
  const desktop = await readFile(join(root, 'packages/dsh-desktop-client-ui/client.js'), 'utf8')
  const hostStyle = desktop.match(/const id = 'dsh-desktop-preset-toolbar-style'[\s\S]*?style\.textContent = `([\s\S]*?)`/)
  assert.ok(hostStyle, 'Desktop plugin heading styles are available')
  const styles = await Promise.all(['workspace-chrome', 'workspace-plugin-surfaces'].map(name =>
    readFile(join(root, `packages/dsh-desktop-client-ui/workspace/static/${name}.css`), 'utf8')))
  await writeFile(join(temporary, 'workspace.css'), await readFile(join(root, 'node_modules/@deepseek-ai/dsh-web-frontend/dist/desktop-workspace/workspace.css')))
  await build({ stdin: { resolveDir: root, loader: 'jsx', contents: `
    import React from 'react'
    import * as ReactDOM from 'react-dom'
    import * as jsxRuntime from 'react/jsx-runtime'
    import { createRoot } from 'react-dom/client'
    import { settingsControls } from './packages/dsh-desktop-client-ui/workspace/settings-controls.tsx'
    const span = ({ children }) => <span>{children}</span>
    const icon = () => <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M12 4L6 10L12 16" fill="none" stroke="currentColor" /></svg>
    const primitives = {
      ...Object.fromEntries((${JSON.stringify(manager.match(/(?<=_primitives\.)(?:Icon|PluginArtwork)\w+/g) ?? [])}).map(name => [name, icon])),
      Button: React.forwardRef(({ variant, size, icon, iconOnly, children, ...props }, ref) => <button {...props} ref={ref}>{icon}{children}</button>),
      Switch: ({ checked, disabled, label, onChange }) => <button role="switch" aria-label={label} aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} />,
      Menu: ({ anchor, open, children }) => <>{anchor}{open ? <div role="menu">{children}</div> : null}</>,
      MenuItemButton: ({ children, onSelect }) => <button role="menuitem" onClick={onSelect}>{children}</button>,
      Modal: ({ open, children }) => open ? children : null,
      Tooltip: ({ children }) => children, StateDot: span, Tag: span,
      useAnchoredPosition: () => null, useDismissOnOutsidePointer() {}
    }
    let Page, idleInstall
    window.__ModuleLoader__ = { load({ factory }) {
      const modules = { react: React, 'react/jsx-runtime': jsxRuntime, 'react-dom': ReactDOM,
        '@deepseek-ai/dsh-client-ui-primitives': primitives,
        '@deepseek-ai/dsh-client-ui-slots': {}, '@deepseek-ai/dsh-client-store': {} }
      ;({ managerPage: Page, idleInstall } = factory(id => modules[id]))
    } }
    new Function(${JSON.stringify(manager.replace('exports.apply = apply;', 'exports.managerPage = PluginManagerWithControls; exports.idleInstall = IDLE_INSTALL; exports.apply = apply;'))})()
    const root = createRoot(document.getElementById('root'))
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    window.scenario = async ({ platform, dark, count, board, more }) => {
      document.documentElement.dataset.platform = platform
      document.body.style.setProperty('--dsw-alias-bg-layer-1', dark ? '#232324' : '#ffffff')
      document.body.style.setProperty('--dsw-alias-label-primary', dark ? '#ffffff' : '#222222')
      let installed = 0, refreshed = 0
      let view = { kind: more ? 'more' : 'list' }
      const state = { status: 'ready', refreshStatus: 'idle', busy: [], notice: null, highlight: null,
        confirm: null, install: idleInstall, packages: Array.from({ length: count }, (_, i) => ({
          name: '@fixture/plugin-' + i, official: more, installed: true, removable: true, enabled: true, availability: 'profile', rows: []
        })) }
      ReactDOM.flushSync(() => root.render(<Page
        t={key => ({ title: '插件', intro: '安装、启用和配置插件' }[key] || key)}
        ensure={() => {}} resolveText={text => text}
        renderSlot={(name, props, options) => name === 'plugins.controls' && board ? props.render(settingsControls) : options?.fallback ?? null}
        useConfigurations={select => select({})} usePluginManager={select => select(state)}
        useConfigLedger={select => select({ items: [], rows: new Set(), bundles: new Set() })}
        useStore={select => select({ view, tab: 'installed' })} usePluginTabs={select => select([])}
        actions={{ setView(next) { view = next }, setTab() {} }} setEnabled={() => {}}
        openInstall={() => installed++} refresh={() => refreshed++}
      />))
      const page = document.querySelector('[data-plugin-panel]')
      const head = page.querySelector(':scope > header')
      const title = head.querySelector('h1'), intro = title.nextElementSibling
      const add = [...head.querySelectorAll('button')].find(button => button.textContent === 'addPlugin')
      const refresh = head.querySelector('[aria-label=refresh]')
      const back = head.querySelector('[aria-label=backToList]')
      page.scrollTop = 0
      await frame()
      const before = head.getBoundingClientRect()
      const first = page.querySelector('[data-plugin-package]')
      const result = {
        titleContained: !intro || title.getBoundingClientRect().bottom <= intro.getBoundingClientRect().top + 1,
        introContained: !intro || intro.getBoundingClientRect().bottom <= before.bottom + 1,
        moreTitleAligned: !more || getComputedStyle(title).marginBlockStart === '-1px',
        listBelowHeading: !first || first.getBoundingClientRect().top >= before.bottom,
        pageFits: page.scrollWidth <= page.clientWidth + 1
      }
      page.scrollTop = page.scrollHeight
      await frame()
      const after = head.getBoundingClientRect()
      const click = button => {
        const rect = button.getBoundingClientRect()
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
        if (!button.contains(hit)) return false
        hit.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        return true
      }
      return { ...result, stableHeading: Math.abs(after.top - before.top) < 1,
        scrollTop: page.scrollTop, addReachable: more || click(add), refreshReachable: more || click(refresh),
        backReachable: !more || (back.getBoundingClientRect().height >= 24 && back.querySelector('svg').getBoundingClientRect().height >= 16 && click(back)),
        returned: !more || view.kind === 'list',
        installed, refreshed, background: getComputedStyle(head).backgroundColor }
    }
  ` }, bundle: true, alias: { '@': join(root, 'packages/dsh-desktop-client-ui/workspace') }, outfile: join(temporary, 'renderer.js'), define: { 'process.env.NODE_ENV': '"production"' } })
  await writeFile(join(temporary, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="workspace.css"><style>
    html,body,#root { margin:0; width:100%; height:100%; font-family:sans-serif }
    #root { padding-inline-start:72px; box-sizing:border-box }
    button { font:inherit; min-height:28px }
    body { --dsh-workspace-bar:48px; --dsh-workspace-nav-width:72px; --dsh-module-gutter:18px }
    ${hostStyle[1]}
    ${styles.join('\n')}
  </style></head><body data-dsh-desktop-ui="dsh" data-dsh-workspace-scene="workspace" data-dsh-workspace-nav-density="compact"><div id="root" class="dshWorkContent"></div><script src="renderer.js"></script></body></html>`)
  const entry = join(temporary, 'main.cjs')
  await writeFile(entry, `
    const assert = require('node:assert/strict')
    const { app, BrowserWindow } = require('electron')
    app.setPath('userData', ${JSON.stringify(join(temporary, 'profile'))})
    app.whenReady().then(async () => {
      const window = new BrowserWindow({ show:false, width:1200, height:720,
        webPreferences:{ sandbox:true, contextIsolation:true, nodeIntegration:false, backgroundThrottling:false } })
      await window.loadFile(${JSON.stringify(join(temporary, 'index.html'))})
      let scenarios = 0
      for (const width of [480, 1200]) for (const platform of ['darwin', 'win32'])
        for (const dark of [false, true]) for (const count of [40, 0]) for (const board of [false, true]) for (const more of [false, true]) {
          window.setContentSize(width, 720)
          const scenario = { width, platform, dark, count, board, more }
          const result = await window.webContents.executeJavaScript('window.scenario(' + JSON.stringify(scenario) + ')')
          console.log(JSON.stringify({ ...scenario, ...result }))
          for (const key of ['titleContained', 'introContained', 'moreTitleAligned', 'listBelowHeading', 'pageFits', 'stableHeading', 'addReachable', 'refreshReachable', 'backReachable', 'returned'])
            assert.equal(result[key], true, key + ': ' + JSON.stringify(scenario))
          assert.equal(result.installed, more ? 0 : 1)
          assert.equal(result.refreshed, more ? 0 : 1)
          assert.equal(result.background, dark ? 'rgb(35, 35, 36)' : 'rgb(255, 255, 255)')
          if (count) assert.ok(result.scrollTop > 0, 'Long installed list actually scrolls')
          scenarios++
        }
      console.log('PASS: ' + scenarios + ' native Chromium plugin page scroll scenarios')
      window.destroy()
      app.exit(0)
    }).catch(error => { console.error(error); app.exit(1) })
  `)
  const environment = { ...process.env }
  delete environment.ELECTRON_RUN_AS_NODE
  const child = spawn(createRequire(import.meta.url)('electron'), [entry], {
    env: environment, stdio: 'inherit', signal: AbortSignal.timeout(60_000)
  })
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve) })
  assert.equal(code, 0, 'Plugin page scroll verification failed')
} finally {
  await rm(temporary, { recursive: true, force: true })
}
