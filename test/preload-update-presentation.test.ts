import { afterEach, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'
import type { UpdateStatus } from '../src/shared/contracts'

type TestDom = { window: Window & typeof globalThis }
// jsdom's runtime is already used by the preload UI tests; declarations are not shipped.
const { JSDOM } = createRequire(import.meta.url)('jsdom') as { JSDOM: new (html: string, options: { pretendToBeVisual: boolean }) => TestDom }
const ipc = vi.hoisted(() => ({ handlers: new Map<string, (event: unknown, value: unknown) => void>() }))
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: vi.fn() },
  webFrame: { executeJavaScript: vi.fn(), getZoomFactor: () => 1 },
  webUtils: { getPathForFile: () => '' },
  ipcRenderer: {
    on: (channel: string, listener: (event: unknown, value: unknown) => void) => ipc.handlers.set(channel, listener),
    removeListener: (channel: string) => ipc.handlers.delete(channel),
    sendSync: () => ({}),
    invoke: async (channel: string) => channel === 'updates:status'
      ? { phase: 'idle', currentVersion: '1.1.9', manual: false }
      : {}
  }
}))

let dom: TestDom | undefined
afterEach(async () => {
  dom?.window.dispatchEvent(new dom.window.Event('unload'))
  dom?.window.close()
  // Closing jsdom queues child-list observer deliveries; flush them before
  // removing browser globals used by the real preload callbacks.
  await Promise.resolve()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function mount() {
  vi.resetModules()
  ipc.handlers.clear()
  dom = new JSDOM('<!doctype html><html lang="zh"><body><div data-dsh-sidebar-root></div></body></html>', { pretendToBeVisual: true })
  const roots = new Map<Element, ShadowRoot>()
  const original = dom.window.Element.prototype.attachShadow
  vi.spyOn(dom.window.Element.prototype, 'attachShadow').mockImplementation(function (this: Element, init) {
    const shadow = original.call(this, init)
    roots.set(this, shadow)
    return shadow
  })
  vi.stubGlobal('window', dom.window)
  vi.stubGlobal('document', dom.window.document)
  vi.stubGlobal('navigator', dom.window.navigator)
  vi.stubGlobal('location', dom.window.location)
  vi.stubGlobal('HTMLElement', dom.window.HTMLElement)
  vi.stubGlobal('Element', dom.window.Element)
  vi.stubGlobal('MutationObserver', dom.window.MutationObserver)
  // Sidebar placement is unrelated to update IPC delivery. Keep its queued
  // frames inert so jsdom teardown cannot run them against a closed window.
  dom.window.requestAnimationFrame = vi.fn(() => 0)
  vi.stubGlobal('requestAnimationFrame', dom.window.requestAnimationFrame)
  dom.window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  await import('../src/preload/index')
  await Promise.resolve()
  const host = document.getElementById('dsh-desktop-update-root')
  if (!host) throw new Error('Production preload did not mount the update UI')
  const shadow = roots.get(host)
  if (!shadow) throw new Error('Missing update shadow root')
  return {
    host, shadow,
    emit: (phase: UpdateStatus['phase'], extra: Partial<UpdateStatus> = {}) => ipc.handlers.get('updates:status-changed')?.({}, {
      currentVersion: '1.1.9', manual: false, presentationId: 0, phase, ...extra
    }),
    close: () => shadow.querySelector<HTMLButtonElement>('.close')?.click()
  }
}

it('keeps a newly requested result visible after closing the same version in the production preload', async () => {
  const ui = await mount()
  ui.emit('available', { availableVersion: '1.2.0' })
  ui.close()
  expect(ui.host.style.display).toBe('none')
  ui.emit('checking', { manual: true, presentationId: 1 })
  expect(ui.host.style.display).toBe('block')
  ui.emit('available', { manual: true, presentationId: 1, availableVersion: '1.2.0' })
  expect(ui.host.style.display).toBe('block')
  expect(ui.shadow.textContent).toContain('1.2.0')
  ui.close()
  ui.emit('available', { manual: true, presentationId: 1, availableVersion: '1.2.0' })
  expect(ui.host.style.display).toBe('none')
  ui.emit('available', { manual: true, presentationId: 2, availableVersion: '1.2.0' })
  expect(ui.host.style.display).toBe('block')
})

it('reopens a dismissed transient result on a new check, but keeps its repeated events dismissed', async () => {
  const ui = await mount()
  ui.emit('checking', { manual: true, presentationId: 1 })
  ui.emit('up-to-date', { manual: true, presentationId: 1 })
  ui.close()
  ui.emit('checking', { manual: true, presentationId: 2 })
  ui.emit('up-to-date', { manual: true, presentationId: 2 })
  expect(ui.host.style.display).toBe('block')
  ui.close()
  ui.emit('up-to-date', { manual: true, presentationId: 2 })
  expect(ui.host.style.display).toBe('none')
})

it('offers the same version after a fresh login while periodic checks respect the current dismissal', async () => {
  const ui = await mount()
  ui.emit('available', { availableVersion: '1.2.0' })
  ui.close()
  ui.emit('available', { availableVersion: '1.2.0', source: 'runtime' })
  expect(ui.host.style.display).toBe('none')
  ui.emit('checking', { source: 'startup', presentationId: 1 })
  expect(ui.host.style.display).toBe('none')
  ui.emit('available', { source: 'startup', presentationId: 1, availableVersion: '1.2.0' })
  expect(ui.host.style.display).toBe('block')
})

it('renders actual download progress at the tip edge and removes it after success or failure', async () => {
  const ui = await mount()
  ui.emit('available', { availableVersion: '1.2.0' })
  expect(ui.shadow.querySelector('[role="progressbar"]')).toBeNull()
  ui.emit('downloading', { availableVersion: '1.2.0' })
  expect(ui.host.style.display).toBe('block')
  expect(ui.shadow.querySelector('[role="progressbar"]')?.hasAttribute('aria-valuenow')).toBe(false)
  expect(ui.shadow.querySelector('.download-progress')?.classList.contains('indeterminate')).toBe(true)
  for (const percent of [0, 42.5, 100]) {
    ui.emit('downloading', { availableVersion: '1.2.0', downloadPercent: percent })
    expect(ui.host.style.display).toBe('block')
    expect(ui.shadow.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe(String(percent))
    expect(ui.shadow.querySelector<HTMLElement>('.download-progress-fill')?.style.width).toBe(`${percent}%`)
  }
  ui.emit('downloaded', { availableVersion: '1.2.0', downloadPercent: 100 })
  expect(ui.shadow.querySelector('[role="progressbar"]')).toBeNull()
  ui.emit('error', { manual: true, message: 'Disconnected' })
  expect(ui.shadow.querySelector('[role="progressbar"]')).toBeNull()
  expect(ui.shadow.textContent).toContain('Disconnected')
})
