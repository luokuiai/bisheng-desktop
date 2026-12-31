import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { loadConfigFromFile } from 'electron-vite'
import { JSDOM } from 'jsdom'
import { parse } from 'yaml'
import { expect, it, vi } from 'vitest'
import { dispatchAppDocument, productDocument } from '../packages/dtt-desktop-enterprise/desktop/product-document'
import { writeDesktopProductPatch } from '../packages/dtt-desktop-enterprise/desktop/product-overlay'
import { mountProductTitle } from '../packages/dtt-desktop-enterprise/desktop/product-title'

it.each(['desktop', 'safe'])('uses the shipped %s metadata without duplicate registrations or vendor probes', async mode => {
  const home = await mkdtemp(join(tmpdir(), 'product-patch-'))
  try {
    const metadata = JSON.parse(await readFile('package.json', 'utf8'))
    const file = await writeDesktopProductPatch(home, mode, metadata)
    const entries = parse(await readFile(file, 'utf8'), { logLevel: 'error' })
    const plugins = entries.flatMap(row => row.insert?.map(item => item.name) ?? [])
    expect(new Set(plugins).size).toBe(plugins.length)
    if (mode === 'safe') expect(plugins).toEqual(['dsh-desktop-client-ui'])
    else {
      expect(plugins).toContain('dsh-desktop-client-ui')
      expect(plugins).toContain('dtt-desktop-ui')
      expect(plugins).toContain('dsh-desktop-enterprise')
      expect(plugins).not.toContain('dsh-desktop-settings')
      expect(entries.find(item => item.id === 'dsh-desktop-enterprise').config.workToolApproval).toBe('auto_once')
      expect(entries.find(item => item.id === 'session-query-sqlite').config.path).toBe(join(home, 'session-query.sqlite'))
    }
    for (const id of ['llm-deepseek', 'session-telemetry-otel', 'session-log-deepseek']) {
      expect(entries.find(row => row.id === id)?.disabled).toBe(true)
    }
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

it('keeps host injection and only opts recovery out of workspace layout', async () => {
  const frontendRoot = await mkdtemp(join(tmpdir(), 'product-chrome-'))
  const html = '<head><title>DeepSeek Harness</title><link rel="stylesheet" href="/desktop-workspace/a.css"></head><body>BiSheng</body>'
  try {
    await writeFile(join(frontendRoot, 'index.html'), html)
    const response = await dispatchAppDocument(new Request('dsh-app://app/'), { frontendRoot })
    const page = await response.text()
    expect(page).toContain('<head><script>globalThis.__DSH_BOOT_READY__')
    expect(page).toContain('<title>TanTan-AI</title>')
    expect(page).toContain('<body>BiSheng</body>')
    expect(page).toContain('/desktop-workspace/a.css')
    expect(productDocument(html, true)).not.toContain('/desktop-workspace/')
    const denied = await dispatchAppDocument(new Request('dsh-app://app/plugins/private'), { frontendRoot })
    expect(denied.status).toBe(503)
  } finally {
    await rm(frontendRoot, { recursive: true, force: true })
  }
})

it('preloads only the workspace chrome module on a ready desktop document', async () => {
  const frontendRoot = await mkdtemp(join(tmpdir(), 'product-preload-'))
  const target = { frontendRoot, hostUrl: 'http://127.0.0.1:4010/', cookie: 'session=fixture' }
  const policy = "script-src 'self'"
  const html = `<head><meta http-equiv="Content-Security-Policy" content="${policy}"><link rel="stylesheet" href="/desktop-workspace/workspace.css"></head>`
  const load = async (path, options = target) => {
    const url = 'dsh-app://app' + path
    const response = await dispatchAppDocument(new Request(url), options)
    expect(response.status).toBe(200)
    return new JSDOM(await response.text(), { url }).window.document
  }
  try {
    await writeFile(join(frontendRoot, 'index.html'), html)
    for (const path of ['/', '/index.html?reload=1']) {
      const document = await load(path)
      const hints = document.head.querySelectorAll('link[rel="modulepreload"]')
      expect([...hints].map(link => link.href)).toEqual(['dsh-app://app/desktop-workspace/workspace-chrome.js'])
      expect(document.head.querySelector('meta[http-equiv]').content).toBe(policy)
      expect(document.querySelector('script[src]')).toBeNull()
      expect(document.head.firstElementChild.textContent).toContain('__DSH_BOOT_READY__')
    }
    for (const offline of [{ frontendRoot }, { ...target, cookie: '' }]) {
      expect((await load('/', offline)).querySelector('link[rel="modulepreload"]')).toBeNull()
    }
    const prepared = (await load('/')).documentElement.outerHTML
    await writeFile(join(frontendRoot, 'index.html'), prepared)
    expect((await load('/')).querySelectorAll('link[rel="modulepreload"]')).toHaveLength(1)
    expect(productDocument(prepared, true)).not.toContain('/desktop-workspace/')
    await writeFile(join(frontendRoot, 'index.html'), html.replace('workspace.css', 'shared-ui/workspace.css'))
    expect((await load('/')).querySelector('link[rel="modulepreload"]')).toBeNull()
  } finally {
    await rm(frontendRoot, { recursive: true, force: true })
  }
})

it('follows navigation titles without changing the session name or document body', async () => {
  const { window } = new JSDOM('<title>DeepSeek Harness</title><main>DeepSeek Harness</main>')
  const { document } = window
  vi.stubGlobal('MutationObserver', window.MutationObserver)
  try {
    const stop = mountProductTitle(document)
    expect(document.title).toBe('TanTan-AI')
    document.title = 'BiSheng notes — DeepSeek Harness'
    await Promise.resolve()
    expect(document.title).toBe('BiSheng notes — TanTan-AI')
    expect(document.body.textContent).toBe('DeepSeek Harness')
    stop()
    document.title = 'Other'
    await Promise.resolve()
    expect(document.title).toBe('Other')
  } finally {
    vi.unstubAllGlobals()
    window.close()
  }
})

it('routes only shell imports through product adapters and preserves the native version picker', async () => {
  const { config } = await loadConfigFromFile({ command: 'build', mode: 'production' })
  const plugin = config.main.plugins.find(entry => entry.name === 'tantan-product')
  const posix = value => value.replaceAll('\\', '/')
  const shell = posix(resolve('src/main/shell/app.ts'))
  const adapter = plugin.resolveId('./product-patch', shell)
  expect(posix(adapter)).toBe(posix(resolve('packages/dtt-desktop-enterprise/desktop/product-overlay.ts')))
  expect(plugin.resolveId('./product-patch', adapter)).toBeNull()
  const identity = posix(resolve('packages/dtt-desktop-enterprise/desktop/product-identity.ts'))
  expect(posix(plugin.resolveId('./product-identity', shell))).toBe(identity)
  expect(plugin.resolveId('../../../src/main/shell/product-identity', identity)).toBeNull()
  // Windows-normalized importer ids must take the same product alias path.
  const windowsShell = shell.replaceAll('/', '\\')
  const pairing = posix(resolve('packages/dtt-desktop-enterprise/desktop/mobile-pairing.ts'))
  const mobileWindow = posix(resolve('src/main/shell/mobile-window.ts'))
  for (const importer of [mobileWindow, mobileWindow.replaceAll('/', '\\')]) {
    expect(plugin.resolveId('./mobile-pairing', importer)).toBe(pairing)
  }
  expect(plugin.resolveId('./mobile-pairing', shell)).toBeNull()
  expect(plugin.resolveId('../../../src/main/shell/mobile-pairing', pairing)).toBeNull()
  expect(posix(plugin.resolveId('./product-identity', windowsShell))).toBe(identity)
  expect(posix(plugin.resolveId('./product-patch', windowsShell))).toBe(posix(adapter))
  const about = posix(resolve('src/preload/desktop-update-ui.ts'))
  const aboutSource = await readFile(about, 'utf8')
  const { code } = plugin.transform(aboutSource, about)
  expect(code).toContain('version.textContent = `v${info.desktopVersion}`')
  expect(code).toContain('if (versionPickerOpen)')
  expect(code).not.toContain('harness-version-hint')
  expect(plugin.transform(aboutSource, about.replaceAll('/', '\\')).code).toContain('version.textContent = `v${info.desktopVersion}`')
  expect(plugin.transform(aboutSource.replaceAll('\n', '\r\n'), about.replaceAll('/', '\\')).code).toContain('version.textContent = `v${info.desktopVersion}`')
  const shellSource = await readFile(shell, 'utf8')
  for (const [source, file] of [[shellSource, shell], [shellSource.replaceAll('\n', '\r\n'), windowsShell]]) {
    const { code: main } = plugin.transform(source, file)
    expect(main).toContain("import { installContextMenu } from '../context-menu'")
    expect(main.match(/installContextMenu\(window, \(\) => legacyLocale\(menuLocale\)\)/gu)).toHaveLength(1)
  }
  const fail = { error(message) { throw new Error(message) } }
  expect(() => plugin.transform.call(fail, shellSource + '\ninstallContextMenu(window, locale)', shell)).toThrow('context menu')
  const manager = posix(resolve('packages/dtt-desktop-enterprise/desktop/safe-mode-manager.ts'))
  expect(posix(plugin.resolveId('./safe-mode-manager', windowsShell))).toBe(manager)
  expect(plugin.resolveId('./safe-mode-manager', manager)).toBeNull()
  expect(plugin.transform(shellSource, shell).code).toContain('runSafeModeManager(window.webContents, {')
  expect(plugin.transform(shellSource, shell).code).toContain('恢复报告已保存')
  expect(plugin.transform(shellSource, windowsShell).code).toContain('恢复报告已保存')
  expect(plugin.transform(shellSource.replaceAll('\n', '\r\n'), windowsShell).code).toContain('恢复报告已保存')
  const webImport = posix(resolve('src/main/web-import-view.ts'))
  expect(plugin.transform("'DeepSeek Harness 网页版数据', 'Web Harness data'", webImport.replaceAll('/', '\\')).code).toBe("'网页版数据', 'Web data'")
  const preloadApp = posix(resolve('src/preload/app.ts'))
  const preloadSource = "import { contextBridge } from 'electron'\ncontextBridge.exposeInMainWorld('dshDesktop', desktopBridge)"
  const transformedPreload = plugin.transform(preloadSource, preloadApp.replaceAll('/', '\\')).code
  expect(transformedPreload).toContain('createFileActionsBridge')
  expect(transformedPreload).toContain('if (appDocument && process.isMainFrame && !isSafeModeRenderer(process.argv)) installRendererStartup()')
  expect(() => plugin.transform.call(fail, preloadSource + preloadSource, preloadApp)).toThrow('preload bridge')
  expect(transformedPreload).toContain("if (appDocument) Object.assign(desktopBridge, { fileActions: createFileActionsBridge() })")
  expect(plugin.transform(preloadSource.replaceAll('\n', '\r\n'), preloadApp).code).toContain("if (appDocument) Object.assign(desktopBridge, { fileActions: createFileActionsBridge() })")
})

it('reveals the current workspace through the session API and refuses a removed session', async () => {
  const source = await readFile('packages/dsh-desktop-enterprise/client.js', 'utf8')
  const alert = vi.fn()
  const install = runInNewContext('(' + source.slice(source.indexOf('function installSessionFolder('),
    source.indexOf('function apply(ctx)', source.indexOf('function installSessionFolder('))) + ')',
  { settingsTranslate: key => key, window: { alert } })
  const openWorkspacePath = vi.fn(async () => ({ ok: true }))
  const state = { byId: { a: { cwd: '/example' } } }
  const menu = install({
    contextMenus: { register: menu => menu },
    sessions: { list: { getSnapshot: () => state } },
    remote: { session: { openWorkspacePath } }
  })
  const [entry] = menu.resolve({ sessionId: 'a' })
  await entry.run()
  expect(openWorkspacePath).toHaveBeenCalledWith({ path: '/example', action: 'reveal' })
  delete state.byId.a
  expect(menu.resolve({ sessionId: 'a' })).toHaveLength(0)
  await entry.run()
  expect(openWorkspacePath).toHaveBeenCalledTimes(1)
  expect(alert).toHaveBeenCalledWith('folderFailed')
})

it('only passes the manager download token to the product updater and detects changed lock lifetimes', async () => {
  const { config } = await loadConfigFromFile({ command: 'build', mode: 'production' })
  const plugin = config.main.plugins.find(entry => entry.name === 'tantan-product')
  const manager = resolve('src/main/update/update-manager.ts').replaceAll('\\', '/')
  const adapter = resolve('packages/dtt-desktop-enterprise/desktop/update-consent.ts')
  const source = (await readFile(manager, 'utf8')).replaceAll('\r\n', '\n')
  for (const [file, text] of [[manager, source], [manager.replaceAll('/', '\\'), source.replaceAll('\n', '\r\n')]]) {
    expect(resolve(plugin.resolveId('./update-state', file))).toBe(adapter)
    const { code } = plugin.transform(text, file)
    expect(code).toContain('reduceUpdateStatus(status, event, activeDownload)')
    expect(code).toContain('finishDownload()')
    expect(code).toContain('recheckAfterDownload(')
  }
  expect(plugin.resolveId('./update-state', adapter)).toBeNull()
  const fail = { error(message) { throw new Error(message) } }
  expect(() => plugin.transform.call(fail, source.replace('    downloading = false', '    release()'), manager)).toThrow('update lifecycle')
  expect(() => plugin.transform.call(fail, source + '\n    downloading = false\n', manager)).toThrow('update lifecycle')
})
