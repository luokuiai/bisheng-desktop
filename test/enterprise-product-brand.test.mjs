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
  expect(plugin.transform(shellSource, shell).code).toContain('恢复报告已保存')
  expect(plugin.transform(shellSource, windowsShell).code).toContain('恢复报告已保存')
  expect(plugin.transform(shellSource.replaceAll('\n', '\r\n'), windowsShell).code).toContain('恢复报告已保存')
  const webImport = posix(resolve('src/main/web-import-view.ts'))
  expect(plugin.transform("'DeepSeek Harness 网页版数据', 'Web Harness data'", webImport.replaceAll('/', '\\')).code).toBe("'网页版数据', 'Web data'")
  const preloadApp = posix(resolve('src/preload/app.ts'))
  const preloadSource = "import { contextBridge } from 'electron'\ncontextBridge.exposeInMainWorld('dshDesktop', desktopBridge)"
  const transformedPreload = plugin.transform(preloadSource, preloadApp.replaceAll('/', '\\')).code
  expect(transformedPreload).toContain('createFileActionsBridge')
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
