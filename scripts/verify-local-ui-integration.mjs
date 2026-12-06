/** Embed migrated source components in Desktop's shipped shell and real Electron. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const source = process.argv[2] && resolve(process.argv[2])
assert.ok(source, 'Usage: node scripts/verify-local-ui-integration.mjs <dsh-client-ui> [desktop-with-dependencies]')
const toolsRoot = resolve(process.argv[3] ?? root)
const require = createRequire(join(toolsRoot, 'package.json'))
const { build } = require('esbuild')
const { transform } = require('lightningcss')
const electron = require('electron')
const modules = join(toolsRoot, 'node_modules/@deepseek-ai')
const frontend = join(modules, 'dsh-web-frontend/dist')
await mkdir(join(root, '.build'), { recursive: true })
const work = await mkdtemp(join(root, '.build/local-ui-integration-'))
const artifacts = join(root, 'artifacts', `local-ui-integration-${Date.now()}`)
await mkdir(artifacts, { recursive: true })
// Use a loopback origin for ESM chunks, keeping Electron's sandbox and web
// security enabled. Only renderer files and the shipped JS chunk tree are served.
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    const entry = new Map([['/', 'index.html'], ['/shared.js', 'shared.js'], ['/renderer.js', 'renderer.js']]).get(pathname)
    let file
    if (entry) file = join(work, entry)
    else if (pathname.startsWith('/desktop-workspace/') && pathname.endsWith('.js')) {
      const directory = join(frontend, 'desktop-workspace')
      const candidate = resolve(directory, pathname.slice('/desktop-workspace/'.length))
      if (candidate.startsWith(directory + '/')) file = candidate
    }
    if (!file) { response.writeHead(404); response.end(); return }
    const bytes = await readFile(file)
    response.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8' })
    response.end(bytes)
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500)
    response.end()
  }
})
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
const address = server.address()
assert.ok(address && typeof address === 'object')
const origin = `http://127.0.0.1:${address.port}`

try {
  const html = await readFile(join(frontend, 'index.html'), 'utf8')
  const entry = html.match(/<script[^>]*src="([^"?]+)/)?.[1]
  assert.ok(entry, 'Shipped Harness shell entry exists')
  await build({ entryPoints: [join(frontend, entry)], bundle: true, format: 'iife', outfile: join(work, 'shared.js') })
  const shellSheets = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"?]+)[^"]*"/g)]
    .map(match => match[1]).filter(path => path.startsWith('./assets/'))
  assert.ok(shellSheets.length > 0, 'Shipped shell reset and global CSS exist')
  const shellCss = (await Promise.all(shellSheets.map(path => readFile(join(frontend, path), 'utf8')))).join('\n')
  const themeSheets = ['base', 'corner-shape', 'design-platform', 'focus', 'onboarding', 'scrollbar', 'gradient-shadow-text', 'shiki']
  const sourceThemeCss = (await Promise.all(themeSheets.map(name => readFile(join(source, 'packages/client/ui-theme/src/styles', name + '.css'), 'utf8')))).join('\n')
  const boardCss = await readFile(join(frontend, 'desktop-workspace/workspace.css'), 'utf8')
  const hostCss = await readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static/host.css'), 'utf8')
  const primitives = await readFile(join(modules, 'dsh-client-ui-primitives/lib/index.js'), 'utf8')
  const exportList = primitives.match(/export \{([^}]+)\}/)?.[1]
  assert.ok(exportList, 'Shipped primitives exports exist')
  const hostExports = {
    react: Object.keys(require('react')),
    'react/jsx-runtime': Object.keys(require('react/jsx-runtime')),
    'react-dom': Object.keys(require('react-dom')),
    'react-dom/client': Object.keys(require('react-dom/client')),
    '@deepseek-ai/dsh-client-ui-primitives': exportList.split(',').map(name => name.trim().split(/\s+as\s+/).at(-1)),
  }
  const contents = `
    import React from 'react'
    import { createRoot } from 'react-dom/client'
    import { ReferenceIconRegular } from ${JSON.stringify(join(source, 'packages/client/ui-primitives/src/ReferenceIcon.tsx'))}
    import { Modal } from ${JSON.stringify(join(source, 'packages/client/ui-primitives/src/Modal.tsx'))}
    import { Menu } from ${JSON.stringify(join(source, 'packages/client/ui-primitives/src/Menu.tsx'))}
    import { FileCard } from ${JSON.stringify(join(source, 'packages/client/ui-attachment/src/FileCard.tsx'))}
    import { FontSizeRow } from ${JSON.stringify(join(source, 'packages/client/ui-theme/src/client/FontSizeRow.tsx'))}
    import { PluginsSettingsSection } from ${JSON.stringify(join(source, 'packages/client/ui-settings-plugins/src/client/PluginsSettingsSection.tsx'))}
    import { MenuView } from ${JSON.stringify(join(source, 'packages/client/ui-input-trigger/src/client/MenuView.tsx'))}
    import { SettingsPanel } from ${JSON.stringify(join(source, 'packages/client/ui-settings-general/src/client/SettingsRoot.tsx'))}
    import { menuReduce } from ${JSON.stringify(join(source, 'packages/client/ui-input-trigger/src/core/menu.ts'))}
    const controlsRoot = ${JSON.stringify(origin + '/desktop-workspace/')}
    const { bindHost } = await import(controlsRoot + 'host-runtime.js')
    bindHost(id => {
      if (!(id in window.fixtureModules)) throw new Error('Missing shared module ' + id)
      return window.fixtureModules[id]
    })
    const { settingsControls } = await import(controlsRoot + 'settings-controls.js')
    const h = React.createElement
    const root = createRoot(document.getElementById('fixture'))
    let fontSize = 14
    let locale = 'en'
    let menuOpen = false
    let modalOpen = true
    let fullPanelOpen = false
    let panelSection = 'general'
    const events = []
    const headers = new Map()
    let menuState = { open: true, hit: { trigger: '/' }, generation: 1,
      groups: [{ source: 'command', status: 'ready', showGroupTitle: false,
        items: Array.from({ length: 20 }, (_, index) => ({ name: 'command-' + index, label: 'Command ' + index })) }],
      highlight: { source: 'command', index: 0 } }
    const rows = [{ id: 'first', label: 'One', order: 1 }, { id: 'second', label: 'Two', order: 2 }]
    function t(key) {
      const copy = { 'fontSize.text.title': locale === 'zh' ? '字号' : 'Font size',
        'fontSize.text.description': locale === 'zh' ? '默认文字大小' : 'Default text size',
        'fontSize.unit': 'px', tabs: locale === 'zh' ? '插件设置' : 'Plugin settings',
        title: locale === 'zh' ? '插件页面' : 'Plugin pages',
        intro: locale === 'zh' ? '切换页签后保留输入的草稿。' : 'Drafts remain available after switching tabs.',
        'first': locale === 'zh' ? '第一项' : 'One', 'second': locale === 'zh' ? '第二项' : 'Two' }
      return copy[key] ?? key
    }
    function Panel({ id }) {
      const [value, setValue] = React.useState('')
      return h('input', { id: 'draft-' + id, 'aria-label': 'Draft ' + id,
        placeholder: locale === 'zh' ? '输入测试草稿' : 'Enter a test draft', value, onChange: event => setValue(event.target.value) })
    }
    function Demo() {
      return h(React.Fragment, null,
        h('header', null, h(ReferenceIconRegular, { kind: 'skill', size: 24 }), h(ReferenceIconRegular, { kind: 'tool', size: 24 }),
          h('button', { id: 'menu-toggle', onClick() { menuOpen = !menuOpen; render() } }, 'Toggle menu')),
        h(Menu, { open: menuOpen, animatePresence: true, listClassName: 'source-menu',
          anchor: h('span', null), items: [{ id: 'choose', label: 'Source action' }],
          onSelect: id => { events.push(id); menuOpen = false; render() }, onClose: () => { menuOpen = false; render() } }),
        h(FileCard, { name: 'report.pdf', bytes: 123, state: 'ready',
          labels: { label: 'Preview report', remove: 'Remove report', retry: 'Retry report', uploading: 'Uploading', failed: 'Failed' },
          onOpen: () => events.push('preview'), onRemove: () => events.push('remove'), onRetry: () => events.push('retry') }),
        !modalOpen && !fullPanelOpen && h('div', { id: 'composer-fixture', 'data-composer-card': '', style: { position: 'relative', marginTop: 460, height: 44, width: 280 } },
          h(MenuView, { menu: { subscribe: () => () => {}, getSnapshot: () => menuState },
            headers: { subscribe: () => () => {}, getSnapshot: () => headers },
            onPick: (source, index) => events.push('pick-' + index), onCrumb() {},
            onHover: (source, index) => { menuState = menuReduce(menuState, { type: 'hover', source, index }); render() },
            onDismiss() {}, t })),
        h(Modal, { open: modalOpen, title: locale === 'zh' ? '本地源码嵌入测试' : 'Local source integration', closeLabel: 'Close test', onClose() {} },
          h(FontSizeRow, { role: 'text', t, controls: settingsControls,
            useStore: read => read({ fontSizes: { text: fontSize } }), setFontSize: value => { fontSize = value; events.push('font-' + value); render() } }),
          h(PluginsSettingsSection, { t, controls: settingsControls, useTabs: read => read(rows.map(row => ({ ...row, label: t(row.id) }))),
            renderSlot: (name, owner, options) => name === 'settings.plugins.layout' ? options.fallback : h(Panel, { id: options.only }) })),
        h(SettingsPanel, { open: fullPanelOpen, activeId: panelSection, actionItems: [],
          rows: [{ id: 'general', label: locale === 'zh' ? '通用' : 'General', order: 0 }, { id: 'plugins', label: locale === 'zh' ? '插件' : 'Plugins', order: 1 }],
          onSelect: id => { panelSection = id; render() }, onClose: () => { fullPanelOpen = false; render() },
          renderSlot: (name, owner, options) => {
            if (name === 'settings.controls') return owner.open ? owner.render(settingsControls) : null
            if (name === 'settings.header') return locale === 'zh' ? '设置' : 'Settings'
            if (name === 'settings.close') return locale === 'zh' ? '关闭设置' : 'Close settings'
            if (name === 'settings.section') return options.only === 'general'
              ? h(FontSizeRow, { role: 'text', t, controls: owner.controls,
                useStore: read => read({ fontSizes: { text: fontSize } }), setFontSize: value => { fontSize = value; render() } })
              : h(PluginsSettingsSection, { t, controls: owner.controls, useTabs: read => read(rows),
                renderSlot: (slot, props, opts) => slot === 'settings.plugins.layout' ? opts.fallback : h(Panel, { id: opts.only }) })
            return options?.fallback ?? null
          } }))
    }
    function render() { root.render(h(Demo)) }
    window.localUi = {
      events, get fontSize() { return fontSize },
      configure(options) {
        locale = options.locale
        document.body.toggleAttribute('data-ds-dark-theme', options.dark)
        document.documentElement.classList.toggle('dark', options.dark)
        document.documentElement.style.colorScheme = options.dark ? 'dark' : 'light'
        document.documentElement.lang = locale
        render()
      },
      hover(index) { menuState = menuReduce(menuState, { type: 'hover', source: 'command', index }); render() },
      move() { menuState = menuReduce(menuState, { type: 'move', dir: 1 }); render() },
      openMenu() { menuOpen = true; render() }, closeMenu() { menuOpen = false; render() },
      closeDialog() { modalOpen = false; render() },
      openSettingsPanel() { fullPanelOpen = true; render() },
      menuStats() {
        const surface = document.querySelector('[data-trigger-menu]')
        const viewport = surface.querySelector('[role="listbox"]')
        const selected = surface.querySelector('[aria-selected="true"]')
        const listBounds = viewport.getBoundingClientRect()
        const rowBounds = selected.getBoundingClientRect()
        return { scrollTop: viewport.scrollTop, documentScroll: document.scrollingElement.scrollTop,
          rowVisible: rowBounds.top >= listBounds.top - 1 && rowBounds.bottom <= listBounds.bottom + 1,
          overlapsFileCard: surface.getBoundingClientRect().top < document.querySelector('button[aria-label="Preview report"]').parentElement.getBoundingClientRect().bottom }
      },
      visuals() {
        const dialog = document.querySelector('[role="dialog"]')
        const style = getComputedStyle(dialog)
        const luminance = color => {
          const rgb = color.match(/[0-9.]+/g).slice(0, 3).map(Number).map(value => {
            value /= 255
            return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4
          })
          return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722
        }
        const background = luminance(style.backgroundColor)
        const colors = [style.color, ...[...dialog.querySelectorAll('[role="tab"]')].map(tab => getComputedStyle(tab).color)]
        const bounds = dialog.getBoundingClientRect()
        return { bodyBackground: getComputedStyle(document.body).backgroundColor,
          bodyLuminance: luminance(getComputedStyle(document.body).backgroundColor),
          dialogBackground: style.backgroundColor, radius: Number.parseFloat(style.borderTopLeftRadius),
          minimumTextContrast: Math.min(...colors.map(color => {
            const foreground = luminance(color)
            return (Math.max(background, foreground) + .05) / (Math.min(background, foreground) + .05)
          })),
          bounds: { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom },
          viewport: { width: innerWidth, height: innerHeight },
          overflow: document.documentElement.scrollHeight > innerHeight }
      },
      setDraft(value) {
        const input = document.getElementById('draft-first')
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
    }
    render()
    window.localUiReady = true
  `
  const bundled = await build({
    stdin: { contents, resolveDir: root, loader: 'js' }, bundle: true, write: false,
    format: 'esm', platform: 'browser', jsx: 'automatic', target: 'es2022', metafile: true,
    nodePaths: [join(toolsRoot, 'node_modules')], tsconfigRaw: { compilerOptions: { jsx: 'react-jsx', target: 'ES2022' } },
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'shipped-host-modules', setup(build) {
      build.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-dom(?:\/client)?|@deepseek-ai\/dsh-client-ui-primitives)$/ }, ({ path }) => ({ path, namespace: 'host' }))
      build.onLoad({ filter: /.*/, namespace: 'host' }, ({ path }) => ({ contents:
        'const host = window.fixtureModules[' + JSON.stringify(path) + ']; export default host;\n' +
        hostExports[path].filter(name => name !== 'default' && /^[a-zA-Z_$][\w$]*$/.test(name)).map(name => 'export const ' + name + ' = host[' + JSON.stringify(name) + '];').join('\n') }))
    } }, { name: 'source-css', setup(build) {
      build.onLoad({ filter: /\.module\.css$/ }, async ({ path }) => {
        const { code, exports } = transform({ filename: path, code: await readFile(path), cssModules: { pattern: '[hash]_[local]' } })
        const classes = Object.fromEntries(Object.entries(exports ?? {}).map(([key, value]) => [key, value.name]))
        return { loader: 'js', contents: 'const style = document.createElement("style"); style.dataset.localUiSource = ' + JSON.stringify(path.slice(source.length + 1)) + '; style.textContent = ' + JSON.stringify(code.toString()) + '; document.head.append(style); export default ' + JSON.stringify(classes) }
      })
    } }],
  })
  await writeFile(join(work, 'renderer.js'), bundled.outputFiles[0].text)
  const sourceFiles = Object.keys(bundled.metafile.inputs).filter(path => resolve(root, path).startsWith(source + '/'))
  assert.ok(sourceFiles.some(path => path.endsWith('Menu.tsx')) && sourceFiles.some(path => path.endsWith('MenuView.tsx')), 'Migrated source is actually bundled')
  await writeFile(join(artifacts, 'build-inputs.json'), JSON.stringify({
    sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: source, encoding: 'utf8' }).trim(),
    sourceDirty: execFileSync('git', ['status', '--porcelain'], { cwd: source, encoding: 'utf8' }).trim().length > 0,
    rendererSha256: createHash('sha256').update(bundled.outputFiles[0].text).digest('hex'),
    sourceThemeSha256: createHash('sha256').update(sourceThemeCss).digest('hex'),
    sharedShellSha256: createHash('sha256').update(await readFile(join(work, 'shared.js'))).digest('hex'),
    sourceFiles: sourceFiles.map(path => resolve(root, path).slice(source.length + 1)),
    scope: 'source components + shipped shell modules and Desktop settings controls; fixture stores',
  }, null, 2))
  await writeFile(join(work, 'index.html'), `<!doctype html><meta charset="UTF-8"><title>Local UI integration</title>
    <style>${shellCss}${sourceThemeCss}${boardCss}${hostCss}
      body{box-sizing:border-box;margin:0;padding:24px;height:auto;min-height:100vh;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
      #fixture{font-family:var(--dsw-font-family);font-size:14px;line-height:1.5}
      #fixture>header{align-items:center}
      header{display:flex;gap:16px;margin-bottom:16px}.source-menu{animation:source-in 40ms}
      .source-menu[data-exiting]{animation:source-out 100ms}@keyframes source-out{to{opacity:0}}@keyframes source-in{from{opacity:0}}
    </style><div id="root" hidden></div><div id="fixture"></div>
    <script>window.__ModuleLoader__={create(options){window.fixtureModules=options.staticModules;return{manifest:{plugins:[{id:'fixture',immediately:true}]},prefetch:()=>new Promise(()=>{})}}}</script>
    <script src="shared.js"></script><script type="module" src="renderer.js"></script>`)
  await writeFile(join(work, 'main.cjs'), `
    const assert = require('node:assert/strict')
    const { writeFile } = require('node:fs/promises')
    const { join } = require('node:path')
    const { app, BrowserWindow } = require('electron')
    app.setPath('userData', ${JSON.stringify(join(work, 'profile'))})
    const errors = []
    app.whenReady().then(async () => {
      const win = new BrowserWindow({ show: false, width: 1000, height: 800, webPreferences: { sandbox: true } })
      win.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message) })
      win.webContents.on('render-process-gone', (_, details) => errors.push(JSON.stringify(details)))
      const run = async code => {
        try { return await win.webContents.executeJavaScript(code) }
        catch (error) { console.error('Failed fixture expression: ' + code); throw error }
      }
      const step = async code => { await run(code); await run('new Promise(resolve => setTimeout(resolve, 180))') }
      await win.loadURL(${JSON.stringify(origin)})
      for (let count = 0; count < 100 && !await run('Boolean(window.localUiReady)'); count++) await run('new Promise(resolve => setTimeout(resolve, 50))')
      assert.ok(await run('Boolean(window.localUiReady)'), 'Source renderer became ready: ' + errors.join('; '))
      assert.ok(await run('Boolean(document.querySelector("[data-dsh-modal-close]"))'), 'Source modal close marker exists')
      const cases = []
      for (const width of [760, 1100]) for (const locale of ['en', 'zh']) for (const dark of [false, true]) {
        win.setContentSize(width, 800)
        await step('localUi.configure(' + JSON.stringify({ locale, dark }) + ')')
        const fontLabel = locale === 'zh' ? '字号' : 'Font size'
        const trigger = '[role="dialog"] button[aria-label="' + fontLabel + '"]'
        assert.ok(await run('Boolean(document.querySelector(' + JSON.stringify(trigger) + '))'), 'Desktop font selector embedded')
        await step('document.querySelector(' + JSON.stringify(trigger) + ').click()')
        assert.ok(await run('Boolean(document.querySelector("[role=listbox]"))'), 'Real Desktop Select opened')
        await step('document.querySelectorAll("[role=option]").forEach(item => { if(item.textContent.trim()==="16") item.click() })')
        assert.equal(await run('localUi.fontSize'), 16, 'Source callback received real control selection')
        assert.ok(await run('document.querySelectorAll("style[data-local-ui-source]").length > 0'), 'Source CSS installed')
        const visuals = await run('localUi.visuals()')
        assert.ok(dark ? visuals.bodyLuminance < .2 : visuals.bodyLuminance > .7, 'Actual palette matches theme: ' + JSON.stringify(visuals))
        assert.ok(visuals.minimumTextContrast >= 3, 'Dialog and tab text remains readable: ' + JSON.stringify(visuals))
        assert.ok(visuals.radius > 0, 'Source theme radius tokens resolve')
        assert.ok(visuals.bounds.left >= 12 && visuals.bounds.right <= visuals.viewport.width - 12 && visuals.bounds.top >= 12 && visuals.bounds.bottom <= visuals.viewport.height - 12, 'Dialog fits viewport')
        assert.equal(visuals.overflow, false, 'Test layout has no unintended document overflow')
        const image = await win.webContents.capturePage()
        const name = 'ui-' + width + '-' + locale + '-' + (dark ? 'dark' : 'light') + '.png'
        await writeFile(join(${JSON.stringify(artifacts)}, name), image.toPNG())
        cases.push({ width, locale, dark, screenshot: name, visuals })
      }
      await step('localUi.setDraft("retained draft")')
      await step('document.querySelectorAll("[role=tab]")[1].click()')
      await step('document.querySelectorAll("[role=tab]")[0].click()')
      assert.equal(await run('document.getElementById("draft-first").value'), 'retained draft', 'Visited source panel retains state with Desktop tabs')
      // The modal isolates its siblings; close it only for the remaining fixture cases.
      await step('localUi.closeDialog()')
      assert.equal((await run('localUi.menuStats()')).overlapsFileCard, false, 'Candidate list fits its reserved test area')
      await run('document.querySelector("[data-trigger-menu] [role=listbox]").scrollTop = 80')
      await step('localUi.hover(17)')
      assert.equal((await run('localUi.menuStats()')).scrollTop, 80, 'Pointer highlight preserves native list scroll')
      await step('localUi.move()')
      const menuStats = await run('localUi.menuStats()')
      assert.ok(menuStats.scrollTop > 80 && menuStats.rowVisible, 'Keyboard reveals active row inside native list')
      assert.equal(menuStats.documentScroll, 0, 'Keyboard movement does not scroll the document')
      await writeFile(join(${JSON.stringify(artifacts)}, 'ui-candidate-menu.png'), (await win.webContents.capturePage()).toPNG())
      await step('[...document.querySelectorAll("button")].find(button => button.getAttribute("aria-label") === "Preview report").click()')
      assert.ok(await run('localUi.events.includes("preview")'), 'Source file preview action invoked')
      await step('localUi.openMenu()')
      await run('localUi.closeMenu()')
      assert.ok(await run('document.querySelector(".source-menu").inert'), 'Source menu is inert during real Chromium exit')
      await step('localUi.openMenu()')
      assert.ok(await run('Boolean(document.querySelector(".source-menu"))'), 'Reopened menu survives old animation')
      await step('localUi.closeMenu()')
      assert.equal(await run('Boolean(document.querySelector(".source-menu"))'), false, 'Exit surface removed')
      await step('localUi.openSettingsPanel()')
      assert.equal(await run('document.querySelector("[data-dsh-settings-section]").dataset.dshSettingsSection'), 'general', 'Migrated settings shell activated')
      await step('document.querySelectorAll("[data-dsh-settings-nav-entry]")[1].click()')
      assert.equal(await run('document.querySelector("[data-dsh-settings-section]").dataset.dshSettingsSection'), 'plugins', 'Native navigation switches section')
      assert.equal(await run('document.querySelectorAll("[role=dialog]").length'), 1, 'Only one settings dialog is mounted')
      await writeFile(join(${JSON.stringify(artifacts)}, 'ui-settings-shell.png'), (await win.webContents.capturePage()).toPNG())
      await step('document.querySelector("[data-dsh-settings-close]").click()')
      assert.equal(await run('Boolean(document.querySelector("[data-dsh-settings-overlay]"))'), false, 'Source settings shell closes and releases its layer')
      assert.deepEqual(errors, [], 'No browser errors')
      const result = { platform: process.platform, electron: process.versions.electron, cases,
        checks: ['source-css', 'shipped-react', 'real-desktop-select', 'actual-theme-palette', 'text-contrast', 'radius-tokens', 'dialog-bounds', 'no-document-overflow', 'tab-draft-retention', 'native-menu-scroll', 'no-menu-overlap', 'file-preview', 'menu-exit-inert', 'menu-reopen', 'source-settings-shell', 'settings-navigation', 'single-settings-dialog', 'settings-close'],
        scope: 'Native Chromium component integration with shipped Harness shell and Desktop controls; no full application dependency switch' }
      await writeFile(join(${JSON.stringify(artifacts)}, 'result.json'), JSON.stringify(result, null, 2))
      console.log(JSON.stringify(result))
      win.destroy(); app.exit(0)
    }).catch(error => { console.error(error); console.error(errors); app.exit(1) })
  `)
  const env = { ...process.env, DSH_HOME: join(work, 'dsh-home') }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(electron, [join(work, 'main.cjs')], { env, stdio: 'inherit', signal: AbortSignal.timeout(90_000) })
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve) })
  assert.equal(code, 0, 'Native local UI integration passed')
  console.log('Integration artifacts: ' + artifacts)
} finally {
  server.closeAllConnections()
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  await rm(work, { recursive: true, force: true })
}
