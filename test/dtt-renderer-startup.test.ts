import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { buildSync } from 'esbuild'
import { expect, it, onTestFinished, vi } from 'vitest'

// Execute the isolated preload with a real DOM, including resource error capture.
const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
  JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis }
}
const source = buildSync({
  entryPoints: ['packages/dtt-desktop-enterprise/desktop/preload/renderer-startup.ts'],
  bundle: true, platform: 'node', format: 'cjs', write: false, external: ['electron']
}).outputFiles[0]?.text

function fixture(options: { url?: string; safe?: boolean; frame?: boolean; locale?: string } = {}) {
  if (!source) throw new Error('Missing startup bundle')
  const { window } = new JSDOM('<main id="root"></main>', { url: options.url ?? 'dsh-app://app/' })
  const { document, HTMLScriptElement, MutationObserver } = window
  const root = document.querySelector('main')
  if (!root) throw new Error('Missing boot root')
  vi.useFakeTimers()
  onTestFinished(() => {
    window.dispatchEvent(new window.Event('pagehide'))
    window.close()
    vi.useRealTimers()
  })
  const reload = vi.fn()
  const argv = ['--dsh-product-name=TanTan-AI']
  if (options.safe) argv.push('--dsh-desktop-safe-mode')
  const invoke = vi.fn(async () => ({ languages: ['en'], preference: options.locale ?? 'zh' }))
  const entry: { exports: { installRendererStartup?: () => void } } = { exports: {} }
  runInNewContext(source, {
    module: entry, document, window, MutationObserver, HTMLScriptElement, URL, console,
    location: { ...window.location, reload }, process: { argv, isMainFrame: !options.frame },
    setTimeout, clearTimeout,
    require(name: string) {
      if (name !== 'electron') throw new Error('Unexpected preload dependency ' + name)
      return { ipcRenderer: { invoke } }
    }
  })
  const install = entry.exports.installRendererStartup
  if (!install) throw new Error('Missing startup guard')
  install()
  function error(src = '/assets/index-QA_123.js') {
    const script = document.createElement('script')
    script.type = 'module'
    script.src = src
    document.head.appendChild(script)
    script.dispatchEvent(new window.Event('error'))
  }
  return {
    window, root, install, reload, error, invoke,
    status: () => document.getElementById('dtt-renderer-startup'),
    retry: () => document.querySelector('button')
  }
}

it.each([
  { url: 'dsh-app://app/plugins/' }, { url: 'dsh-app://other/' }, { url: 'https://app/' },
  { url: 'file:///splash.html' }, { frame: true }, { safe: true }
])('does not take over any non-workspace document or Safe Mode %j', async options => {
  const f = fixture(options)
  f.error('dsh-app://app/assets/index-test.js')
  await vi.advanceTimersByTimeAsync(21000)
  expect(f.status()).toBeNull()
  expect(f.invoke).not.toHaveBeenCalled()
})

it('keeps a fast mount untouched, even if an unrelated asset later fails', async () => {
  const f = fixture()
  f.root.appendChild(f.window.document.createElement('div'))
  await vi.advanceTimersByTimeAsync(1000)
  f.error()
  expect(f.status()).toBeNull()
  expect(f.invoke).not.toHaveBeenCalled()
})

it('waits a second, then lets a stalled user retry once without any automatic reload', async () => {
  const f = fixture()
  f.install()
  await vi.advanceTimersByTimeAsync(999)
  expect(f.status()).toBeNull()
  await vi.advanceTimersByTimeAsync(1)
  expect(f.status()?.textContent).toContain('正在启动 TanTan-AI')
  expect(f.retry()).toBeNull()
  await vi.advanceTimersByTimeAsync(19000)
  expect(f.status()?.textContent).toContain('启动时间较长')
  expect(f.reload).not.toHaveBeenCalled()
  expect(f.retry()?.textContent).toBe('重试')
  f.retry()?.click()
  f.retry()?.click()
  expect(f.reload).toHaveBeenCalledTimes(1)
  expect(f.invoke).toHaveBeenCalledTimes(1)
})

it('reports only the local entry script failure immediately and never replaces it with a delay', async () => {
  const f = fixture({ locale: 'en', url: 'dsh-app://app/index.html' })
  for (const src of ['https://app/assets/index-test.js', '/assets/icons.js', '/plugins/index-x.js']) f.error(src)
  f.window.dispatchEvent(new f.window.Event('error'))
  expect(f.status()).toBeNull()
  f.error()
  await vi.advanceTimersByTimeAsync(0)
  expect(f.status()?.textContent).toContain('Could not load the workspace')
  await vi.advanceTimersByTimeAsync(21000)
  expect(f.status()?.textContent).toContain('Could not load the workspace')
  expect(f.retry()?.textContent).toBe('Retry')
  f.retry()?.click()
  expect(f.reload).toHaveBeenCalledTimes(1)
})

it('releases the document to the first real boot or error UI, without waiting for DOMContentLoaded', async () => {
  const f = fixture()
  f.root.remove()
  await vi.advanceTimersByTimeAsync(1200)
  f.window.document.body.appendChild(f.root)
  await vi.advanceTimersByTimeAsync(0)
  expect(f.status()).not.toBeNull()
  f.root.textContent = 'Boot diagnostics'
  await vi.advanceTimersByTimeAsync(0)
  expect(f.status()).toBeNull()
  f.root.replaceChildren()
  f.error()
  await vi.advanceTimersByTimeAsync(30000)
  expect(f.status()).toBeNull()
})

it('cleans up before navigating away, including during an outstanding language read', async () => {
  const f = fixture()
  f.error()
  f.window.dispatchEvent(new f.window.Event('pagehide'))
  f.error()
  await vi.advanceTimersByTimeAsync(21000)
  expect(f.status()).toBeNull()
  expect(f.reload).not.toHaveBeenCalled()
})
