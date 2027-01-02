import { EventEmitter } from 'node:events'
import { createContext, runInContext } from 'node:vm'
import { shell } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EnterpriseChatView } from '../packages/dsh-desktop-enterprise/desktop/chat-view'
import { closeTransientOverlaysScript } from '../packages/dtt-desktop-enterprise/desktop/dismiss-overlays'
import { EnterprisePlatformError } from '../packages/dsh-desktop-enterprise/desktop/enterprise-request'
import { parseChatPresentation } from '../packages/dsh-desktop-enterprise/desktop/shared/enterprise-chat-view'
import { parseWebSession } from '../packages/dsh-desktop-enterprise/desktop/web-session'

const fake = vi.hoisted(() => ({ views: [] as any[], sessions: [] as any[], hangLoads: false, deferFinishes: false, loadFailures: 0, loadErrorCode: 'ERR_CONNECTION_RESET', emitCloseAsGone: false, loadLanding: undefined as string | undefined, packaged: true }))
const tooltip = vi.hoisted(() => ({
  create: vi.fn(), ignoreMouse: vi.fn(), paint: vi.fn(async (_script: string) => {}), setBounds: vi.fn(),
  zoom: vi.fn(), show: vi.fn(), hide: vi.fn(), destroy: vi.fn(), load: vi.fn(async (_url: string) => {})
  }))
vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    app: Object.defineProperty(Object.assign(new EventEmitter(), { getAppPath: () => process.cwd() }), 'isPackaged', { get: () => fake.packaged }),
    BrowserWindow: class extends EventEmitter {
      private visible = false
      private destroyed = false
      constructor(options: Electron.BrowserWindowConstructorOptions) { super(); tooltip.create(options) }
      webContents = { setWindowOpenHandler: vi.fn(), executeJavaScript: tooltip.paint, setZoomFactor: tooltip.zoom }
      isVisible = () => this.visible
      isDestroyed = () => this.destroyed
      loadURL = tooltip.load
      setBounds = tooltip.setBounds
      setIgnoreMouseEvents = tooltip.ignoreMouse
      showInactive() { this.visible = true; tooltip.show() }
      hide() { this.visible = false; tooltip.hide() }
      destroy() { this.destroyed = true; tooltip.destroy(); this.emit('closed') }
    },
    session: { fromPartition: () => {
      const isolated = { webRequest: { onBeforeRequest: vi.fn(), onBeforeSendHeaders: vi.fn(), onCompleted: vi.fn() }, fetch: vi.fn(async (url: string) => url.endsWith('usage-summary') || url.endsWith('quota/effective') ? usageResponse(url) : ({ ok: true, json: async () => ({ data: [{ chat_id: 'cloud-a', name: 'Cloud A', flow_type: 15, update_time: '2026-10-16' }] }) })), cookies: { set: vi.fn(async () => {}) }, clearStorageData: vi.fn(async () => {}), closeAllConnections: vi.fn(async () => {}), setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() }
      fake.sessions.push(isolated)
      return isolated
    } },
    shell: { openExternal: vi.fn(async () => {}) },
    WebContentsView: class {
      webContents: any
      private bounds?: Electron.Rectangle
      setBounds = vi.fn((bounds: Electron.Rectangle) => { this.bounds = bounds })
      setVisible = vi.fn()
      getBounds = () => this.bounds
      getVisible = () => this.setVisible.mock.lastCall?.[0]
      setBackgroundColor = vi.fn()
      setBorderRadius = vi.fn()
      constructor(public options: any) {
        let url = ''
        this.webContents = Object.assign(new EventEmitter(), { id: fake.views.length + 100, session: options.webPreferences.session, isDestroyed: () => false, setWindowOpenHandler: vi.fn(), focus: vi.fn(), send: vi.fn(), mainFrame: {}, getURL: () => url, getZoomFactor: () => 1, setZoomFactor: vi.fn(), close: vi.fn(() => { if (fake.emitCloseAsGone) { const contents = this.webContents; setTimeout(() => contents.emit('render-process-gone'), 0) } }), executeJavaScript: vi.fn(async () => {}), insertCSS: vi.fn(async () => 'key'), removeInsertedCSS: vi.fn(async () => {}), loadURL: vi.fn(async (next: string) => {
          this.webContents.emit('did-start-navigation', {}, next, false, true)
          if (fake.hangLoads) return await new Promise<void>(() => {})
          if (fake.loadFailures > 0) { fake.loadFailures -= 1; throw Object.assign(new Error('load failed'), { code: fake.loadErrorCode }) }
          url = fake.loadLanding ?? next
          this.webContents.emit('did-navigate', {}, url, 200, 'OK')
          if (fake.deferFinishes) {
            const finish = this.webContents.emit.bind(this.webContents, 'did-finish-load')
            setTimeout(finish, 0)
          } else this.webContents.emit('did-finish-load')
        }), navigateInPage: (next: string) => {
          url = next
          this.webContents.emit('did-navigate-in-page', {}, url, true)
        }, capturePage: vi.fn(async () => ({ isEmpty: () => false, toDataURL: () => 'data:image/png;base64,fixture' })) })
        fake.views.push(this)
      }
    }
  }
})

afterEach(() => { fake.views.length = 0; fake.sessions.length = 0; fake.hangLoads = false; fake.deferFinishes = false; fake.loadFailures = 0; fake.loadErrorCode = 'ERR_CONNECTION_RESET'; fake.emitCloseAsGone = false; fake.loadLanding = undefined; fake.packaged = true; vi.unstubAllEnvs() })
const networkError = () => new EnterprisePlatformError('Could not reach the enterprise platform.', { code: 'network_error' })
const elapse = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); await flush() }
const presentation = { visible: true, theme: 'dark', bounds: { x: 0, y: 56, width: 1100, height: 700 } }
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve() }
function fixture(mode?: 'bisheng' | 'dtt') {
  let state = { connected: true, connectionKey: 'tenant-a' }
  let change: (state: any) => void = () => {}
  const enterprise = { snapshot: () => state, subscribe: (listener: typeof change) => { change = listener; return vi.fn() }, webSession: vi.fn(async () => ({ base: 'https://enterprise.example', cookie: 'test-cookie', cookieName: 'bs_credits_3007', connectionKey: 'tenant-a', expiresAt: Date.now() + 300_000 })) }
  const owner: any = Object.assign(new EventEmitter(), { isDestroyed: () => false, getContentSize: () => [1100, 800], contentView: { addChildView: vi.fn(), removeChildView: vi.fn() }, webContents: Object.assign(new EventEmitter(), { mainFrame: { origin: 'http://localhost:12345' }, send: vi.fn(), focus: vi.fn(), getZoomFactor: () => 1, getURL: () => 'http://localhost:12345/', isDestroyed: () => false, executeJavaScript: vi.fn(async () => true), executeJavaScriptInIsolatedWorld: vi.fn(async () => true) }) })
  const host = new EnterpriseChatView(enterprise as any, vi.fn(), undefined, { mode })
  return { host, owner, enterprise, change: (next: typeof state) => { state = next; change(next) } }
}

const hostedAppUrl = 'https://enterprise.example/apps/writing-assistant/'
const hostedAppBounds = { x: 32, y: 104, width: 1068, height: 652 }
type PopupHandler = Parameters<Electron.WebContents['setWindowOpenHandler']>[0]

describe('native navigation tooltip', () => {
  const railHint = { text: '应用广场', bounds: { x: 58, y: 130, width: 74, height: 26 } }
  const remote = { ...presentation, bounds: { x: 60, y: 48, width: 980, height: 720 } }
  function connectedOwner() {
    const f = fixture()
    Object.assign(f.owner, { getContentBounds: () => ({ x: -300, y: 24, width: 1100, height: 800 }), isVisible: () => true, isMinimized: () => false, isFocused: () => true })
    return f
  }
  beforeEach(() => { for (const spy of Object.values(tooltip)) spy.mockClear() })

  it('validates bounded single-line labels and their viewport bounds', () => {
    expect(parseChatPresentation({ ...remote, railHint }).railHint).toEqual(railHint)
    for (const hint of [
      null, { ...railHint, text: 'a\nb' }, { ...railHint, text: 'x'.repeat(121) },
      ...[{ width: 0 }, { width: 513 }, { height: 65 }, { x: -1 }, { y: Infinity }].map(change => ({ ...railHint, bounds: { ...railHint.bounds, ...change } }))
    ]) expect(() => parseChatPresentation({ ...remote, railHint: hint })).toThrow()
  })

  it('paints every rail hint in a local mouse-transparent child, respecting host zoom and screen origin', async () => {
    const f = connectedOwner()
    try {
      f.owner.webContents.getZoomFactor = () => 1.5
      f.host.present(f.owner, remote)
      await flush()
      const view = fake.views[0]
      f.host.present(f.owner, { ...remote, railHint })
      await flush()
      expect(tooltip.create).toHaveBeenCalledWith(expect.objectContaining({
        parent: f.owner, focusable: false, show: false, transparent: true, backgroundColor: '#00000000',
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true }
      }))
      expect(tooltip.ignoreMouse).toHaveBeenCalledWith(true)
      expect(tooltip.zoom).toHaveBeenCalledWith(1.5)
      expect(tooltip.setBounds).toHaveBeenCalledWith({ x: -213, y: 219, width: 111, height: 39 })
      expect(tooltip.show).toHaveBeenCalledOnce()
      expect(tooltip.paint).toHaveBeenCalledWith(expect.stringContaining(railHint.text))
      expect(tooltip.paint).toHaveBeenCalledWith(expect.stringContaining('Object.assign(label.style,'))
      const tooltipDocument = decodeURIComponent(String(tooltip.load.mock.calls[0]?.[0]))
      expect(tooltipDocument).toContain('border-left: 1px solid var(--rail-border)')
      expect(tooltipDocument).toContain('border-bottom: 1px solid var(--rail-border)')
      expect(view.webContents.executeJavaScript.mock.calls.flat().join(' ')).not.toContain(railHint.text)
      f.host.present(f.owner, { ...remote, railHint })
      await flush()
      expect(tooltip.paint).toHaveBeenCalledTimes(1)
      // Host-owned pages present with visible=false, but their rail tooltip is
      // still painted by the native child above the shell document.
      f.host.present(f.owner, { ...remote, visible: false, railHint: { ...railHint, text: '应用' } })
      await flush()
      expect(tooltip.paint).toHaveBeenCalledTimes(2)
      expect(tooltip.paint).toHaveBeenLastCalledWith(expect.stringContaining('应用'))
      expect(tooltip.show).toHaveBeenCalledTimes(2)
      f.host.present(f.owner, remote)
      expect(tooltip.hide).toHaveBeenCalled()
      f.host.present(f.owner, { ...remote, railHint })
      f.owner.emit('hide')
      await flush()
      expect(tooltip.show).toHaveBeenCalledTimes(2)
    } finally { f.host.dispose() }
    expect(tooltip.destroy).toHaveBeenCalledOnce()
  })

  it('paints the rail hint with the active light or dark host palette and distinct border/shadow', async () => {
    const f = connectedOwner()
    try {
      const dark = {
        surface: [44, 45, 46], raised: [53, 54, 56], strong: [97, 102, 107],
        labelPrimary: [249, 250, 251], labelSecondary: [207, 211, 214], labelTertiary: [173, 178, 184],
        borderBase: [71, 71, 73], borderDeep: [85, 85, 87]
      }
      const light = {
        surface: [245, 246, 247], raised: [255, 255, 255], strong: [255, 255, 255],
        labelPrimary: [15, 17, 21], labelSecondary: [100, 105, 110], labelTertiary: [130, 135, 140],
        borderBase: [225, 227, 230], borderDeep: [217, 219, 222]
      }
      f.host.present(f.owner, { ...remote, theme: 'light', palette: light, railHint })
      await flush()
      const lightScript = String(tooltip.paint.mock.lastCall?.[0])
      expect(lightScript).toContain(`--rail-fill', "rgb(255,255,255)"`)
      expect(lightScript).toContain(`--rail-ink', "rgb(15,17,21)"`)
      expect(lightScript).toContain(`--rail-border', "rgb(217,219,222)"`)
      expect(lightScript).toContain('0 4px 12px rgb(0 0 0 / 0.16)')

      f.host.present(f.owner, { ...remote, theme: 'dark', palette: dark, railHint })
      await flush()
      const darkScript = String(tooltip.paint.mock.lastCall?.[0])
      expect(darkScript).toContain(`--rail-fill', "rgb(53,54,56)"`)
      expect(darkScript).toContain(`--rail-ink', "rgb(249,250,251)"`)
      expect(darkScript).toContain(`--rail-border', "rgb(85,85,87)"`)
      expect(darkScript).toContain('0 4px 12px rgb(0 0 0 / 0.36)')
      const paints = tooltip.paint.mock.calls.length
      f.host.present(f.owner, { ...remote, theme: 'dark', palette: dark, railHint })
      await flush()
      expect(tooltip.paint).toHaveBeenCalledTimes(paints)
    } finally { f.host.dispose() }
  })

  it('follows the visible hosted application, clearing stale labels on close, settings, or document navigation', async () => {
    const f = connectedOwner()
    try {
      const popup = await prepareHostedPopup(f)
      popup(popupDetails(hostedAppUrl))
      await flush()
      const app = { ...remote, hostedAppBounds: { ...hostedAppBounds, x: 240 }, railHint }
      f.host.present(f.owner, app)
      await flush()
      expect(tooltip.create).toHaveBeenCalledTimes(1)
      expect(tooltip.show).toHaveBeenCalledOnce()
      f.host.closeHostedApp(false)
      expect(tooltip.hide).toHaveBeenCalledOnce()
      await flush()
      expect(tooltip.show).toHaveBeenCalledTimes(1)
      f.host.present(f.owner, { ...remote, railHint })
      await flush()
      expect(tooltip.show).toHaveBeenCalledTimes(2)
      f.host.present(f.owner, { ...remote, railHint, settings: 'notifications' })
      expect(tooltip.hide).toHaveBeenCalledTimes(2)
      f.host.present(f.owner, { ...remote, railHint })
      await flush()
      expect(tooltip.show).toHaveBeenCalledTimes(3)
      fake.views[0].webContents.navigateInPage('https://enterprise.example/workspace/square')
      expect(tooltip.hide).toHaveBeenCalledTimes(3)
    } finally { f.host.dispose() }
  })

  it('drops a first hover that ends before the tooltip document has loaded, then reuses it for the current label', async () => {
    const f = connectedOwner()
    let loaded: () => void = () => { throw new Error('Tooltip did not start loading') }
    tooltip.load.mockReturnValueOnce(new Promise<void>(resolve => { loaded = resolve }))
    try {
      f.host.present(f.owner, remote)
      await flush()
      f.host.present(f.owner, { ...remote, railHint })
      f.host.present(f.owner, remote)
      loaded()
      await flush()
      expect(tooltip.show).not.toHaveBeenCalled()
      expect(tooltip.paint).not.toHaveBeenCalled()
      f.host.present(f.owner, { ...remote, railHint: { ...railHint, text: '下一项' } })
      await flush()
      expect(tooltip.create).toHaveBeenCalledTimes(1)
      expect(tooltip.show).toHaveBeenCalledOnce()
      expect(tooltip.paint).toHaveBeenCalledWith(expect.stringContaining('下一项'))
    } finally { f.host.dispose() }
  })

  it('shows hover hints on an inactive visible window and keeps queued paints hidden after dismissal', async () => {
    const f = connectedOwner()
    let focused = false
    f.owner.isFocused = () => focused
    try {
      f.host.present(f.owner, remote)
      await flush()
      const hovered = { ...remote, railHint }
      f.host.present(f.owner, hovered)
      await flush()
      expect(tooltip.show).toHaveBeenCalledTimes(1)
      // Blur dismisses the hovered label; a fresh hover can still show above the native view.
      f.owner.emit('blur')
      f.host.present(f.owner, hovered)
      await flush()
      expect(tooltip.hide).toHaveBeenCalledTimes(1)
      expect(tooltip.paint).toHaveBeenCalledTimes(2)
      expect(tooltip.show).toHaveBeenCalledTimes(2)

      let finishPaint: () => void = () => { throw new Error('Tooltip has not painted') }
      tooltip.paint.mockImplementationOnce(() => new Promise<void>(resolve => { finishPaint = resolve }))
      f.host.present(f.owner, { ...remote, railHint: { ...railHint, text: '下一项' } })
      await flush()
      f.owner.emit('blur')
      finishPaint()
      await flush()
      expect(tooltip.show).toHaveBeenCalledTimes(2)
      expect(tooltip.hide).toHaveBeenCalledTimes(2)
    } finally { f.host.dispose() }
  })
})

async function prepareHostedPopup(f: ReturnType<typeof fixture>, path = '/workspace/apps'): Promise<PopupHandler> {
  f.host.present(f.owner, presentation)
  await flush()
  const contents = fake.views[0].webContents
  await contents.loadURL(new URL(path, hostedAppUrl).href)
  const handler: PopupHandler = contents.setWindowOpenHandler.mock.lastCall[0]
  return (details) => handler({ ...details, referrer: { url: contents.getURL(), policy: 'default' } })
}

function popupDetails(url: string): Electron.HandlerDetails {
  return { url, frameName: '_blank', features: 'noopener', disposition: 'new-window', referrer: { url: '', policy: 'default' } }
}

describe('enterprise hosted app popup', () => {
  const hostedTheme = (view: { webContents: { executeJavaScript: { mock: { calls: unknown[][] } } } }) =>
    view.webContents.executeJavaScript.mock.calls.map(([script]) => String(script)).filter((script) => script.includes('dshHostTheme'))

  it('delivers the resolved desktop theme once per presented theme and on every finished load', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f)
      popup(popupDetails(hostedAppUrl))
      await flush()
      const hosted = fake.views[1]
      expect(hostedTheme(hosted)).toEqual([expect.stringContaining("dataset.dshHostTheme = 'dark'")])
      expect(hostedTheme(hosted)[0]).toContain("detail: { theme: 'dark' }")
      expect(hostedTheme(hosted)[0]).not.toContain('dsh-module-dark')
      expect(hostedTheme(hosted)[0]).not.toContain('palette')
      expect(hosted.webContents.insertCSS).toHaveBeenCalledWith(expect.stringContaining('dialog.reader .reader-frame'))
      expect(hosted.webContents.insertCSS.mock.calls.flat().join(' ')).not.toContain('--dsw-alias')

      f.host.present(f.owner, { ...presentation, hostedAppBounds })
      await flush()
      expect(hostedTheme(hosted)).toHaveLength(1)

      await hosted.webContents.loadURL(hostedAppUrl)
      await flush()
      expect(hostedTheme(hosted)).toHaveLength(2)
      f.host.present(f.owner, { ...presentation, hostedAppBounds })
      await flush()
      expect(hostedTheme(hosted)).toHaveLength(2)

      f.host.present(f.owner, { ...presentation, theme: 'light', hostedAppBounds })
      await flush()
      expect(hostedTheme(hosted)).toHaveLength(3)
      expect(hostedTheme(hosted)[2]).toContain("dataset.dshHostTheme = 'light'")
      f.host.present(f.owner, { ...presentation, theme: 'light', hostedAppBounds })
      await flush()
      expect(hostedTheme(hosted)).toHaveLength(3)
    } finally { f.host.dispose() }
  })

  it('still delivers the presented theme when a new document finishes loading', async () => {
    const f = fixture()
    try {
      fake.deferFinishes = true
      const popup = await prepareHostedPopup(f)
      popup(popupDetails(hostedAppUrl))
      await new Promise((resolve) => setTimeout(resolve, 0))
      const hosted = fake.views[1]
      f.host.present(f.owner, { ...presentation, hostedAppBounds })
      f.host.present(f.owner, { ...presentation, theme: 'light', hostedAppBounds })
      await flush()
      expect(hostedTheme(hosted)).toEqual([
        expect.stringContaining("dataset.dshHostTheme = 'dark'"),
        expect.stringContaining("dataset.dshHostTheme = 'light'")
      ])

      f.host.present(f.owner, { ...presentation, theme: 'light', hostedAppBounds })
      await flush()
      expect(hostedTheme(hosted)).toHaveLength(2)
    } finally { f.host.dispose() }
  })

  it('keeps a theme delivery failure out of the application state and logs it', async () => {
    const note = vi.fn()
    const f = fixture()
    const host = new EnterpriseChatView(f.enterprise as any, note)
    try {
      host.present(f.owner, presentation)
      await flush()
      const contents = fake.views[0].webContents
      await contents.loadURL(new URL('/workspace/apps', hostedAppUrl).href)
      const handler: PopupHandler = contents.setWindowOpenHandler.mock.lastCall[0]
      handler({ ...popupDetails(hostedAppUrl), referrer: { url: contents.getURL(), policy: 'default' } })
      await flush()
      const hosted = fake.views[1]
      expect(hostedTheme(hosted)).toHaveLength(1)
      hosted.webContents.executeJavaScript.mockImplementation(async () => { throw new Error('blocked') })
      host.present(f.owner, { ...presentation, theme: 'light', hostedAppBounds })
      await flush()
      expect(note).toHaveBeenCalledWith('[enterprise-app] theme_delivery_failed')
      expect(host.snapshot().hostedApp).toEqual({ kind: 'app', slug: 'writing-assistant', phase: 'ready' })
    } finally { host.dispose() }
  })

  it('measures the hosted app content column and re-measures when the view width changes', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f)
      popup(popupDetails(hostedAppUrl))
      await flush()
      const hosted = fake.views[1]
      hosted.webContents.executeJavaScript.mockImplementation(async (script: string) =>
        String(script).includes('dsh-hosted-content-inset') ? 550 : undefined)
      f.host.present(f.owner, { ...presentation, hostedAppBounds })
      await flush()
      expect(f.host.snapshot().hostedApp).toEqual({
        kind: 'app', slug: 'writing-assistant', phase: 'ready', contentInset: 550
      })
      hosted.webContents.executeJavaScript.mockImplementation(async (script: string) =>
        String(script).includes('dsh-hosted-content-inset') ? 688 : undefined)
      f.host.present(f.owner, { ...presentation, hostedAppBounds: { ...hostedAppBounds, width: 900 } })
      await flush()
      expect(f.host.snapshot().hostedApp).toEqual({
        kind: 'app', slug: 'writing-assistant', phase: 'ready', contentInset: 688
      })
    } finally { f.host.dispose() }
  })

  it('opens relative app links from both the Apps and Square catalogs in the hosted view', async () => {
    for (const [sourcePath, destination] of [
      ['/workspace/apps', 'https://enterprise.example/apps/writing-assistant'],
      ['/workspace/square', 'https://enterprise.example/workspace/apps/writing-assistant']
    ] as const) {
      fake.views.length = 0
      fake.sessions.length = 0
      const f = fixture()
      try {
        const popup = await prepareHostedPopup(f, sourcePath)
        vi.mocked(shell.openExternal).mockClear()
        expect(popup(popupDetails(destination))).toEqual({ action: 'deny' })
        await flush()
        expect(shell.openExternal).not.toHaveBeenCalled()
        expect(f.host.snapshot().hostedApp).toMatchObject({ kind: 'app', slug: 'writing-assistant', phase: 'ready' })
      } finally { f.host.dispose() }
    }
  })

  it('opens in a separate native view and restores the existing application list on return', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f)
      const chat = fake.views[0]
      vi.mocked(shell.openExternal).mockClear()
      expect(popup(popupDetails(hostedAppUrl))).toEqual({ action: 'deny' })
      await flush()
      expect(shell.openExternal).not.toHaveBeenCalled()
      expect(f.host.snapshot().hostedApp).toEqual({ kind: 'app', slug: 'writing-assistant', phase: 'ready' })
      const hosted = fake.views[1]
      expect(hosted.options.webPreferences).toMatchObject({ sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true })
      expect(hosted.options.webPreferences.preload).toBeUndefined()
      expect(hosted.webContents.session).not.toBe(chat.webContents.session)
      expect(hosted.webContents.session.cookies.set).not.toHaveBeenCalled()
      expect(hosted.webContents.loadURL).toHaveBeenCalledWith(hostedAppUrl)
      expect(f.owner.contentView.addChildView).toHaveBeenLastCalledWith(hosted)

      f.host.present(f.owner, { ...presentation, hostedAppBounds })
      expect(hosted.setBounds).toHaveBeenLastCalledWith(hostedAppBounds)
      expect(hosted.setVisible).toHaveBeenLastCalledWith(true)
      expect(chat.setVisible).toHaveBeenLastCalledWith(false)
      f.host.present(f.owner, { ...presentation, visible: false, backdrop: true })
      await flush()
      expect(hosted.webContents.capturePage).toHaveBeenCalledOnce()
      expect(chat.webContents.capturePage).not.toHaveBeenCalled()
      expect(hosted.setVisible).toHaveBeenLastCalledWith(false)
      f.host.present(f.owner, { ...presentation, visible: false })
      expect(hosted.setVisible).toHaveBeenLastCalledWith(false)
      f.host.present(f.owner, { ...presentation, hostedAppBounds })
      expect(hosted.setVisible).toHaveBeenLastCalledWith(true)
      expect(hosted.webContents.loadURL).toHaveBeenCalledOnce()

      f.host.closeHostedApp()
      await flush()
      expect(f.host.snapshot().hostedApp).toBeUndefined()
      expect(hosted.webContents.close).toHaveBeenCalledOnce()
      expect(hosted.webContents.session.clearStorageData).toHaveBeenCalledOnce()
      expect(chat.setVisible).toHaveBeenLastCalledWith(true)
      expect(chat.webContents.loadURL).toHaveBeenCalledTimes(2)
      expect(chat.webContents.getURL()).toBe('https://enterprise.example/workspace/apps')
    } finally { f.host.dispose() }
  })

  it('attaches credentials only to the current guest and its app routes', async () => {
    vi.useFakeTimers()
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f, '/workspace/square')
      popup(popupDetails(hostedAppUrl))
      await flush()
      const guest = fake.views[1].webContents
      const beforeRequest: Parameters<Electron.WebRequest['onBeforeRequest']>[0] = guest.session.webRequest.onBeforeRequest.mock.calls[0].find((argument: unknown) => typeof argument === 'function')
      const beforeHeaders: Parameters<Electron.WebRequest['onBeforeSendHeaders']>[0] = guest.session.webRequest.onBeforeSendHeaders.mock.calls[0].find((argument: unknown) => typeof argument === 'function')
      if (!beforeRequest || !beforeHeaders) throw new Error('Expected hosted request handlers to be installed')
      const request = {
        url: new URL('api/me', hostedAppUrl).href,
        resourceType: 'xhr' as const,
        method: 'GET', id: 1, timestamp: 0, referrer: hostedAppUrl, uploadData: [],
        webContentsId: guest.id,
        requestHeaders: { Accept: 'application/json', cOoKiE: 'untrusted=1', aUtHoRiZaTiOn: 'untrusted' }
      }
      const allowed = vi.fn()
      beforeRequest(request, allowed)
      expect(allowed).toHaveBeenCalledWith({ cancel: false })
      const attached = vi.fn<(response: Electron.BeforeSendResponse) => void>()
      beforeHeaders(request, attached)
      const response = attached.mock.lastCall?.[0]
      expect(response?.cancel).not.toBe(true)
      const delivered = Object.fromEntries(Object.entries(response?.requestHeaders ?? {}).map(([key, value]) => [key.toLowerCase(), value]))
      expect(delivered).toEqual({ accept: 'application/json', cookie: 'bs_credits_3007=test-cookie' })

      const blockedRequests = [
        { ...request, webContentsId: fake.views[0].webContents.id },
        { ...request, webContentsId: undefined },
        ...['https://other.example/apps/writing-assistant/api/me', 'https://enterprise.example:8443/apps/writing-assistant/api/me', 'https://enterprise.example/apps/writing-assistant-copy/api/me', 'https://enterprise.example/apps/writing-assistant/%252f..%252fapi/v1/user/info', 'https://enterprise.example/workspace/api/v1/user/info'].map(url => ({ ...request, url }))
      ]
      for (const blocked of blockedRequests) {
        const cancel = vi.fn()
        beforeRequest(blocked, cancel)
        expect(cancel).toHaveBeenCalledWith({ cancel: true })
        const denied = vi.fn()
        beforeHeaders(blocked, denied)
        expect(denied).toHaveBeenCalledWith({ cancel: true })
      }

      f.enterprise.webSession.mockResolvedValueOnce({
        base: 'https://enterprise.example', cookie: 'renewed-cookie', cookieName: 'bs_credits_3007',
        connectionKey: 'tenant-a', expiresAt: Date.now() + 600_000
      })
      await elapse(270_000)
      const renewed = vi.fn()
      beforeHeaders(request, renewed)
      expect(renewed).toHaveBeenCalledWith({ requestHeaders: { Accept: 'application/json', Cookie: 'bs_credits_3007=renewed-cookie' } })
      expect(guest.close).not.toHaveBeenCalled()

      f.change({ connected: false, connectionKey: 'tenant-a' })
      await flush()
      expect(f.host.snapshot().hostedApp).toBeUndefined()
      expect(guest.close).toHaveBeenCalledOnce()
      const stale = vi.fn()
      beforeHeaders(request, stale)
      expect(stale).toHaveBeenCalledWith({ cancel: true })
    } finally { f.host.dispose(); vi.useRealTimers() }
  })

  it('sends archived source links to the system browser and keeps platform popups closed', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f)
      popup(popupDetails(hostedAppUrl))
      await flush()
      const hosted = fake.views[1].webContents
      const handler: PopupHandler = hosted.setWindowOpenHandler.mock.lastCall[0]
      vi.mocked(shell.openExternal).mockClear()
      const source = 'https://www.mot.gov.cn/xinwen/jiaotongyaowen/202612/t20261203_4229156.html'

      expect(handler(popupDetails(source))).toEqual({ action: 'deny' })
      expect(handler(popupDetails('https://enterprise.example/apps/writing-assistant/report'))).toEqual({ action: 'deny' })
      expect(handler(popupDetails('file:///C:/Windows/win.ini'))).toEqual({ action: 'deny' })
      expect(handler({
        ...popupDetails('https://other.example/form'),
        postBody: { data: [], contentType: 'application/x-www-form-urlencoded' }
      })).toEqual({ action: 'deny' })

      expect(vi.mocked(shell.openExternal).mock.calls).toEqual([[source]])
    } finally { f.host.dispose() }
  })

  it('keeps ordinary links external and rejects hosted paths from unrelated workspace pages', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f, '/workspace/apps/explore')
      vi.mocked(shell.openExternal).mockClear()
      const external = [
        'https://other.example/apps/writing-assistant/',
        'https://enterprise.example/apps/writing-assistant/report',
        'https://enterprise.example/help'
      ]
      for (const url of external) expect(popup(popupDetails(url))).toEqual({ action: 'deny' })
      await fake.views[0].webContents.loadURL('https://enterprise.example/workspace/c/new')
      expect(popup(popupDetails(hostedAppUrl))).toEqual({ action: 'deny' })
      await flush()
      expect(vi.mocked(shell.openExternal).mock.calls.flat()).toEqual([...external, hostedAppUrl])
      expect(fake.views).toHaveLength(1)
      expect(f.host.snapshot().hostedApp).toBeUndefined()
    } finally { f.host.dispose() }
  })

  it('blocks recognized hosted popups while their application list is hidden', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f)
      f.host.present(f.owner, { ...presentation, visible: false })
      vi.mocked(shell.openExternal).mockClear()
      expect(popup(popupDetails(hostedAppUrl))).toEqual({ action: 'deny' })
      await flush()
      expect(shell.openExternal).not.toHaveBeenCalled()
      expect(fake.views).toHaveLength(1)
      expect(f.host.snapshot().hostedApp).toBeUndefined()
    } finally { f.host.dispose() }
  })

  it('keeps the application list intact when a hosted load fails and is retried', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f)
      fake.loadFailures = 1
      popup(popupDetails(hostedAppUrl))
      await flush()
      expect(f.host.snapshot()).toMatchObject({ hostedApp: { kind: 'app', slug: 'writing-assistant', phase: 'error' }, phase: 'ready' })
      const chat = fake.views[0].webContents
      const failed = fake.views[1].webContents
      expect(failed.close).toHaveBeenCalledOnce()

      await f.host.retryHostedApp()
      await flush()
      expect(f.host.snapshot().hostedApp).toEqual({ kind: 'app', slug: 'writing-assistant', phase: 'ready' })
      const retried = fake.views[2].webContents
      expect(retried.session).not.toBe(failed.session)
      expect(retried.loadURL).toHaveBeenCalledWith(hostedAppUrl)
      expect(chat.getURL()).toBe('https://enterprise.example/workspace/apps')
      expect(chat.loadURL).toHaveBeenCalledTimes(2)
    } finally { f.host.dispose() }
  })

  it('releases the partition and exposes retry when Chromium destroys the hosted contents', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f)
      popup(popupDetails(hostedAppUrl))
      await flush()
      const hosted = fake.views[1]
      const guest = hosted.webContents
      const isolated = guest.session
      guest.isDestroyed = () => true
      guest.emit('destroyed')
      expect(f.host.snapshot()).toMatchObject({ hostedApp: { kind: 'app', slug: 'writing-assistant', phase: 'error' }, phase: 'ready' })
      expect(f.owner.contentView.removeChildView).toHaveBeenCalledExactlyOnceWith(hosted)
      expect(guest.close).not.toHaveBeenCalled()
      expect(isolated.clearStorageData).toHaveBeenCalledOnce()
      expect(isolated.closeAllConnections).toHaveBeenCalledOnce()
      const late = vi.fn()
      isolated.webRequest.onBeforeRequest.mock.lastCall[1]({ url: hostedAppUrl, webContentsId: guest.id }, late)
      expect(late).toHaveBeenCalledWith({ cancel: true })
    } finally { f.host.dispose() }
  })

  it('shows a retryable error only when an expired session is needed for a scoped app request', async () => {
    vi.useFakeTimers()
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f)
      popup(popupDetails(hostedAppUrl))
      await flush()
      const guest = fake.views[1].webContents
      const beforeRequest = guest.session.webRequest.onBeforeRequest.mock.lastCall[1]
      const scoped = { url: new URL('api/me', hostedAppUrl).href, webContentsId: guest.id }
      f.enterprise.webSession.mockRejectedValue(networkError())
      await elapse(300_001)
      expect(f.enterprise.webSession.mock.calls.length).toBeGreaterThan(1)
      expect(f.host.snapshot().hostedApp?.phase).toBe('ready')

      const cancelled = vi.fn()
      beforeRequest({ ...scoped, url: 'https://enterprise.example/workspace/api/v1/user/info' }, cancelled)
      beforeRequest({ ...scoped, webContentsId: fake.views[0].webContents.id }, cancelled)
      await flush()
      expect(cancelled.mock.calls).toEqual([[{ cancel: true }], [{ cancel: true }]])
      expect(f.host.snapshot().hostedApp?.phase).toBe('ready')
      expect(guest.close).not.toHaveBeenCalled()

      cancelled.mockClear()
      beforeRequest(scoped, cancelled)
      expect(cancelled).toHaveBeenCalledWith({ cancel: true })
      await flush()
      expect(f.host.snapshot()).toMatchObject({ hostedApp: { kind: 'app', slug: 'writing-assistant', phase: 'error' }, phase: 'ready' })
      expect(guest.close).toHaveBeenCalledOnce()

      f.enterprise.webSession.mockImplementation(async () => ({
        base: 'https://enterprise.example', cookie: 'recovered-cookie', cookieName: 'bs_credits_3007',
        connectionKey: 'tenant-a', expiresAt: Date.now() + 300_000
      }))
      const exchangesBeforeRetry = f.enterprise.webSession.mock.calls.length
      await f.host.retryHostedApp()
      await flush()
      expect(f.enterprise.webSession).toHaveBeenCalledTimes(exchangesBeforeRetry + 1)
      const retried = fake.views[2].webContents
      expect(f.host.snapshot().hostedApp?.phase).toBe('ready')
      expect(retried.session).not.toBe(guest.session)
      const recovered = vi.fn()
      retried.session.webRequest.onBeforeSendHeaders.mock.lastCall[1]({ ...scoped, webContentsId: retried.id, requestHeaders: {} }, recovered)
      expect(recovered).toHaveBeenCalledWith({ requestHeaders: { Cookie: 'bs_credits_3007=recovered-cookie' } })
    } finally { f.host.dispose(); vi.useRealTimers() }
  })
})

describe('enterprise knowledge file preview', () => {
  const knowledgeFileUrl = 'https://enterprise.example/workspace/knowledge/file/file-42?name=%E6%8A%A5%E5%91%8A.pdf&type=pdf&spaceId=3'

  it('opens the preview route inside the client from the knowledge space', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f, '/workspace/knowledge/space/3')
      vi.mocked(shell.openExternal).mockClear()
      expect(f.host.snapshot().phase).toBe('ready')
      expect(popup(popupDetails(knowledgeFileUrl))).toEqual({ action: 'deny' })
      await flush()
      expect(fake.views).toHaveLength(2)
      expect(shell.openExternal).not.toHaveBeenCalled()
      expect(f.host.snapshot().hostedApp).toEqual({ kind: 'knowledge-file', slug: 'file-42', phase: 'ready' })
      expect(fake.views[1].webContents.loadURL).toHaveBeenCalledWith(knowledgeFileUrl)
      expect(fake.views[1].webContents.session).not.toBe(fake.views[0].webContents.session)
      const scripts = fake.views[1].webContents.executeJavaScript.mock.calls.map(([script]: [string]) => String(script))
      expect(scripts.some((script: string) => script.includes('new MutationObserver(apply)'))).toBe(true)
      expect(scripts.some((script: string) => script.includes('dsh-module-dark'))).toBe(true)
      expect(fake.views[1].webContents.insertCSS).toHaveBeenCalledWith(expect.stringContaining('html.dsh-module-dark'))
    } finally { f.host.dispose() }
  })

  it('opens a cited knowledge file from a Chat page without replacing the conversation', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f, '/workspace/c/chat-1')
      expect(popup(popupDetails(knowledgeFileUrl))).toEqual({ action: 'deny' })
      await flush()
      expect(f.host.snapshot().hostedApp).toEqual({ kind: 'knowledge-file', slug: 'file-42', phase: 'ready' })
      expect(fake.views[0].webContents.getURL()).toBe('https://enterprise.example/workspace/c/chat-1')
      f.host.closeHostedApp()
      await flush()
      expect(f.host.snapshot().hostedApp).toBeUndefined()
      expect(fake.views[0].webContents.getURL()).toBe('https://enterprise.example/workspace/c/chat-1')
    } finally { f.host.dispose() }
  })

  it('measures the knowledge preview content column again when the view width changes', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f, '/workspace/knowledge/space/3')
      popup(popupDetails(knowledgeFileUrl))
      await flush()
      const preview = fake.views[1]
      let inset = 94
      preview.webContents.executeJavaScript.mockImplementation(async (script: string) =>
        script.includes('dsh-hosted-content-inset') ? inset : undefined)
      f.host.present(f.owner, { ...presentation, hostedAppBounds })
      await flush()
      expect(f.host.snapshot().hostedApp).toEqual({ kind: 'knowledge-file', slug: 'file-42', phase: 'ready', contentInset: 94 })
      inset = 24
      f.host.present(f.owner, { ...presentation, hostedAppBounds: { ...hostedAppBounds, width: 900 } })
      await flush()
      expect(f.host.snapshot().hostedApp).toEqual({ kind: 'knowledge-file', slug: 'file-42', phase: 'ready', contentInset: 24 })
    } finally { f.host.dispose() }
  })

  it('keeps the enterprise cookie on preview requests and passes signed storage URLs through', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f, '/workspace/knowledge/space/3')
      popup(popupDetails(knowledgeFileUrl))
      await flush()
      const preview = fake.views[1].webContents
      const beforeRequest = preview.session.webRequest.onBeforeRequest.mock.lastCall[1]
      const beforeHeaders = preview.session.webRequest.onBeforeSendHeaders.mock.lastCall[1]
      const api = {
        url: 'https://enterprise.example/api/v1/knowledge/space/3/files/file-42/preview',
        resourceType: 'xhr' as const, method: 'GET', id: 1, timestamp: 0, referrer: knowledgeFileUrl, uploadData: [],
        webContentsId: preview.id, requestHeaders: { Accept: 'application/json' }
      }
      const allowed = vi.fn()
      beforeRequest(api, allowed)
      expect(allowed).toHaveBeenCalledWith({ cancel: false })
      const attached = vi.fn<(response: Electron.BeforeSendResponse) => void>()
      beforeHeaders(api, attached)
      const response = attached.mock.lastCall?.[0]
      const delivered = Object.fromEntries(Object.entries(response?.requestHeaders ?? {}).map(([key, value]) => [key.toLowerCase(), value]))
      expect(delivered).toEqual({ accept: 'application/json', cookie: 'bs_credits_3007=test-cookie' })

      // Converted documents and media are signed URLs on the storage host; they carry no cookie.
      const storage = { url: 'https://storage.example/2026/preview/a.html?X-Amz-Signature=sig', webContentsId: preview.id, method: 'GET' }
      const passed = vi.fn()
      beforeRequest(storage, passed)
      expect(passed).toHaveBeenCalledWith({ cancel: false })
      const untouched = vi.fn()
      beforeHeaders(storage, untouched)
      expect(untouched).toHaveBeenCalledWith({})
      for (const blocked of [{ ...storage, method: 'POST' }, { ...storage, url: 'file:///tmp/preview.html' }, { ...storage, webContentsId: fake.views[0].webContents.id }]) {
        const cancel = vi.fn()
        beforeRequest(blocked, cancel)
        expect(cancel).toHaveBeenCalledWith({ cancel: true })
      }

      // A foreign read is a storage-style passthrough: no enterprise cookie, and the
      // browser's same-origin policy still guards the response.
      const foreignApi = vi.fn()
      beforeRequest({ ...api, url: 'https://enterprise.example.evil.test/api/v1/user/info', webContentsId: preview.id }, foreignApi)
      expect(foreignApi).toHaveBeenCalledWith({ cancel: false })
      const foreignHeaders = vi.fn()
      beforeHeaders({ ...api, url: 'https://enterprise.example.evil.test/api/v1/user/info', webContentsId: preview.id }, foreignHeaders)
      expect(foreignHeaders).toHaveBeenCalledWith({})
    } finally { f.host.dispose() }
  })

  it('rejects preview popups outside the file route or with unlisted parameters', async () => {
    const f = fixture()
    try {
      const popup = await prepareHostedPopup(f, '/workspace/knowledge/space/3')
      vi.mocked(shell.openExternal).mockClear()
      const rejected = [
        'https://enterprise.example/workspace/knowledge/file/file-42?next=https%3A%2F%2Fevil.test',
        'https://enterprise.example/workspace/knowledge/file/file-42#fragment',
        'https://enterprise.example/workspace/knowledge/space/3',
        'https://other.example/workspace/knowledge/file/file-42'
      ]
      for (const url of rejected) expect(popup(popupDetails(url))).toEqual({ action: 'deny' })
      await flush()
      expect(fake.views).toHaveLength(1)
      expect(f.host.snapshot().hostedApp).toBeUndefined()
      expect(vi.mocked(shell.openExternal).mock.calls.flat()).toEqual(rejected.filter(url => /^https?:\/\//u.test(url)))
    } finally { f.host.dispose() }
  })
})

describe('enterprise Chat host boundary', () => {
  it('reads fixed self-service usage with the isolated session and discards logout races', async () => {
    const f = fixture()
    try {
      f.host.present(f.owner, presentation)
      await flush()
      const totals = { message_count: 2, input_tokens: 10, output_tokens: 5, total_tokens: 15, missing_usage_count: 0 }
      const summary = { start_at: '2026-10-22T00:00:00+08:00', end_at: '2026-10-22T12:00:00+08:00', timezone: 'Asia/Shanghai', granularity: 'day', totals, points: [] }
      fake.sessions[0].fetch.mockImplementation(async (url: string) => new Response(JSON.stringify({ status_code: 200, data: url.endsWith('usage-summary') ? summary : [{ resource_type: 'knowledge_space_file', user_used: 0.1, effective: -1 }] })))
      expect(await f.host.usage()).toMatchObject({ summary: { status: 'ready', data: { totals } }, storage: { status: 'ready', data: { used: 0.1, limit: -1 } } })
      expect(fake.sessions[0].fetch.mock.calls.map((call: unknown[]) => call[0])).toEqual(['https://enterprise.example/api/v1/dsh/me/usage-summary', 'https://enterprise.example/api/v1/quota/effective'])
      const finishes: Array<(response: Response) => void> = []
      fake.sessions[0].fetch.mockImplementation(() => new Promise<Response>(resolve => { finishes.push(resolve) }))
      const pending = f.host.usage()
      const rejected = expect(pending).rejects.toThrow('identity changed')
      f.change({ connected: false, connectionKey: 'tenant-a' })
      // Both requests must settle before the identity check.
      for (const finish of finishes) finish(new Response(JSON.stringify({ status_code: 200, data: [] })))
      await rejected
    } finally { f.host.dispose() }
  })

  it('reads inbox notifications and mutates messages and approvals through the isolated session', async () => {
    const f = fixture()
    try {
      f.host.present(f.owner, presentation)
      await flush()
      const calls: Array<{ url: string, init?: RequestInit }> = []
      fake.sessions[0].fetch.mockImplementation(async (url: string, init?: RequestInit) => {
        calls.push({ url, init })
        return new Response(JSON.stringify({ status_code: 200, data: { url, method: init?.method ?? 'GET' } }))
      })
      const inbox = await f.host.notifications()
      expect(inbox.epoch).toBe(1)
      expect(inbox.messages).toEqual({ url: 'https://enterprise.example/api/v1/message/list?tab=notify&read_state=all&page=1&page_size=50', method: 'GET' })
      expect(inbox.tasks).toEqual({ url: 'https://enterprise.example/api/v1/approval/my-tasks', method: 'GET' })
      expect(inbox.requests).toEqual({ url: 'https://enterprise.example/api/v1/approval/my-requests', method: 'GET' })
      expect(inbox.counts).toEqual({ url: 'https://enterprise.example/api/v1/message/unread_count', method: 'GET' })

      await f.host.notificationAction({ action: 'mark_read', messageId: 5 })
      expect(calls.at(-1)).toMatchObject({ url: 'https://enterprise.example/api/v1/message/mark_read', init: { method: 'POST', body: JSON.stringify({ message_ids: [5] }) } })
      await f.host.notificationAction({ action: 'mark_all_read' })
      expect(calls.at(-1)).toMatchObject({ url: 'https://enterprise.example/api/v1/message/mark_all_read', init: { method: 'POST', body: '{}' } })
      await f.host.notificationAction({ action: 'delete', messageId: 7 })
      expect(calls.at(-1)).toMatchObject({ url: 'https://enterprise.example/api/v1/message/7', init: { method: 'DELETE' } })
      await f.host.notificationAction({ action: 'decision', taskId: 9, decision: 'reject' })
      expect(calls.at(-1)).toMatchObject({ url: 'https://enterprise.example/api/v1/approval/tasks/9/decision', init: { method: 'POST', body: JSON.stringify({ action: 'reject' }) } })
      await expect(f.host.notificationAction({ action: 'unknown' })).rejects.toThrow('Unsupported notification action')
      await expect(f.host.notificationAction({ action: 'mark_read', messageId: 0 })).rejects.toThrow('Invalid message')
      await expect(f.host.notificationAction({ action: 'decision', taskId: 9, decision: 'maybe' })).rejects.toThrow('Invalid approval decision')
      f.change({ connected: false, connectionKey: 'tenant-a' })
      await expect(f.host.notifications()).rejects.toThrow('Enterprise identity changed')
    } finally { f.host.dispose() }
  })

  it('sets a host-only cookie before loading Chat and keeps Work switches reversible', async () => {
    const f = fixture()
    try {
      f.host.present(f.owner, presentation)
      await flush()
      expect(f.host.snapshot().phase).toBe('ready')
      expect(fake.views[0].webContents.insertCSS).toHaveBeenCalledWith(expect.stringContaining('.dsh-chat-header .dsh-chat-section-row { display: none !important; }'))
      expect(fake.views[0].options.webPreferences).toMatchObject({ sandbox: true, nodeIntegration: false, contextIsolation: true, webSecurity: true })
      expect(fake.views[0].options.webPreferences.preload).toMatch(/enterprise-chat\.cjs$/u)
      expect(fake.sessions[0].cookies.set).toHaveBeenCalledWith(expect.objectContaining({ httpOnly: true, sameSite: 'lax', secure: true, name: 'bs_credits_3007' }))
      expect(fake.views[0].webContents.loadURL).toHaveBeenCalledWith('https://enterprise.example/workspace/?embed=dsh&dshTheme=dark')
      f.host.present(f.owner, { ...presentation, visible: false })
      // Hiding waits for the embedded overlays to finish their exit animation.
      await flush()
      expect(fake.views[0].setVisible).toHaveBeenLastCalledWith(false)
      f.host.present(f.owner, presentation)
      await flush()
      expect(fake.views).toHaveLength(1)
      expect(fake.views[0].setVisible).toHaveBeenLastCalledWith(true)
      f.change({ connected: false, connectionKey: 'tenant-a' })
      await flush()
      expect(fake.views[0].webContents.close).toHaveBeenCalledOnce()
      expect(fake.sessions[0].clearStorageData).toHaveBeenCalledOnce()
    } finally { f.host.dispose() }
  })

  it('does not exchange or replace the cookie on unchanged connected publishes', async () => {
    vi.useFakeTimers()
    const f = fixture()
    try {
      f.host.present(f.owner, presentation)
      await flush()
      const view = fake.views[0]
      f.change({ connected: true, connectionKey: 'tenant-a' })
      f.change({ connected: true, connectionKey: 'tenant-a' })
      await flush()
      expect(f.enterprise.webSession).toHaveBeenCalledTimes(1)
      expect(fake.sessions[0].cookies.set).toHaveBeenCalledTimes(1)
      expect(view.webContents.loadURL).toHaveBeenCalledTimes(1)
      expect(view.webContents.close).not.toHaveBeenCalled()
      await elapse(270_000)
      expect(f.enterprise.webSession).toHaveBeenCalledTimes(2)
      expect(fake.sessions[0].cookies.set).toHaveBeenCalledTimes(2)
      expect(view.webContents.loadURL).toHaveBeenCalledTimes(1)
    } finally { f.host.dispose(); vi.useRealTimers() }
  })

  it('discards an exchange finishing after logout', async () => {
    const f = fixture()
    let finish!: (value: any) => void
    f.enterprise.webSession.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    try {
      f.host.present(f.owner, presentation)
      f.change({ connected: false, connectionKey: 'tenant-a' })
      finish({ base: 'https://enterprise.example', cookie: 'stale', expiresAt: Date.now() + 300_000 })
      await flush()
      expect(fake.views).toHaveLength(0)
      expect(f.host.snapshot().connected).toBe(false)
    } finally { f.host.dispose() }
  })

  it('rejects malformed geometry and long-lived server credentials', () => {
    expect(() => parseChatPresentation({ ...presentation, bounds: { ...presentation.bounds, width: NaN } })).toThrow()
    expect(() => parseChatPresentation({ ...presentation, hostedAppBounds: { ...hostedAppBounds, width: Infinity } })).toThrow()
    expect(() => parseWebSession({ cookie: 'a'.repeat(40), expires_in: 3600 }, 'https://enterprise.example', 'a')).toThrow()
    for (const locale of ['ja', 'zh-Hans', '', 0, null, { value: 'zh' }]) {
      expect(() => parseChatPresentation({ ...presentation, locale })).toThrow('locale')
    }
    for (const radius of [-1, 1.5, 65, '24', null]) {
      expect(() => parseChatPresentation({ ...presentation, radius })).toThrow('radius')
    }
    expect(parseChatPresentation({ ...presentation, radius: 23 }).radius).toBe(23)
    expect(parseChatPresentation(presentation).radius).toBeUndefined()
    expect(() => parseChatPresentation({ ...presentation, workspaceCard: 'true' })).toThrow('workspace card')
  })

  it('rounds the native view to the host card radius and leaves plain layouts square', async () => {
    const f = fixture()
    try {
      f.host.present(f.owner, { ...presentation, radius: 23 })
      await flush()
      expect(fake.views[0]?.setBorderRadius).toHaveBeenLastCalledWith(23)
      f.host.present(f.owner, presentation)
      await flush()
      expect(fake.views[0]?.setBorderRadius).toHaveBeenLastCalledWith(0)
    } finally { f.host.dispose() }
  })

  it('validates the ingress cookie name and supports the existing server default', () => {
    const body = { cookie: 'a'.repeat(40), expires_in: 300 }
    expect(parseWebSession(body, 'https://enterprise.example', 'a').cookieName).toBe('access_token_cookie')
    expect(parseWebSession({ ...body, cookie_name: 'bs_credits_3007' }, 'https://enterprise.example', 'a').cookieName).toBe('bs_credits_3007')
    for (const cookie_name of ['', 'a=b', 'a; b', '\r\nCookie: x', null, 3, 'a'.repeat(65)]) {
      expect(() => parseWebSession({ ...body, cookie_name }, 'https://enterprise.example', 'a')).toThrow('cookie name')
    }
  })
})

it('carries host language on first load and updates a hidden document without reloading it', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, { ...presentation, locale: 'zh' })
    await flush()
    const view = fake.views[0]
    expect(view.webContents.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/?embed=dsh&dshTheme=dark&dshLocale=zh')
    view.setBounds.mockClear()
    f.host.present(f.owner, { ...presentation, visible: false, locale: 'en' })
    await flush()
    expect(view.webContents.executeJavaScript.mock.calls.map(([script]: [string]) => String(script))
      .some((script: string) => script.includes('dshHostLocale = "en"'))).toBe(true)
    expect(view.setBounds).not.toHaveBeenCalled()
    expect(view.webContents.loadURL).toHaveBeenCalledTimes(1)
    await f.host.open('new')
    expect(view.webContents.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/c/new?embed=dsh&dshTheme=dark&dshLocale=en')
    const loads = view.webContents.loadURL.mock.calls.length
    view.webContents.executeJavaScript.mockImplementation(async (script: string) => script.includes('dsh:navigate') ? true : undefined)
    await f.host.open('new')
    expect(view.webContents.executeJavaScript).toHaveBeenCalledWith(expect.stringContaining('resetDraft: true'))
    expect(view.webContents.loadURL).toHaveBeenCalledTimes(loads)
    view.webContents.executeJavaScript.mockClear()
    view.webContents.emit('did-navigate-in-page', {}, 'https://enterprise.example/workspace/c/new', true)
    expect(view.webContents.executeJavaScript).toHaveBeenCalledWith(expect.stringContaining('dshHostLocale = "en"'))
  } finally { f.host.dispose() }
})

describe.each(['bisheng', 'dtt'] as const)('%s desktop history', mode => {
  it('shares one timeout retry per page and opens a conversation from the recovered list', async () => {
    const f = fixture(mode)
    try {
      f.host.present(f.owner, presentation)
      await flush()
      const read = fake.sessions[0].fetch
      read.mockClear()
      read.mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
        .mockResolvedValueOnce(Response.json({ data: [{ chat_id: 'other' }] }))
        .mockResolvedValueOnce(Response.json({ status_code: 200, data: [{ chat_id: 'recovered', name: 'Recovered' }] }))
      const first = f.host.history(1)
      const same = f.host.history(1)
      expect((await f.host.history(2)).items[0]?.id).toBe('other')
      for (const result of await Promise.all([first, same])) {
        expect(result.items).toMatchObject([{ id: 'recovered', title: 'Recovered' }])
      }
      expect(read).toHaveBeenCalledTimes(3)
      expect(read.mock.calls[2][0]).toBe(read.mock.calls[0][0])
      expect(read.mock.calls[2][1]).toMatchObject({ redirect: 'error' })
      expect(read.mock.calls[2][1].signal).not.toBe(read.mock.calls[0][1].signal)
      await f.host.open('recovered')
      expect(fake.views[0].webContents.loadURL.mock.lastCall[0]).toContain('/workspace/c/recovered?')
    } finally { f.host.dispose() }
  })

  it('bounds failed retries, rejects denied and malformed pages without partial grants, then allows manual retry', async () => {
    const f = fixture(mode)
    try {
      f.host.present(f.owner, presentation)
      await flush()
      const read = fake.sessions[0].fetch
      read.mockClear()
      read.mockRejectedValueOnce(new Error('net::ERR_CONNECTION_RESET'))
        .mockResolvedValueOnce(new Response('', { status: 504 }))
        .mockResolvedValueOnce(new Response('', { status: 401 }))
        .mockResolvedValueOnce(new Response('', { status: 403 }))
        .mockResolvedValueOnce(Response.json({ status_code: 403, data: [{ chat_id: 'denied' }] }))
        .mockResolvedValueOnce(Response.json({ data: [{ chat_id: 'partial' }, { chat_id: '../invalid' }] }))
      for (let i = 0; i < 5; i++) await expect(f.host.history(1)).rejects.toThrow()
      expect(read).toHaveBeenCalledTimes(6)
      await expect(f.host.open('denied')).rejects.toThrow()
      await expect(f.host.open('partial')).rejects.toThrow()
      expect((await f.host.history(1)).items[0]?.id).toBe('cloud-a')
    } finally { f.host.dispose() }
  })

  it('cancels history backoff on account change before the next attempt', async () => {
    const f = fixture(mode)
    try {
      f.host.present(f.owner, presentation)
      await flush()
      const read = fake.sessions[0].fetch
      read.mockClear()
      read.mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
      const pending = f.host.history(1)
      await flush()
      f.change({ connected: true, connectionKey: 'tenant-b' })
      await expect(pending).rejects.toThrow('identity changed')
      expect(read.mock.calls[0][1].signal.aborted).toBe(true)
      expect(read).toHaveBeenCalledOnce()
    } finally { f.host.dispose() }
  })
})

it('reads cloud history through a fixed host endpoint and validates selection against that identity', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const list = await f.host.history(1)
    expect(list.items[0]).toMatchObject({ id: 'cloud-a', title: 'Cloud A' })
    expect(fake.sessions[0].fetch).toHaveBeenCalledWith('https://enterprise.example/api/v1/chat/list?page=1&limit=40', expect.objectContaining({ redirect: 'error' }))
    await f.host.open('cloud-a')
    expect(fake.views[0].webContents.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/c/cloud-a?embed=dsh&dshTheme=dark')
    const calls = fake.views[0].webContents.loadURL.mock.calls.length
    await f.host.open('cloud-a')
    expect(fake.views[0].webContents.loadURL.mock.calls).toHaveLength(calls)
    await expect(f.host.open('unknown')).rejects.toThrow()
    await expect(f.host.open('../admin')).rejects.toThrow()
    await expect(f.host.history(-1)).rejects.toThrow()
    let finish!: (value: any) => void
    fake.sessions[0].fetch.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const stale = f.host.history(1)
    f.change({ connected: false, connectionKey: 'tenant-a' })
    finish({ ok: true, json: async () => ({ data: [{ chat_id: 'stale' }] }) })
    await expect(stale).rejects.toThrow('identity changed')
  } finally { f.host.dispose() }
})

it('uses in-document conversation navigation and preserves view geometry while Work is visible', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    await f.host.history(1)
    const view = fake.views[0]
    view.webContents.executeJavaScript.mockResolvedValue(true)
    view.setBounds.mockClear()
    view.setBackgroundColor.mockClear()
    f.host.present(f.owner, { ...presentation, visible: false, theme: 'light', bounds: { x: 0, y: 48, width: 0, height: 0 } })
    expect(view.setBounds).not.toHaveBeenCalled()
    expect(view.setBackgroundColor).not.toHaveBeenCalled()
    f.host.present(f.owner, presentation)
    await f.host.open('cloud-a')
    expect(view.webContents.executeJavaScript).toHaveBeenCalledWith(expect.stringContaining("dsh:navigate"))
    expect(view.webContents.loadURL).toHaveBeenCalledTimes(1)
    expect(f.host.snapshot().phase).toBe('ready')
    expect(fake.views).toHaveLength(1)
    expect(view.setVisible).toHaveBeenLastCalledWith(true)
  } finally { f.host.dispose() }
})

it('dismisses embedded transient overlays before in-document navigation and hiding', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    await f.host.history(1)
    const view = fake.views[0]
    view.webContents.executeJavaScript.mockResolvedValue(true)
    view.webContents.executeJavaScript.mockClear()
    await f.host.open('cloud-a')
    const calls = view.webContents.executeJavaScript.mock.calls.map(([script]: [string]) => String(script))
    const dismiss = calls.findIndex((script: string) => script.includes("new PointerEvent('pointerdown'"))
    const navigate = calls.findIndex((script: string) => script.includes('dsh:navigate'))
    expect(dismiss).toBeGreaterThanOrEqual(0)
    expect(navigate).toBeGreaterThan(dismiss)
    view.webContents.executeJavaScript.mockClear()
    f.host.present(f.owner, { ...presentation, visible: false })
    expect(view.webContents.executeJavaScript).toHaveBeenCalledWith(expect.stringContaining("new PointerEvent('pointerdown'"))
    await flush()
    // A hidden view drops the exit animation React waits on, so the same script
    // finishes it in place before the view is hidden.
    expect(view.webContents.executeJavaScript).toHaveBeenCalledWith(expect.stringContaining('[data-exiting="true"]'))
  } finally { f.host.dispose() }
})

it('settles only the layers React has already marked as exiting', () => {
  const script = closeTransientOverlaysScript()
  expect(script).toContain('[data-exiting="true"]')
  expect(script).toContain('getAnimations')
  expect(script).toContain("new PointerEvent('pointerdown'")
  // Untrusted pointerdown does not synthesize the compatibility mouse events,
  // and listbox/menu pickers are portaled as often as dialogs.
  expect(script).toContain("new MouseEvent('mousedown'")
  expect(script).toContain("new MouseEvent('click'")
  expect(script).toContain('[role="listbox"]')
  expect(script).toContain('luokui:close-transient-overlays')
  // Open surfaces are untouched: only a pending unmount may be forced, never a
  // live dialog pulled out from under the app.
  expect(script).not.toContain('removeChild')
  expect(script).not.toContain('.remove()')
})

it('discards a navigation completion after the enterprise identity changes', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    await f.host.history(1)
    const view = fake.views[0]
    let finish!: (accepted: boolean) => void
    view.webContents.executeJavaScript.mockImplementation(async (script: string) => {
      if (script.includes('dsh:navigate')) return new Promise(resolve => { finish = resolve })
    })
    const pending = f.host.open('cloud-a')
    await flush()
    f.change({ connected: false, connectionKey: 'tenant-a' })
    finish(false)
    await pending
    expect(view.webContents.loadURL).toHaveBeenCalledTimes(1)
    expect(f.host.snapshot().connected).toBe(false)
  } finally { f.host.dispose() }
})

it('fills the conversation area when the new-conversation picker closes', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0]
    f.host.present(f.owner, { ...presentation, bounds: { x: 280, y: 0, width: 820, height: 800 } })
    expect(view.setBounds).toHaveBeenLastCalledWith({ x: 280, y: 0, width: 820, height: 800 })
    expect(view.webContents.loadURL).toHaveBeenCalledTimes(1)
    expect(fake.views).toHaveLength(1)
  } finally { f.host.dispose() }
})

it('pushes landing state from the current remote main frame and rejects stale or foreign presentation reports', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const wc = fake.views[0].webContents
    await wc.loadURL('https://enterprise.example/workspace/c/new')
    const report = (frame: unknown, input: unknown) => wc.emit('ipc-message', { senderFrame: frame }, 'enterprise-chat:landing', input)
    report(wc.mainFrame, { landing: false, path: '/workspace/c/new' })
    expect(f.host.snapshot()).toMatchObject({ landing: false, conversationId: 'new' })
    expect(f.owner.webContents.send).toHaveBeenLastCalledWith('enterprise-chat:changed', expect.objectContaining({ landing: false }))
    report({}, { landing: true, path: '/workspace/c/new' })
    report(wc.mainFrame, { landing: true, path: '/workspace/c/old' })
    report(wc.mainFrame, { landing: 'true', path: '/workspace/c/new' })
    expect(f.host.snapshot().landing).toBe(false)
    report(wc.mainFrame, { landing: true, path: '/workspace/c/new' })
    expect(f.host.snapshot().landing).toBe(true)
    f.change({ connected: false, connectionKey: 'tenant-a' })
    report(wc.mainFrame, { landing: false, path: '/workspace/c/new' })
    expect(f.host.snapshot().landing).toBeUndefined()
  } finally { f.host.dispose() }
})

it('accepts workspace docking only from the current conversation main frame', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const wc = fake.views[0].webContents
    const path = '/workspace/c/first'
    await wc.loadURL(`https://enterprise.example${path}`)
    const report = (frame: unknown, input: unknown) => wc.emit('ipc-message', { senderFrame: frame }, 'enterprise-chat:workspace-dock', input)
    report({}, { open: true, path })
    report(wc.mainFrame, { open: true, path: '/workspace/c/stale' })
    report(wc.mainFrame, { open: 'true', path })
    expect(f.host.snapshot().workspaceDockOpen).toBe(false)
    report(wc.mainFrame, { open: true, path })
    expect(f.owner.webContents.send).toHaveBeenLastCalledWith('enterprise-chat:changed', expect.objectContaining({ workspaceDockOpen: true }))
    report(wc.mainFrame, { open: false, path })
    expect(f.host.snapshot().workspaceDockOpen).toBe(false)
    report(wc.mainFrame, { open: true, path })
    await wc.loadURL('https://enterprise.example/workspace/c/second')
    expect(f.host.snapshot().workspaceDockOpen).toBe(false)
    report(wc.mainFrame, { open: true, path: '/workspace/c/second' })
    expect(f.host.snapshot().workspaceDockOpen).toBe(true)
    wc.navigateInPage('https://enterprise.example/workspace/c/second?tab=activity')
    expect(f.host.snapshot().workspaceDockOpen).toBe(true)
    wc.navigateInPage('https://enterprise.example/workspace/c/third')
    expect(f.owner.webContents.send).toHaveBeenLastCalledWith('enterprise-chat:changed', expect.objectContaining({ workspaceDockOpen: false }))
    report(wc.mainFrame, { open: true, path: '/workspace/c/third' })
    expect(f.host.snapshot().workspaceDockOpen).toBe(true)
    f.change({ connected: false, connectionKey: 'tenant-a' })
    expect(f.host.snapshot().workspaceDockOpen).toBe(false)
  } finally { f.host.dispose() }
})

it('opens known module destinations and clears them with the identity', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0].webContents
    const report = { path: '/workspace/', navigation: { entries: [{ id: 'knowledge', label: 'Knowledge', path: '/knowledge', primary: true, active: false }] } }
    view.emit('ipc-message', { senderFrame: {} }, 'enterprise-chat:navigation', report)
    await f.host.openPage('knowledge')
    expect(view.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/knowledge?embed=dsh&dshTheme=dark')
    view.emit('ipc-message', { senderFrame: view.mainFrame }, 'enterprise-chat:navigation', report)
    await f.host.openPage('knowledge')
    expect(view.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/knowledge?embed=dsh&dshTheme=dark')
    await f.host.openPage('skills')
    expect(view.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/skills?embed=dsh&dshTheme=dark')
    await expect(f.host.openPage('../admin')).rejects.toThrow()
    await f.host.openPage('knowledge')
    expect(view.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/knowledge?embed=dsh&dshTheme=dark')
    const count = view.loadURL.mock.calls.length
    await f.host.openPage('knowledge')
    expect(view.loadURL).toHaveBeenCalledTimes(count)
    f.change({ connected: false, connectionKey: 'tenant-a' })
    expect(f.host.snapshot().navigation).toBeUndefined()
    await expect(f.host.openPage('knowledge')).rejects.toThrow('unavailable')
  } finally { f.host.dispose() }
})

it.each(['bisheng', 'dtt'] as const)('loads %s module pages as a new document instead of trusting in-page event routing', async mode => {
  const f = fixture(mode)
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0]
    const entries = ['capabilities', 'square'].map(id => ({ id, label: id, path: `/${id}`, primary: true, active: false }))
    view.webContents.emit('ipc-message', { senderFrame: view.webContents.mainFrame }, 'enterprise-chat:navigation', { path: '/workspace/', navigation: { entries } })
    view.webContents.executeJavaScript.mockImplementation(async (script: string) => script.includes('dsh:navigate') ? true : undefined)
    view.webContents.loadURL.mockClear()
    await f.host.openPage('capabilities')
    expect(view.webContents.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/capabilities?embed=dsh&dshTheme=dark')
    expect(view.webContents.executeJavaScript.mock.calls.some(([script]: [string]) => String(script).includes('dsh:navigate'))).toBe(false)
    await f.host.openPage('square')
    expect(view.webContents.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/square?embed=dsh&dshTheme=dark')
    expect(view.webContents.executeJavaScript.mock.calls.some(([script]: [string]) => String(script).includes('dsh:navigate'))).toBe(false)
  } finally { f.host.dispose() }
})

it.each(['bisheng', 'dtt'] as const)('%s does not re-send theme events when the embedded document writes the same URL', async mode => {
  const f = fixture(mode)
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const contents = fake.views[0].webContents
    const path = 'https://enterprise.example/workspace/knowledge?embed=dsh&dshTheme=dark'
    const themes = () => contents.executeJavaScript.mock.calls.filter(([source]: [string]) => source.includes('dsh:appearance'))
    contents.executeJavaScript.mockClear()
    contents.navigateInPage(path)
    await flush()
    expect(themes()).toHaveLength(1)
    contents.navigateInPage(path)
    contents.navigateInPage(path)
    await flush()
    expect(themes()).toHaveLength(1)
    contents.navigateInPage('https://enterprise.example/workspace/channel')
    await flush()
    expect(themes()).toHaveLength(2)
  } finally { f.host.dispose() }
})

it.each(['bisheng', 'dtt'] as const)('%s reuses a module only when the new screen commits and the document moves to that route', async mode => {
  const f = fixture(mode)
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const contents = fake.views[0].webContents
    const base = 'https://enterprise.example/workspace/'
    let location = base + 'knowledge?embed=dsh&dshTheme=dark'
    contents.getURL = () => location
    contents.loadURL.mockClear()
    contents.executeJavaScript.mockImplementation(async (source: string) => {
      if (!source.includes('dsh:open-module')) return
      location = base + 'channel'
      return 'committed'
    })
    await f.host.openPage('channel')
    expect(contents.loadURL).not.toHaveBeenCalled()
    // A stale or mismatched acknowledgement must take the full navigation path.
    await f.host.openPage('apps')
    expect(contents.loadURL).toHaveBeenLastCalledWith(base + 'apps?embed=dsh&dshTheme=dark')
    contents.executeJavaScript.mockImplementation(async () => true)
    await f.host.openPage('knowledge')
    expect(contents.loadURL).toHaveBeenLastCalledWith(base + 'knowledge?embed=dsh&dshTheme=dark')
  } finally { f.host.dispose() }
})

it.each(['bisheng', 'dtt'] as const)('%s waits for a slow screen and applies only the most recent module click', async mode => {
  const f = fixture(mode)
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const contents = fake.views[0].webContents
    const base = 'https://enterprise.example/workspace/'
    let location = base + 'knowledge'
    contents.getURL = () => location
    contents.loadURL.mockClear()
    const destinations: string[] = []
    let release: (() => void) | undefined
    contents.executeJavaScript.mockImplementation(async (source: string) => {
      if (!source.includes('dsh:open-module')) return
      const target = ['channel', 'apps', 'knowledge'].find(name => source.includes(`"/${name}"`))
      if (!target) throw new Error('Unexpected module')
      destinations.push(target)
      if (target === 'channel') await new Promise<void>(resolve => { release = resolve })
      location = base + target
      return 'committed'
    })
    const first = f.host.openPage('channel')
    await flush()
    const middle = f.host.openPage('apps')
    await flush()
    const last = f.host.openPage('knowledge')
    await flush()
    release?.()
    await Promise.all([first, middle, last])
    expect(destinations).toEqual(['channel', 'knowledge'])
    expect(location).toBe(base + 'knowledge')
    expect(contents.loadURL).not.toHaveBeenCalled()
  } finally { f.host.dispose() }
})

it('a click on the current page cancels a pending switch before the overlay closes', async () => {
  const f = fixture('bisheng')
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const contents = fake.views[0].webContents
    contents.getURL = () => 'https://enterprise.example/workspace/knowledge'
    contents.loadURL.mockClear()
    const first = f.host.openPage('apps')
    await f.host.openPage('knowledge')
    await first
    expect(contents.loadURL).not.toHaveBeenCalled()
  } finally { f.host.dispose() }
})

it.each(['bisheng', 'dtt'] as const)('%s drops a late module fallback when the user immediately reselects the previous page', async mode => {
  const f = fixture(mode)
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const contents = fake.views[0].webContents
    const current = 'https://enterprise.example/workspace/knowledge?embed=dsh&dshTheme=dark'
    contents.getURL = () => current
    contents.loadURL.mockClear()
    let release: (() => void) | undefined
    contents.executeJavaScript.mockImplementation(async (source: string) => {
      if (source.includes('dsh:open-module')) await new Promise<void>(resolve => { release = resolve })
    })
    const earlier = f.host.openPage('channel')
    await flush()
    expect(release).toBeTypeOf('function')
    await f.host.openPage('knowledge')
    release?.()
    await earlier
    expect(contents.loadURL).toHaveBeenCalledTimes(1)
    expect(contents.loadURL).toHaveBeenCalledWith(current)
  } finally { f.host.dispose() }
})

it.each(['bisheng', 'dtt'] as const)('connects before opening a module page when the %s view is not ready yet', async mode => {
  const f = fixture(mode)
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0].webContents
    const entries = [{ id: 'knowledge', label: 'Knowledge', path: '/knowledge', primary: true, active: false }]
    view.emit('ipc-message', { senderFrame: view.mainFrame }, 'enterprise-chat:navigation', { path: '/workspace/', navigation: { entries } })
    const host = f.host as any
    host.view = undefined
    host.origin = undefined
    host.state = { phase: 'ready' }
    const before = fake.views.length
    await f.host.openPage('knowledge')
    expect(fake.views.length).toBe(before + 1)
    expect(fake.views.at(-1).webContents.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/knowledge?embed=dsh&dshTheme=dark')
    expect(f.host.snapshot().phase).toBe('ready')
  } finally { f.host.dispose() }
})

it('plays a workspace arrival only for the confirmed, current module and releases its stylesheet', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const contents = fake.views[0].webContents
    const entries = ['knowledge', 'apps'].map(id => ({ id, label: id, path: `/${id}`, primary: true, active: false }))
    contents.emit('ipc-message', { senderFrame: contents.mainFrame }, 'enterprise-chat:navigation', { path: '/workspace/', navigation: { entries } })
    const playScripts = () => contents.executeJavaScript.mock.calls.map(([script]: [string]) => script)
      .filter((script: string) => script.includes('data-dsh-workspace-arriving'))
    const choose = (workspaceModule: string) => f.host.present(f.owner, { ...presentation, workspaceModule })
    choose('knowledge')
    expect(playScripts()).toHaveLength(0)
    let finishEarlier: () => void = () => { throw new Error('The earlier stylesheet was not requested') }
    contents.insertCSS.mockImplementationOnce(() => new Promise<string>(resolve => {
      finishEarlier = () => resolve('earlier')
    }))
    contents.navigateInPage('https://enterprise.example/workspace/knowledge')
    choose('apps')
    finishEarlier()
    await flush()
    expect(playScripts()).toHaveLength(0)
    expect(contents.removeInsertedCSS).toHaveBeenCalledWith('earlier')
    contents.navigateInPage('https://enterprise.example/workspace/apps')
    await flush()
    choose('apps')
    expect(playScripts()).toHaveLength(1)
    expect(playScripts()[0]).toContain('/workspace/apps')
    expect(contents.removeInsertedCSS).toHaveBeenCalledWith('key')

    f.host.present(f.owner, { ...presentation, visible: false, workspaceModule: 'apps' })
    choose('apps')
    expect(playScripts()).toHaveLength(1)
    f.host.present(f.owner, { ...presentation, visible: false })
    choose('apps')
    await flush()
    expect(playScripts()).toHaveLength(2)
  } finally { f.host.dispose() }
})

it('publishes a reported approval backlog and rejects a malformed one without dropping the identity', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0].webContents
    const entries = [{ id: 'knowledge', label: 'Knowledge', path: '/knowledge', primary: true, active: false }]
    view.emit('ipc-message', { senderFrame: view.mainFrame }, 'enterprise-chat:navigation', { path: '/workspace/', navigation: { entries } })
    expect(f.host.snapshot().navigation?.approvals).toBeUndefined()
    view.emit('ipc-message', { senderFrame: view.mainFrame }, 'enterprise-chat:navigation', { path: '/workspace/', navigation: { entries, approvals: { pending: 7 } } })
    expect(f.host.snapshot().navigation?.approvals).toEqual({ pending: 7 })
    for (const approvals of [{ pending: -1 }, { pending: 1.5 }, { pending: '3' }, { pending: 10_000 }, {}, null]) {
      view.emit('ipc-message', { senderFrame: view.mainFrame }, 'enterprise-chat:navigation', { path: '/workspace/', navigation: { entries, approvals } })
      expect(f.host.snapshot().navigation?.approvals).toEqual({ pending: 7 })
    }
    view.emit('ipc-message', { senderFrame: view.mainFrame }, 'enterprise-chat:navigation', { path: '/workspace/', navigation: { entries, approvals: { pending: 0 } } })
    expect(f.host.snapshot().navigation?.approvals).toEqual({ pending: 0 })
  } finally { f.host.dispose() }
})

it('delivers the host palette to module pages, backs the view with it, and rejects a malformed one', async () => {
  const f = fixture()
  try {
    const palette = {
      surface: [44, 44, 46], raised: [53, 54, 56], strong: [97, 102, 107],
      labelPrimary: [249, 250, 251], labelSecondary: [207, 211, 214], labelTertiary: [173, 178, 184],
      borderBase: [69, 69, 71], borderDeep: [78, 78, 79]
    }
    f.host.present(f.owner, { ...presentation, palette })
    await flush()
    const view = fake.views[0]
    // Chat routes keep their own deployed theme, so their backing is unchanged.
    expect(view.setBackgroundColor).toHaveBeenLastCalledWith('#141416')
    f.host.present(f.owner, { ...presentation, palette, settings: 'desktop-usage' })
    await flush()
    const settings = fake.views[1], wc = settings.webContents
    expect(wc.executeJavaScript).toHaveBeenCalledWith(expect.stringContaining('--bg-page:44 44 46'))
    expect(wc.executeJavaScript).toHaveBeenCalledWith(expect.stringContaining('--text-1:249 250 251'))
    // The module page paints the host surface, so the view backs it with the same color.
    expect(settings.setBackgroundColor).toHaveBeenLastCalledWith('#2c2c2e')
    // Approvals open in a Modal on the same layer-2 surface; its pages take the same backing.
    for (const section of ['my-tasks', 'my-requests', 'notifications'] as const) {
      f.host.present(f.owner, { ...presentation, palette, settings: section })
      await flush()
      expect(wc.loadURL).toHaveBeenLastCalledWith(`https://enterprise.example/workspace/settings/${section}?dshSettings=1&embed=dsh&dshTheme=dark`)
      expect(settings.setBackgroundColor).toHaveBeenLastCalledWith('#2c2c2e')
    }
    for (const invalid of [{ ...palette, surface: [44, 44] }, { ...palette, surface: [44, 44, 256] }, { ...palette, raised: ['53', 54, 56] }, { ...palette, strong: undefined }, { ...palette, composer: [1, 2] }, { ...palette, composer: [0, 0, 256] }, { ...palette, composer: ['40', 41, 45] }, 'dark']) {
      expect(() => f.host.present(f.owner, { ...presentation, palette: invalid })).toThrow('Invalid Chat palette.')
    }
  } finally { f.host.dispose() }
})

it('installs the host module stylesheet and theme script once the document is ready', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0]
    expect(view.webContents.insertCSS).toHaveBeenCalledWith(expect.stringContaining('html.dsh-module-dark'))
    const script = view.webContents.executeJavaScript.mock.calls.at(-1)?.[0] as string
    expect(script).toContain("root.dataset.dshHostTheme = 'dark'")
    expect(script).toContain('new MutationObserver(apply)')
  } finally { f.host.dispose() }
})

it('turns a stalled module navigation into a rejected open instead of a document pinned in loading', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0]
    expect(f.host.snapshot().phase).toBe('ready')
    view.webContents.loadURL.mockImplementation(() => new Promise<void>(() => {}))
    const pending = f.host.open('new')
    const outcome = expect(pending).rejects.toThrow('timed out')
    await flush()
    expect(f.host.snapshot().phase).toBe('loading')
    await vi.advanceTimersByTimeAsync(45_000)
    await outcome
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('retries a stalled first document load and exposes Reconnect only after the attempts are exhausted', async () => {
  vi.useFakeTimers()
  const f = fixture()
  const note = vi.fn()
  const host = new EnterpriseChatView(f.enterprise as any, note)
  fake.hangLoads = true
  try {
    host.present(f.owner, presentation)
    await flush()
    expect(host.snapshot().phase).toBe('loading')
    await elapse(45_000)
    expect(host.snapshot().phase).toBe('loading')
    expect(note).toHaveBeenCalledWith('[enterprise-chat] session_retry stage=load attempt=1 status=timeout')
    expect(fake.views[0].webContents.close).toHaveBeenCalled()
    await elapse(2_400)
    await elapse(45_000)
    await elapse(6_000)
    await elapse(45_000)
    await elapse(12_000)
    await elapse(45_000)
    expect(host.snapshot().phase).toBe('error')
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(4)
    expect(note).toHaveBeenCalledWith('[enterprise-chat] session_failed stage=load status=timeout')
  } finally { host.dispose(); f.host.dispose(); vi.useRealTimers() }
})

it('opens content-only settings in the same session without navigating the previous page', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    await f.host.open('new')
    const background = fake.views[0]
    f.host.present(f.owner, { ...presentation, backdrop: true, settings: 'desktop-usage' })
    await flush()
    const view = fake.views[1], wc = view.webContents
    expect(wc.session).toBe(background.webContents.session)
    expect(background.webContents.capturePage).toHaveBeenCalledOnce()
    expect(background.setVisible).toHaveBeenLastCalledWith(false)
    expect(f.host.snapshot().conversationId).toBe('new')
    expect(wc.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/settings/desktop-usage?dshSettings=1&embed=dsh&dshTheme=dark')
    expect(view.setVisible).toHaveBeenLastCalledWith(false)
    const report = (frame: unknown, section: string, path = '/workspace/settings/desktop-usage') => wc.emit('ipc-message', { senderFrame: frame }, 'enterprise-chat:settings-ready', { section, path })
    report({}, 'desktop-usage')
    report(wc.mainFrame, 'notifications')
    report(wc.mainFrame, 'desktop-usage', '/workspace/settings/notifications')
    expect(f.host.snapshot().settingsReady).toBe(false)
    report(wc.mainFrame, 'desktop-usage')
    expect(f.host.snapshot()).toMatchObject({ settingsSection: 'desktop-usage', settingsReady: true })
    expect(view.setVisible).toHaveBeenLastCalledWith(true)
    wc.emit('ipc-message', { senderFrame: wc.mainFrame }, 'enterprise-chat:settings-close', { path: '/workspace/settings/desktop-usage' })
    expect(f.owner.webContents.send).toHaveBeenLastCalledWith('enterprise-chat:close-settings')
    f.host.present(f.owner, { ...presentation, visible: false })
    await flush()
    f.host.present(f.owner, presentation)
    expect(background.setVisible).toHaveBeenLastCalledWith(true)
    expect(background.webContents.loadURL).toHaveBeenCalledTimes(2)
    expect(background.webContents.getURL()).toContain('/workspace/c/new')
    expect(background.webContents.close).not.toHaveBeenCalled()
    expect(wc.close).toHaveBeenCalledOnce()
    expect(f.host.snapshot().settingsSection).toBeUndefined()
  } finally { f.host.dispose() }
})

it.each(['/workspace/c/new', '/workspace/knowledge', '/workspace/apps'])('keeps %s mounted across a local settings dialog', async path => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const background = fake.views[0]
    await background.webContents.loadURL(`https://enterprise.example${path}`)
    const paint = f.owner.webContents.executeJavaScriptInIsolatedWorld
    let finishPaint: (result: boolean) => void = () => {}
    paint.mockImplementationOnce(() => new Promise<boolean>(resolve => { finishPaint = resolve }))
    const covered = { ...presentation, visible: false, backdrop: true }
    f.host.present(f.owner, covered)
    f.host.present(f.owner, covered)
    await flush()
    expect(background.setVisible).toHaveBeenLastCalledWith(true)
    expect(background.webContents.capturePage).toHaveBeenCalledOnce()
    finishPaint(true)
    await flush()
    expect(background.setVisible).toHaveBeenLastCalledWith(false)
    f.host.present(f.owner, presentation)
    expect(background.setVisible).toHaveBeenLastCalledWith(true)
    expect(paint).toHaveBeenCalledTimes(2)
    expect(fake.views).toHaveLength(1)
    expect(background.webContents.loadURL).toHaveBeenCalledTimes(2)
    expect(background.webContents.getURL()).toBe(`https://enterprise.example${path}`)
  } finally { f.host.dispose() }
})

it.each(['close', 'logout', 'timeout'])('discards a delayed settings backdrop on %s', async action => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const background = fake.views[0]
    const capture = background.webContents.capturePage
    const image = await capture()
    let finishCapture: (value: typeof image) => void = () => {}
    capture.mockReturnValueOnce(new Promise(resolve => { finishCapture = resolve }))
    f.host.present(f.owner, { ...presentation, visible: false, backdrop: true })
    if (action === 'close') f.host.present(f.owner, presentation)
    else if (action === 'logout') f.change({ connected: false, connectionKey: 'tenant-a' })
    else {
      await elapse(300)
      expect(background.setVisible).not.toHaveBeenLastCalledWith(false)
      await elapse(1_200)
      expect(background.setVisible).toHaveBeenLastCalledWith(false)
    }
    finishCapture(image)
    await flush()
    expect(f.owner.webContents.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled()
    if (action !== 'logout') {
      f.host.present(f.owner, presentation)
      expect(background.setVisible).toHaveBeenLastCalledWith(true)
      expect(background.webContents.loadURL).toHaveBeenCalledOnce()
    } else {
      expect(background.webContents.close).toHaveBeenCalledOnce()
    }
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('restricts settings navigation and rejects stale readiness after an identity change', async () => {
  for (const settings of ['general', '../admin', 'https://other.example/', '', 4, null]) {
    expect(() => parseChatPresentation({ ...presentation, settings })).toThrow('settings')
  }
  const f = fixture()
  try {
    f.host.present(f.owner, { ...presentation, settings: 'desktop-usage' })
    await flush()
    const wc = fake.views[1].webContents
    expect(wc.loadURL).toHaveBeenLastCalledWith(expect.stringContaining('/workspace/settings/desktop-usage?dshSettings=1'))
    f.change({ connected: false, connectionKey: 'tenant-a' })
    wc.emit('ipc-message', { senderFrame: wc.mainFrame }, 'enterprise-chat:settings-ready', { section: 'desktop-usage', path: '/workspace/settings/desktop-usage' })
    expect(f.host.snapshot()).toMatchObject({ connected: false, settingsReady: false })
    expect(f.host.snapshot().settingsSection).toBeUndefined()
  } finally { f.host.dispose() }
})

it('loads approvals directly and requires a ready report before showing it', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const approvalsPath = '/workspace/settings/my-tasks'
    const approvalsURL = `https://enterprise.example${approvalsPath}?dshSettings=1&embed=dsh&dshTheme=dark`
    f.host.present(f.owner, { ...presentation, settings: 'my-tasks' })
    await flush()
    const view = fake.views[1], contents = view.webContents
    expect(contents.loadURL).toHaveBeenCalledTimes(1)
    expect(view.setVisible).toHaveBeenLastCalledWith(false)
    expect(contents.loadURL).toHaveBeenLastCalledWith(approvalsURL)
    expect(fake.views[0].webContents.loadURL).toHaveBeenCalledOnce()
    expect(f.host.snapshot().settingsReady).toBe(false)
    contents.emit('ipc-message', { senderFrame: contents.mainFrame }, 'enterprise-chat:settings-ready', { section: 'my-tasks', path: approvalsPath })
    expect(f.host.snapshot()).toMatchObject({ settingsSection: 'my-tasks', settingsReady: true })
    expect(view.setVisible).toHaveBeenLastCalledWith(true)
    await elapse(45_000)
    expect(contents.loadURL).toHaveBeenCalledOnce()
    expect(f.host.snapshot().settingsFailure).toBeUndefined()
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('ignores an old section report and honors the current ready report', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    f.host.present(f.owner, { ...presentation, settings: 'my-tasks' })
    await flush()
    const contents = fake.views[1].webContents
    f.host.present(f.owner, { ...presentation, settings: 'my-requests' })
    await flush()
    contents.emit('ipc-message', { senderFrame: contents.mainFrame }, 'enterprise-chat:settings-ready', { section: 'my-tasks', path: '/workspace/settings/my-tasks' })
    expect(f.host.snapshot().settingsReady).toBe(false)
    contents.emit('ipc-message', { senderFrame: contents.mainFrame }, 'enterprise-chat:settings-ready', { section: 'my-requests', path: '/workspace/settings/my-requests' })
    await elapse(45_000)
    expect(contents.loadURL).toHaveBeenCalledTimes(2)
    expect(f.host.snapshot()).toMatchObject({ settingsSection: 'my-requests', settingsReady: true })
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('hides settings when the ready document navigates away and requires a new report after reload', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, { ...presentation, settings: 'desktop-usage' })
    await flush()
    const view = fake.views[1], wc = view.webContents
    wc.focus = vi.fn()
    const ready = () => wc.emit('ipc-message', { senderFrame: wc.mainFrame }, 'enterprise-chat:settings-ready', { section: 'desktop-usage', path: '/workspace/settings/desktop-usage' })
    expect(f.host.snapshot().settingsProtocolVersion).toBe(1)
    ready()
    expect(view.setVisible).toHaveBeenLastCalledWith(true)
    await wc.loadURL('https://enterprise.example/workspace/knowledge/space/example')
    wc.emit('did-navigate-in-page', {}, wc.getURL(), true)
    expect(view.setVisible).toHaveBeenLastCalledWith(false)
    expect(f.host.snapshot().settingsReady).toBe(false)
    f.host.focusSettings()
    expect(wc.focus).not.toHaveBeenCalled()
    await wc.loadURL('https://enterprise.example/workspace/settings/desktop-usage?dshSettings=1')
    expect(view.setVisible).toHaveBeenLastCalledWith(false)
    ready()
    expect(view.setVisible).toHaveBeenLastCalledWith(true)
    wc.emit('did-start-navigation', {}, wc.getURL(), false, true)
    expect(view.setVisible).toHaveBeenLastCalledWith(false)
    expect(f.host.snapshot().settingsReady).toBe(false)
  } finally { f.host.dispose() }
})

it('leaves failed remote settings without blocking the original conversation', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    await f.host.open('new')
    const view = fake.views[0]
    fake.loadFailures = 1
    f.host.present(f.owner, { ...presentation, settings: 'desktop-usage' })
    await flush()
    expect(f.host.snapshot().settingsFailure).toBe('load')
    expect(f.host.snapshot().conversationId).toBe('new')
    expect(view.setVisible).toHaveBeenLastCalledWith(false)
    f.host.retry()
    await flush()
    expect(fake.views[1].webContents.loadURL).toHaveBeenCalledTimes(2)
    f.host.present(f.owner, presentation)
    await flush()
    expect(f.host.snapshot().phase).toBe('ready')
    expect(f.host.snapshot().settingsSection).toBeUndefined()
    expect(view.setVisible).toHaveBeenLastCalledWith(true)
    expect(view.webContents.loadURL).toHaveBeenCalledTimes(2)
  } finally { f.host.dispose() }
})

it('loads workspace navigation for a hidden Chat surface and releases it on logout', async () => {
  const f = fixture()
  let window = undefined as typeof f.owner | undefined
  const host = new EnterpriseChatView(f.enterprise as any, vi.fn(), () => window)
  try {
    f.change({ connected: false, connectionKey: 'tenant-a' })
    expect(host.snapshot().connected).toBe(false)
    window = f.owner
    f.change({ connected: true, connectionKey: 'tenant-a' })
    expect(window.webContents.send).toHaveBeenLastCalledWith('enterprise-chat:changed', expect.objectContaining({ connected: true, phase: 'idle' }))
    expect(f.enterprise.webSession).not.toHaveBeenCalled()
    host.present(window, { ...presentation, visible: false })
    await flush()
    // The workspace menu needs the document's navigation report even while
    // the native Chat view is hidden behind a local page.
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(1)
    expect(fake.views).toHaveLength(1)
    window.webContents.send.mockClear()
    f.change({ connected: true, connectionKey: 'tenant-b' })
    await flush()
    expect(window.webContents.send).toHaveBeenLastCalledWith('enterprise-chat:changed', expect.objectContaining({ connected: true }))
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(2)
    f.change({ connected: false, connectionKey: 'tenant-b' })
    expect(window.webContents.send).toHaveBeenLastCalledWith('enterprise-chat:changed', expect.objectContaining({ connected: false }))
  } finally { host.dispose(); f.host.dispose() }
})

it('pushes connection failures and logout to mounted settings without waiting for a poll', async () => {
  const f = fixture()
  try {
    f.enterprise.webSession.mockRejectedValueOnce(new Error('Temporary connection failure'))
    f.host.present(f.owner, { ...presentation, settings: 'desktop-usage' })
    await flush()
    expect(f.owner.webContents.send).toHaveBeenLastCalledWith('enterprise-chat:changed', expect.objectContaining({ phase: 'error' }))
    f.host.retry()
    await flush()
    expect(f.host.snapshot().phase).toBe('ready')
    f.change({ connected: false, connectionKey: 'tenant-a' })
    expect(f.owner.webContents.send).toHaveBeenLastCalledWith('enterprise-chat:changed', expect.objectContaining({ connected: false, settingsReady: false }))
  } finally { f.host.dispose() }
})


it.each(['/workspace/c/new', '/workspace/knowledge'])('presents body dialogs across the window on %s and restores the content region', async (path) => {
  const f = fixture()
  try {
    const region = { x: 240, y: 56, width: 860, height: 744 }
    f.host.present(f.owner, { ...presentation, bounds: region })
    await flush()
    const view = fake.views[0], wc = view.webContents
    await wc.loadURL('https://enterprise.example' + path)
    const report = (senderFrame: unknown, open: unknown, reportPath = path) =>
      wc.emit('ipc-message', { senderFrame }, 'enterprise-chat:modal', { open, path: reportPath })
    report({}, true)
    report(wc.mainFrame, 'true')
    report(wc.mainFrame, true, '/workspace/c/old')
    expect(view.setBounds).toHaveBeenLastCalledWith(region)
    report(wc.mainFrame, true)
    await flush()
    expect(view.setBounds).toHaveBeenLastCalledWith({ x: 240, y: 56, width: 1100, height: 800 })
    expect(view.setBackgroundColor).toHaveBeenLastCalledWith('#00000000')
    expect(wc.focus).toHaveBeenCalledTimes(1)
    expect(wc.executeJavaScript.mock.calls.some(([script]: [string]) =>
      script.includes('left: clamp(0px, calc(100vw - 860px), 240px)') && script.includes('top: clamp(0px, calc(100dvh - 744px), 56px)'))).toBe(true)
    expect(wc.executeJavaScript.mock.calls.some(([script]: [string]) =>
      script.includes('@media (max-width: 1098px), (max-height: 798px)'))).toBe(true)
    expect(wc.executeJavaScript.mock.calls.some(([script]: [string]) =>
      script.includes('translate: -240px -56px'))).toBe(true)
    expect(f.owner.webContents.executeJavaScript.mock.calls.some(([script]: [string]) =>
      script.includes('dsh-chat-dialog-host-mask'))).toBe(true)
    const motionCalls = f.owner.webContents.executeJavaScript.mock.calls.length
    wc.emit('ipc-message', { senderFrame: wc.mainFrame }, 'enterprise-chat:modal-motion', { closing: true, path })
    expect(f.owner.webContents.executeJavaScript.mock.calls).toHaveLength(motionCalls)
    wc.emit('ipc-message', { senderFrame: wc.mainFrame }, 'enterprise-chat:modal-motion', { closing: false, path })
    expect(f.owner.webContents.executeJavaScript).toHaveBeenLastCalledWith(expect.stringContaining("strip.style.opacity = '1'"))
    report(wc.mainFrame, false)
    await flush()
    expect(view.setBounds).toHaveBeenLastCalledWith(region)
    expect(view.setBackgroundColor).toHaveBeenLastCalledWith('#141416')
    expect(f.owner.webContents.executeJavaScript.mock.calls.some(([script]: [string]) =>
      script.includes("strip.style.opacity = '0'"))).toBe(true)
    report(wc.mainFrame, true)
    wc.emit('did-navigate-in-page', {}, 'https://enterprise.example/workspace/c/other', true)
    expect(view.setBounds).toHaveBeenLastCalledWith(region)
  } finally { f.host.dispose() }
})

it.each(['win32', 'darwin'] as const)('keeps %s detail dialogs in the content region', async platform => {
  vi.stubGlobal('process', { ...process, platform })
  const f = fixture()
  try {
    const bounds = { x: 240, y: 56, width: 860, height: 744 }
    for (const path of ['/workspace/capabilities', '/workspace/apps', '/workspace/skills', '/workspace/square']) {
      f.host.present(f.owner, { ...presentation, bounds })
      await flush()
      const view = fake.views[0], wc = view.webContents
      await wc.loadURL('https://enterprise.example' + path)
      view.setBounds.mockClear()
      wc.focus.mockClear()
      for (const open of [true, false]) {
        wc.emit('ipc-message', { senderFrame: wc.mainFrame }, 'enterprise-chat:modal', { open, path })
      }
      expect(view.getBounds()).toEqual(bounds)
      expect(view.setBounds).not.toHaveBeenCalled()
      expect(wc.focus).toHaveBeenCalledTimes(1)
      expect(view.setBackgroundColor).toHaveBeenLastCalledWith('#141416')
    }
  } finally { f.host.dispose(); vi.unstubAllGlobals() }
})

it.each(['light', 'dark'] as const)('uses the workspace surface on %s Chat routes and restores it after a modal', async theme => {
  const f = fixture()
  try {
    const palette = {
      surface: [44, 45, 46], raised: [53, 54, 56], strong: [97, 102, 107],
      labelPrimary: [249, 250, 251], labelSecondary: [207, 211, 214], labelTertiary: [173, 178, 184],
      borderBase: [71, 71, 73], borderDeep: [85, 85, 87]
    }
    const card = { ...presentation, theme, palette, radius: 24, workspaceCard: true }
    f.host.present(f.owner, card)
    await flush()
    const view = fake.views[0]
    const contents = view.webContents
    const chatStyle = '.dsh-web-chat{--bg-page:44 45 46;background-color:rgb(var(--bg-page))}'
    const lastThemeScript = () => contents.executeJavaScript.mock.calls.findLast(([script]: [string]) => script.includes('dsh-host-palette'))?.[0]
    await contents.loadURL('https://enterprise.example/workspace/c/new')
    expect(view.setBorderRadius).toHaveBeenLastCalledWith(24)
    expect(view.setBackgroundColor).toHaveBeenLastCalledWith('#2c2d2e')
    expect(lastThemeScript()).toContain(chatStyle)
    expect(lastThemeScript()).toContain('.dsh-web-chat > main{--bg-page:44 45 46}')
    expect(lastThemeScript()).toContain('.dsh-chat-surface{--dsh-chat-background:rgb(44 45 46)}')
    const modal = (open: boolean) => contents.emit('ipc-message', { senderFrame: contents.mainFrame }, 'enterprise-chat:modal', { open, path: '/workspace/c/new' })
    modal(true)
    await flush()
    expect(view.setBackgroundColor).toHaveBeenLastCalledWith('#00000000')
    expect(view.setBorderRadius).toHaveBeenLastCalledWith(0)
    modal(false)
    await flush()
    expect(view.setBackgroundColor).toHaveBeenLastCalledWith('#2c2d2e')
    expect(view.setBorderRadius).toHaveBeenLastCalledWith(24)
    contents.navigateInPage('https://enterprise.example/workspace/knowledge')
    expect(lastThemeScript()).not.toContain(chatStyle)
    contents.navigateInPage('https://enterprise.example/workspace/c/new')
    f.host.present(f.owner, { ...card, workspaceCard: false })
    expect(lastThemeScript()).not.toContain(chatStyle)
    expect(view.setBackgroundColor).toHaveBeenLastCalledWith(theme === 'dark' ? '#141416' : '#ffffff')
  } finally { f.host.dispose() }
})

it('retains host-owned settings bounds when an embedded settings page reports a modal', async () => {
  const f = fixture()
  try {
    const region = { x: 380, y: 100, width: 600, height: 600 }
    f.host.present(f.owner, { ...presentation, bounds: region, settings: 'desktop-usage' })
    await flush()
    const view = fake.views[1], wc = view.webContents
    wc.emit('ipc-message', { senderFrame: wc.mainFrame }, 'enterprise-chat:modal', { open: true, path: '/workspace/settings/desktop-usage' })
    expect(view.setBounds).toHaveBeenLastCalledWith(region)
    expect(view.setBackgroundColor).toHaveBeenLastCalledWith('#141416')
  } finally { f.host.dispose() }
})

it('crops the native Chat view behind the sidebar while keeping the page geometry', async () => {
  const f = fixture()
  try {
    const bounds = { x: 16, y: 56, width: 1000, height: 700 }
    f.host.present(f.owner, { ...presentation, bounds })
    await flush()
    const view = fake.views[0], wc = view.webContents
    f.host.present(f.owner, { ...presentation, bounds, coveredLeft: 250 })
    expect(view.setBounds).toHaveBeenLastCalledWith({ x: 266, y: 56, width: 750, height: 700 })
    expect(wc.executeJavaScript.mock.calls.some(([script]: [string]) =>
      script.includes('left: -250px; top: 0px') && script.includes('--dsh-chat-viewport-width: 1000px;') && script.includes('width: 1000px; height: 700px'))).toBe(true)

    f.host.present(f.owner, { ...presentation, bounds })
    expect(view.setBounds).toHaveBeenLastCalledWith(bounds)
    const viewportScripts = wc.executeJavaScript.mock.calls.map(([script]: [string]) => script)
      .filter((script: string) => script.includes('dsh-window-dialog-viewport'))
    expect(viewportScripts.at(-1)).toContain('left: 0px; top: 0px')
    expect(viewportScripts.at(-1)).toContain('--dsh-chat-viewport-width: 100vw;')
    expect(() => parseChatPresentation({ ...presentation, bounds, coveredLeft: 1001 })).toThrow('Invalid Chat coverage.')
  } finally { f.host.dispose() }
})

it('validates platform cookie names and applies the isolated cookie to embedded Chat', async () => {
  const value = { cookie: 'a'.repeat(40), expires_in: 300, cookie_name: 'bs_credits_3007' }
  expect(parseWebSession(value, 'https://enterprise.example', 'tenant-a').cookieName).toBe('bs_credits_3007')
  for (const name of ['x; injected=value', 'x\r\nHeader:value', '', 42]) {
    expect(() => parseWebSession({ ...value, cookie_name: name }, 'https://enterprise.example', 'tenant-a')).toThrow()
  }
  const f = fixture()
  f.enterprise.webSession.mockResolvedValue(parseWebSession(value, 'https://enterprise.example', 'tenant-a'))
  try {
    f.host.present(f.owner, presentation)
    await flush()
    expect(fake.sessions[0].cookies.set).toHaveBeenCalledWith(expect.objectContaining({ name: 'bs_credits_3007' }))
  } finally { f.host.dispose() }
})


it('refreshes tools only after a current account browser completes an availability save', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0], isolated = fake.sessions[0]
    const [filter, completed] = isolated.webRequest.onCompleted.mock.calls[0]
    expect(filter.urls).toEqual([
      'https://enterprise.example/api/v1/dsh/capabilities/*/availability',
      'https://enterprise.example/workspace/api/v1/dsh/capabilities/*/availability',
      'https://enterprise.example/api/v1/user/avatar',
      'https://enterprise.example/workspace/api/v1/user/avatar',
      'https://enterprise.example/api/v1/user/profile/nickname',
      'https://enterprise.example/workspace/api/v1/user/profile/nickname'
    ])
    const saved = { url: 'https://enterprise.example/api/v1/dsh/capabilities/38/availability',
      method: 'PUT', statusCode: 200, webContentsId: view.webContents.id }
    f.owner.webContents.send.mockClear()
    for (const change of [{ method: 'GET' }, { statusCode: 403 }, { statusCode: 500 },
      { webContentsId: 999 }, { webContentsId: undefined },
      { url: 'https://other.example/api/v1/dsh/capabilities/38/availability' },
      { url: 'https://enterprise.example/api/v1/dsh/capabilities/38/run' }]) completed({ ...saved, ...change })
    expect(f.owner.webContents.send).toHaveBeenCalledTimes(0)
    completed(saved)
    expect(f.owner.webContents.send).toHaveBeenCalledExactlyOnceWith('enterprise-chat:tools-changed')
    f.owner.webContents.send.mockClear()
    completed({ ...saved, url: 'https://enterprise.example/workspace/api/v1/dsh/capabilities/38/availability' })
    expect(f.owner.webContents.send).toHaveBeenCalledExactlyOnceWith('enterprise-chat:tools-changed')
    f.change({ connected: true, connectionKey: 'tenant-b' })
    expect(isolated.webRequest.onCompleted).toHaveBeenLastCalledWith(null)
    f.owner.webContents.send.mockClear()
    completed(saved)
    expect(f.owner.webContents.send).toHaveBeenCalledTimes(0)
  } finally { f.host.dispose() }
})

const usageTotals = { message_count: 2, input_tokens: 10, output_tokens: 5, total_tokens: 15, missing_usage_count: 0 }
const usageSummary = { start_at: '2026-10-28T00:00:00+08:00', end_at: '2026-10-28T12:00:00+08:00', timezone: 'Asia/Shanghai', granularity: 'day', totals: usageTotals, points: [] }
const usageResponse = (url: string) => new Response(JSON.stringify({ status_code: 200, data: url.endsWith('usage-summary') ? usageSummary : [{ resource_type: 'knowledge_space_file', user_used: 0.1, effective: -1 }] }))

it('discards the account avatar when the enterprise identity changes during the profile read', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    let finishUserInfo: (response: Response) => void = () => {}
    const userInfo = new Promise<Response>(resolve => { finishUserInfo = resolve })
    fake.sessions[0].fetch.mockImplementation((url: string) =>
      url.endsWith('/api/v1/user/info') ? userInfo : Promise.resolve(new Response('', { status: 500 })))
    const pending = f.host.profile()
    await flush()
    expect(fake.sessions[0].fetch).toHaveBeenCalledWith('https://enterprise.example/api/v1/user/info', expect.any(Object))
    f.change({ connected: true, connectionKey: 'tenant-b' })
    finishUserInfo(new Response(JSON.stringify({ status_code: 200, data: { avatar: '/avatar/previous.png' } })))
    await expect(pending).resolves.toBeNull()
  } finally { f.host.dispose() }
})

it.each(['summary', 'storage'])('preserves the other usage section when %s fails', async failed => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation); await flush()
    fake.sessions[0].fetch.mockImplementation(async (url: string) => (url.endsWith('usage-summary') === (failed === 'summary')) ? new Response('service failed', { status: 500 }) : usageResponse(url))
    const result = await f.host.usage()
    expect(result[failed as 'summary' | 'storage']).toEqual({ status: 'error' })
    expect(result[failed === 'summary' ? 'storage' : 'summary'].status).toBe('ready')
  } finally { f.host.dispose() }
})

it('keeps valid statistics when storage payload validation fails', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation); await flush()
    fake.sessions[0].fetch.mockImplementation(async (url: string) => url.endsWith('usage-summary') ? usageResponse(url) : new Response(JSON.stringify({ status_code: 200, data: [{ resource_type: 'knowledge_space_file', user_used: -2, effective: 1 }] })))
    expect(await f.host.usage()).toMatchObject({ summary: { status: 'ready', data: { totals: usageTotals } }, storage: { status: 'error' } })
  } finally { f.host.dispose() }
})

it('renews one cookie session for concurrent expired usage reads', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation); await flush()
    const attempts = new Map<string, number>()
    fake.sessions[0].fetch.mockImplementation(async (url: string) => {
      const count = (attempts.get(url) ?? 0) + 1; attempts.set(url, count)
      return count === 1 ? new Response('expired', { status: 401 }) : usageResponse(url)
    })
    const result = await f.host.usage()
    expect(result.summary.status).toBe('ready'); expect(result.storage.status).toBe('ready')
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(2)
    expect([...attempts.values()]).toEqual([2, 2])
  } finally { f.host.dispose() }
})

it('bounds authentication retries to one renewal per usage request', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation); await flush()
    fake.sessions[0].fetch.mockImplementation(async () => new Response('expired', { status: 401 }))
    expect(await f.host.usage()).toEqual({ summary: { status: 'error' }, storage: { status: 'error' } })
    expect(fake.sessions[0].fetch).toHaveBeenCalledTimes(4)
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(2)
  } finally { f.host.dispose() }
})

it('recovers a failed Chat session when the user requests usage again', async () => {
  const f = fixture()
  try {
    f.enterprise.webSession.mockRejectedValueOnce(new Error('offline'))
    f.host.present(f.owner, presentation); await flush()
    expect(f.host.snapshot().phase).toBe('error')
    expect(await f.host.usage()).toMatchObject({ summary: { status: 'ready', data: { totals: usageTotals } }, storage: { status: 'ready' } })
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(2)
  } finally { f.host.dispose() }
})

it('discards delayed 401 responses after logout before renewing a session', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation); await flush()
    const finishers: Array<(value: Response) => void> = []
    fake.sessions[0].fetch.mockImplementation(() => new Promise<Response>(resolve => finishers.push(resolve)))
    const pending = f.host.usage()
    const rejected = expect(pending).rejects.toThrow('identity changed')
    f.change({ connected: false, connectionKey: 'tenant-a' })
    finishers.forEach(finish => finish(new Response('expired', { status: 401 })))
    await rejected
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(1)
  } finally { f.host.dispose() }
})

it('keeps a ready workspace across a transient renewal and ignores publishes until the backoff', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0]
    const loads = view.webContents.loadURL.mock.calls.length
    f.enterprise.webSession.mockRejectedValueOnce(networkError())
    await elapse(270_000)
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(2)
    expect(f.host.snapshot().phase).toBe('ready')
    expect(view.webContents.close).not.toHaveBeenCalled()
    expect(view.webContents.loadURL).toHaveBeenCalledTimes(loads)
    f.change({ connected: true, connectionKey: 'tenant-a' })
    f.host.present(f.owner, presentation)
    await elapse(1_599)
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(2)
    await elapse(801)
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(3)
    expect(f.host.snapshot().phase).toBe('ready')
    expect(fake.sessions[0].cookies.set).toHaveBeenCalledTimes(2)
    expect(view.webContents.loadURL).toHaveBeenCalledTimes(loads)
    const renewed = f.enterprise.webSession.mock.calls.length
    await elapse(36_000)
    expect(f.enterprise.webSession.mock.calls.length).toBe(renewed)
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('spaces later renewal failures at 2s, 5s, 10s and then 30s until the platform returns', async () => {
  vi.useFakeTimers()
  const jitter = vi.spyOn(Math, 'random').mockReturnValue(0.5)
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    f.enterprise.webSession.mockRejectedValue(networkError())
    await elapse(270_000)
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(2)
    for (const gap of [2_000, 5_000, 10_000, 30_000, 30_000]) {
      const before = f.enterprise.webSession.mock.calls.length
      await elapse(gap - 1)
      expect(f.enterprise.webSession.mock.calls.length).toBe(before)
      await elapse(1)
      expect(f.enterprise.webSession.mock.calls.length).toBe(before + 1)
      expect(f.host.snapshot().phase).toBe('ready')
      expect(fake.views[0].webContents.close).not.toHaveBeenCalled()
    }
    f.enterprise.webSession.mockImplementation(async () => ({ base: 'https://enterprise.example', cookie: 'renewed-cookie', cookieName: 'bs_credits_3007', connectionKey: 'tenant-a', expiresAt: Date.now() + 300_000 }))
    await elapse(30_000)
    expect(f.host.snapshot().phase).toBe('ready')
    expect(fake.views).toHaveLength(1)
    expect(fake.sessions[0].cookies.set).toHaveBeenLastCalledWith(expect.objectContaining({ value: 'renewed-cookie' }))
  } finally { f.host.dispose(); jitter.mockRestore(); vi.useRealTimers() }
})

it('reloads the workspace when a renewal lands after the document left it', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    f.enterprise.webSession.mockRejectedValueOnce(networkError())
    await elapse(270_000)
    const view = fake.views[0]
    await view.webContents.loadURL('https://enterprise.example/login')
    expect(f.host.snapshot().phase).toBe('loading')
    await elapse(2_400)
    expect(f.host.snapshot().phase).toBe('ready')
    expect(view.webContents.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/?embed=dsh&dshTheme=dark')
    expect(view.webContents.close).not.toHaveBeenCalled()
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('drops an open workspace immediately when renewal reports an identity failure', async () => {
  vi.useFakeTimers()
  try {
    for (const failure of [new Error('Enterprise account changed.'), Object.assign(new Error('Enterprise models are unavailable.'), { status: 409 })]) {
      const f = fixture()
      try {
        f.host.present(f.owner, presentation)
        await flush()
        const view = fake.views.at(-1)
        f.enterprise.webSession.mockRejectedValueOnce(failure)
        await elapse(270_000)
        expect(f.host.snapshot().phase).toBe('error')
        expect(view.webContents.close).toHaveBeenCalled()
        const calls = f.enterprise.webSession.mock.calls.length
        await elapse(10_000)
        expect(f.enterprise.webSession.mock.calls.length).toBe(calls)
      } finally { f.host.dispose() }
    }
  } finally { vi.useRealTimers() }
})

it('cancels renewal backoff on manual reconnect, logout, account switch and dispose', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    f.enterprise.webSession.mockRejectedValueOnce(networkError())
    await elapse(270_000)
    f.host.retry()
    await flush()
    expect(f.host.snapshot().phase).toBe('ready')
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(3)

    f.enterprise.webSession.mockRejectedValueOnce(networkError())
    await elapse(270_000)
    const scheduled = f.enterprise.webSession.mock.calls.length
    f.change({ connected: false, connectionKey: 'tenant-a' })
    await elapse(3_000)
    expect(f.enterprise.webSession.mock.calls.length).toBe(scheduled)
  } finally { f.host.dispose(); vi.useRealTimers() }

  vi.useFakeTimers()
  const switched = fixture()
  try {
    switched.host.present(switched.owner, presentation)
    await flush()
    switched.enterprise.webSession.mockRejectedValueOnce(networkError())
    await elapse(270_000)
    switched.change({ connected: true, connectionKey: 'tenant-b' })
    await flush()
    const calls = switched.enterprise.webSession.mock.calls.length
    await elapse(2_400)
    expect(switched.enterprise.webSession.mock.calls.length).toBe(calls)
    expect(switched.enterprise.webSession).toHaveBeenLastCalledWith('tenant-b')
  } finally { switched.host.dispose(); vi.useRealTimers() }

  vi.useFakeTimers()
  const disposed = fixture()
  try {
    disposed.host.present(disposed.owner, presentation)
    await flush()
    disposed.enterprise.webSession.mockRejectedValueOnce(networkError())
    await elapse(270_000)
    const calls = disposed.enterprise.webSession.mock.calls.length
    disposed.host.dispose()
    await elapse(3_000)
    expect(disposed.enterprise.webSession.mock.calls.length).toBe(calls)
  } finally { vi.useRealTimers() }
})

it('retries the first connection in the background and then shows Chat', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.enterprise.webSession.mockRejectedValueOnce(networkError())
    f.host.present(f.owner, presentation)
    await flush()
    expect(f.host.snapshot().phase).toBe('loading')
    expect(fake.views).toHaveLength(0)
    f.host.present(f.owner, presentation)
    f.change({ connected: true, connectionKey: 'tenant-a' })
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(1)
    await elapse(2_400)
    expect(f.host.snapshot().phase).toBe('ready')
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(2)
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('shows the error page when the first connection keeps failing', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.enterprise.webSession.mockRejectedValue(networkError())
    f.host.present(f.owner, presentation)
    await flush()
    expect(f.host.snapshot().phase).toBe('loading')
    await elapse(2_400)
    await elapse(6_000)
    await elapse(12_000)
    expect(f.host.snapshot().phase).toBe('error')
    expect(f.enterprise.webSession).toHaveBeenCalledTimes(4)
    expect(f.owner.webContents.send).toHaveBeenCalledWith('enterprise-chat:changed', expect.objectContaining({ phase: 'error' }))
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('discards a half-initialized view and opens a new one on the next attempt', async () => {
  vi.useFakeTimers()
  const f = fixture()
  fake.loadFailures = 1
  try {
    f.host.present(f.owner, presentation)
    await flush()
    expect(f.host.snapshot().phase).toBe('loading')
    expect(fake.views[0].webContents.close).toHaveBeenCalled()
    await elapse(2_400)
    expect(fake.views).toHaveLength(2)
    expect(f.host.snapshot().phase).toBe('ready')
    expect(fake.views[1].webContents.close).not.toHaveBeenCalled()
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('treats an aborted document load as terminal', async () => {
  vi.useFakeTimers()
  const f = fixture()
  fake.loadFailures = 1
  fake.loadErrorCode = 'ERR_ABORTED'
  try {
    f.host.present(f.owner, presentation)
    await flush()
    expect(f.host.snapshot().phase).toBe('error')
    const calls = f.enterprise.webSession.mock.calls.length
    await elapse(3_000)
    expect(f.enterprise.webSession.mock.calls.length).toBe(calls)
    expect(fake.views).toHaveLength(1)
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('reloads the workspace after a ready document redirects to login', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0]
    await view.webContents.loadURL('https://enterprise.example/login')
    expect(f.host.snapshot().phase).toBe('loading')
    expect(view.webContents.close).not.toHaveBeenCalled()
    const calls = f.enterprise.webSession.mock.calls.length
    await elapse(2_400)
    expect(f.enterprise.webSession.mock.calls.length).toBe(calls + 1)
    expect(f.host.snapshot().phase).toBe('ready')
    expect(view.webContents.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/?embed=dsh&dshTheme=dark')
    expect(view.webContents.close).not.toHaveBeenCalled()
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('stops after the workspace shell redirects to login again', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0]
    const leave = () => view.webContents.loadURL('https://enterprise.example/login')
    await leave()
    await elapse(2_400)
    expect(f.host.snapshot().phase).toBe('ready')
    await leave()
    await elapse(6_000)
    expect(f.host.snapshot().phase).toBe('ready')
    await leave()
    await elapse(12_000)
    expect(f.host.snapshot().phase).toBe('ready')
    await leave()
    expect(f.host.snapshot().phase).toBe('error')
    expect(view.webContents.close).toHaveBeenCalled()
    const calls = f.enterprise.webSession.mock.calls.length
    await elapse(36_000)
    expect(f.enterprise.webSession.mock.calls.length).toBe(calls)
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('shows Reconnect only after a ready document stays off the workspace', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    f.enterprise.webSession.mockRejectedValue(networkError())
    const view = fake.views[0]
    await view.webContents.loadURL('https://enterprise.example/login')
    expect(f.host.snapshot().phase).toBe('loading')
    await elapse(2_400)
    await elapse(6_000)
    await elapse(12_000)
    expect(f.host.snapshot().phase).toBe('error')
    expect(view.webContents.close).toHaveBeenCalled()
    const calls = f.enterprise.webSession.mock.calls.length
    await elapse(36_000)
    expect(f.enterprise.webSession.mock.calls.length).toBe(calls)
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('reloads the workspace after an in-page leave', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const view = fake.views[0]
    const contents = view.webContents
    let current = contents.getURL()
    const loadURL = contents.loadURL
    contents.getURL = () => current
    contents.loadURL = vi.fn(async (next: string) => {
      current = next
      return loadURL.call(view, next)
    })
    current = 'https://enterprise.example/login'
    contents.emit('did-navigate-in-page', {}, current, true)
    expect(f.host.snapshot().phase).toBe('loading')
    expect(contents.close).not.toHaveBeenCalled()
    await elapse(2_400)
    expect(f.host.snapshot().phase).toBe('ready')
    expect(contents.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/?embed=dsh&dshTheme=dark')
    expect(contents.close).not.toHaveBeenCalled()
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('keeps a first login redirect terminal before the workspace has loaded', async () => {
  vi.useFakeTimers()
  const f = fixture()
  fake.loadLanding = 'https://enterprise.example/login'
  try {
    f.host.present(f.owner, presentation)
    await flush()
    expect(f.host.snapshot().phase).toBe('error')
    const calls = f.enterprise.webSession.mock.calls.length
    await elapse(12_000)
    expect(f.enterprise.webSession.mock.calls.length).toBe(calls)
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('shows Reconnect when the platform stays down after Chat leaves the workspace', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    f.enterprise.webSession.mockRejectedValue(networkError())
    await elapse(270_000)
    const view = fake.views[0]
    await view.webContents.loadURL('https://enterprise.example/login')
    expect(f.host.snapshot().phase).toBe('loading')
    await elapse(2_400)
    await elapse(2_400)
    await elapse(6_000)
    await elapse(12_000)
    expect(f.host.snapshot().phase).toBe('error')
    expect(view.webContents.close).toHaveBeenCalled()
    expect(f.owner.webContents.send).toHaveBeenCalledWith('enterprise-chat:changed', expect.objectContaining({ phase: 'error' }))
    const calls = f.enterprise.webSession.mock.calls.length
    await elapse(36_000)
    expect(f.enterprise.webSession.mock.calls.length).toBe(calls)
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('reloads the workspace when a later off-workspace retry succeeds', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    f.enterprise.webSession.mockRejectedValueOnce(networkError())
    await elapse(270_000)
    f.enterprise.webSession.mockRejectedValueOnce(networkError())
    const view = fake.views[0]
    await view.webContents.loadURL('https://enterprise.example/login')
    await elapse(2_400)
    expect(f.host.snapshot().phase).toBe('loading')
    expect(view.webContents.close).not.toHaveBeenCalled()
    await elapse(2_400)
    expect(f.host.snapshot().phase).toBe('ready')
    expect(view.webContents.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/?embed=dsh&dshTheme=dark')
    expect(view.webContents.close).not.toHaveBeenCalled()
  } finally { f.host.dispose(); vi.useRealTimers() }
})

it('ignores render-process-gone emitted by closing the previous view', async () => {
  vi.useFakeTimers()
  const f = fixture()
  fake.loadFailures = 1
  fake.emitCloseAsGone = true
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const closed = fake.views[0]
    await elapse(2_400)
    expect(f.host.snapshot().phase).toBe('ready')
    expect(fake.views).toHaveLength(2)
    closed.webContents.emit('render-process-gone')
    expect(f.host.snapshot().phase).toBe('ready')
    expect(fake.views[1].webContents.close).not.toHaveBeenCalled()
  } finally { f.host.dispose(); vi.useRealTimers() }
})

// Cloud deletion uses the same authenticated endpoint as the web conversation list.
describe('cloud conversation deletion', () => {
  it.each([15, 20, 1, 5, 10])('deletes the selected flow type %s and returns the active view to new Chat', async flowType => {
    const f = fixture()
    try {
      f.host.present(f.owner, presentation)
      await flush()
      fake.sessions[0].fetch.mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ chat_id: 'cloud-a', flow_id: 'app-a', flow_type: flowType }] })))
      await f.host.history(1)
      await f.host.open('cloud-a')
      const epoch = f.host.snapshot().epoch
      fake.sessions[0].fetch.mockResolvedValueOnce(new Response(JSON.stringify({ status_code: 200 })))
      expect(await f.host.remove('cloud-a', epoch)).toEqual({ epoch })
      const deletions = fake.sessions[0].fetch.mock.calls.filter(([, options]: [string, RequestInit?]) => options?.method === 'DELETE')
      expect(deletions).toEqual([
        ['https://enterprise.example/api/v1/chat/cloud-a', expect.objectContaining({ method: 'DELETE', redirect: 'error', signal: expect.any(AbortSignal) })]
      ])
      expect(fake.views[0].webContents.loadURL).toHaveBeenLastCalledWith('https://enterprise.example/workspace/c/new?embed=dsh&dshTheme=dark')
      await expect(f.host.open('cloud-a')).rejects.toThrow('current Chat history')
      // A lagging/in-flight list response cannot restore a deleted row or its grant.
      expect((await f.host.history(1)).items).toEqual([])
      await expect(f.host.open('cloud-a')).rejects.toThrow('current Chat history')
    } finally { f.host.dispose() }
  })

  it('preserves another open conversation and rejects stale or forged deletion grants', async () => {
    const f = fixture()
    try {
      f.host.present(f.owner, presentation)
      await flush()
      await f.host.history(1)
      const epoch = f.host.snapshot().epoch
      const fetch = fake.sessions[0].fetch
      fetch.mockClear()
      await expect(f.host.remove('cloud-a', -1)).rejects.toThrow()
      await expect(f.host.remove('unknown', epoch)).rejects.toThrow()
      await expect(f.host.remove('../cloud-a', epoch)).rejects.toThrow()
      expect(fetch).toHaveBeenCalledTimes(0)
      const loads = fake.views[0].webContents.loadURL.mock.calls.length
      fetch.mockResolvedValueOnce(new Response(JSON.stringify({ status_code: 200 })))
      await f.host.remove('cloud-a', epoch)
      expect(fake.views[0].webContents.loadURL).toHaveBeenCalledTimes(loads)
    } finally { f.host.dispose() }
  })

  it.each([new Response('', { status: 403 }), new Response(JSON.stringify({ status_code: 500 })), new Response('invalid')])('keeps the row and navigation grant when deletion fails', async response => {
    const f = fixture()
    try {
      f.host.present(f.owner, presentation)
      await flush()
      await f.host.history(1)
      const epoch = f.host.snapshot().epoch
      fake.sessions[0].fetch.mockResolvedValueOnce(response)
      await expect(f.host.remove('cloud-a', epoch)).rejects.toThrow()
      expect((await f.host.history(1)).items).toHaveLength(1)
      await f.host.open('cloud-a')
      fake.sessions[0].fetch.mockResolvedValueOnce(new Response(JSON.stringify({ status_code: 200 })))
      await expect(f.host.remove('cloud-a', epoch)).resolves.toEqual({ epoch })
    } finally { f.host.dispose() }
  })

  it('discards a deletion response after logout', async () => {
    const f = fixture()
    try {
      f.host.present(f.owner, presentation)
      await flush()
      await f.host.history(1)
      let finish: (response: Response) => void = () => {}
      fake.sessions[0].fetch.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve }))
      const pending = f.host.remove('cloud-a', f.host.snapshot().epoch)
      const rejected = expect(pending).rejects.toThrow('identity changed')
      f.change({ connected: false, connectionKey: 'tenant-a' })
      finish(new Response(JSON.stringify({ status_code: 200 })))
      await rejected
      expect(f.host.snapshot().connected).toBe(false)
    } finally { f.host.dispose() }
  })

  it('keeps the open workspace when navigation fails after a committed deletion', async () => {
    const f = fixture()
    try {
      f.host.present(f.owner, presentation)
      await flush()
      await f.host.history(1)
      await f.host.open('cloud-a')
      fake.sessions[0].fetch.mockResolvedValueOnce(new Response(JSON.stringify({ status_code: 200 })))
      fake.views[0].webContents.executeJavaScript.mockImplementation(async (script: string) => {
        if (script.includes('dsh:navigate')) throw new Error('navigation failed')
      })
      // Old contract: the committed deletion still resolved, then the failed navigation painted the reconnect page.
      // New contract: the document never left /workspace, so the session stays ready instead of becoming a dead error.
      await expect(f.host.remove('cloud-a', f.host.snapshot().epoch)).resolves.toBeDefined()
      expect(f.host.snapshot().phase).toBe('ready')
      expect(fake.views[0].webContents.close).not.toHaveBeenCalled()
    } finally { f.host.dispose() }
  })
})

describe('enterprise Chat local web override', () => {
  it('loads the workspace and seeds the cookie on a loopback dev server while login stays remote', async () => {
    fake.packaged = false
    vi.stubEnv('DSH_DESKTOP_ENTERPRISE_WEB_ORIGIN', 'http://localhost:4001')
    const f = fixture()
    try {
      f.host.present(f.owner, presentation)
      await flush()
      expect(f.enterprise.webSession).toHaveBeenCalledWith('tenant-a')
      expect(fake.views[0].webContents.loadURL).toHaveBeenCalledWith(expect.stringMatching(/^http:\/\/localhost:4001\/workspace\/\?/u))
      const cookies = fake.sessions[0].cookies.set
      const cookieCalls = cookies.mock.calls as unknown as [{ url: string; path?: string; httpOnly?: boolean }][]
      expect(cookies).toHaveBeenCalledTimes(2)
      expect(cookieCalls.every(([cookie]) => cookie.path === '/' && cookie.httpOnly === true)).toBe(true)
      expect(cookieCalls.map(([cookie]) => new URL(cookie.url).href).sort()).toEqual([
        'http://localhost:4001/',
        'https://enterprise.example/'
      ])
      expect(cookies.mock.invocationCallOrder[0]).toBeLessThan(fake.views[0].webContents.loadURL.mock.invocationCallOrder[0])
      expect(cookies.mock.invocationCallOrder[1]).toBeLessThan(fake.views[0].webContents.loadURL.mock.invocationCallOrder[0])
    } finally { f.host.dispose() }
  })

  it('ignores the override in packaged builds', async () => {
    fake.packaged = true
    vi.stubEnv('DSH_DESKTOP_ENTERPRISE_WEB_ORIGIN', 'http://localhost:4001')
    const f = fixture()
    try {
      f.host.present(f.owner, presentation)
      await flush()
      expect(fake.views[0].webContents.loadURL).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/enterprise\.example\/workspace\//u))
      expect(fake.sessions[0].cookies.set).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://enterprise.example', secure: true }))
    } finally { f.host.dispose() }
  })

  it('authorizes hosted apps loaded from the loopback dev origin', async () => {
    fake.packaged = false
    vi.stubEnv('DSH_DESKTOP_ENTERPRISE_WEB_ORIGIN', 'http://localhost:4001')
    const f = fixture()
    try {
      const origin = 'http://localhost:4001'
      const localAppUrl = `${origin}/apps/writing-assistant/`
      f.host.present(f.owner, presentation)
      await flush()
      const contents = fake.views[0].webContents
      await contents.loadURL(`${origin}/workspace/apps`)
      const handler: PopupHandler = contents.setWindowOpenHandler.mock.lastCall[0]
      handler({ ...popupDetails(localAppUrl), referrer: { url: contents.getURL(), policy: 'default' } })
      await flush()
      expect(f.host.snapshot().hostedApp).toEqual({ kind: 'app', slug: 'writing-assistant', phase: 'ready' })
      const guest = fake.views[1].webContents
      const beforeRequest: Parameters<Electron.WebRequest['onBeforeRequest']>[0] = guest.session.webRequest.onBeforeRequest.mock.calls[0].find((argument: unknown) => typeof argument === 'function')
      const beforeHeaders: Parameters<Electron.WebRequest['onBeforeSendHeaders']>[0] = guest.session.webRequest.onBeforeSendHeaders.mock.calls[0].find((argument: unknown) => typeof argument === 'function')
      if (!beforeRequest || !beforeHeaders) throw new Error('Expected hosted request handlers to be installed')
      const request = {
        url: `${origin}/apps/writing-assistant/api/me`,
        resourceType: 'xhr' as const,
        method: 'GET', id: 1, timestamp: 0, referrer: localAppUrl, uploadData: [],
        webContentsId: guest.id,
        requestHeaders: { Accept: 'application/json' }
      }
      const allowed = vi.fn()
      beforeRequest(request, allowed)
      expect(allowed).toHaveBeenCalledWith({ cancel: false })
      const attached = vi.fn<(response: Electron.BeforeSendResponse) => void>()
      beforeHeaders(request, attached)
      expect(attached).toHaveBeenCalledWith({ requestHeaders: { Accept: 'application/json', Cookie: 'bs_credits_3007=test-cookie' } })
    } finally { f.host.dispose() }
  })
})

it('forwards validated Work draft prompts from the current module frame', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const contents = fake.views[0].webContents
    await contents.loadURL('https://enterprise.example/workspace/apps')
    f.owner.webContents.send.mockClear()
    const draft = (senderFrame: unknown, input: unknown) => contents.emit('ipc-message', { senderFrame }, 'enterprise-chat:open-work-draft', input)
    draft({}, { path: '/workspace/apps', prompt: 'create skill' })
    draft(contents.mainFrame, { path: '/workspace/knowledge', prompt: 'create skill' })
    draft(contents.mainFrame, { path: '/workspace/apps', prompt: '   ' })
    draft(contents.mainFrame, { path: '/workspace/apps', prompt: 'x'.repeat(20001) })
    expect(f.owner.webContents.send).not.toHaveBeenCalled()
    draft(contents.mainFrame, { path: '/workspace/apps', prompt: 'create skill' })
    expect(f.owner.webContents.send).toHaveBeenCalledExactlyOnceWith('enterprise-chat:open-work-draft', 'create skill')
  } finally { f.host.dispose() }
})

it('forwards host chat requests from the current module frame only', async () => {
  const f = fixture()
  try {
    f.host.present(f.owner, presentation)
    await flush()
    const contents = fake.views[0].webContents
    await contents.loadURL('https://enterprise.example/workspace/knowledge/space/5')
    f.owner.webContents.send.mockClear()
    const openChat = (senderFrame: unknown, path: unknown) => contents.emit('ipc-message', { senderFrame }, 'enterprise-chat:open-host-chat', { path })
    openChat({}, '/workspace/knowledge/space/5')
    openChat(contents.mainFrame, '/workspace/apps')
    expect(f.owner.webContents.send).not.toHaveBeenCalled()
    openChat(contents.mainFrame, '/workspace/knowledge/space/5')
    expect(f.owner.webContents.send).toHaveBeenCalledExactlyOnceWith('enterprise-chat:open-host-chat')
  } finally { f.host.dispose() }
})

it('opens the host navigation only for the visible compact macOS module', async () => {
  vi.stubGlobal('process', { ...process, platform: 'darwin' })
  const f = fixture()
  try {
    const compact = { ...presentation, workspaceModule: 'knowledge', showNavigationToggle: true, locale: 'zh' }
    f.host.present(f.owner, compact)
    await flush()
    const contents = fake.views[0].webContents
    await contents.loadURL('https://enterprise.example/workspace/knowledge')
    expect(contents.send).toHaveBeenCalledWith('enterprise-chat:navigation-toggle', 'zh')
    const channel = 'enterprise-chat:expand-workspace-navigation'
    f.owner.webContents.send.mockClear()
    const expand = (senderFrame: unknown, path = '/workspace/knowledge') => contents.emit('ipc-message', { senderFrame }, channel, { path })
    expand({})
    expand(contents.mainFrame, '/workspace/apps')
    expect(f.owner.webContents.send).not.toHaveBeenCalled()
    expand(contents.mainFrame)
    expect(f.owner.webContents.focus).toHaveBeenCalledOnce()
    expect(f.owner.webContents.send).toHaveBeenCalledExactlyOnceWith(channel)
    f.host.present(f.owner, { ...compact, visible: false })
    expect(contents.send).toHaveBeenLastCalledWith('enterprise-chat:navigation-toggle', null)
    expand(contents.mainFrame)
    expect(f.owner.webContents.focus).toHaveBeenCalledOnce()
  } finally { f.host.dispose(); vi.unstubAllGlobals() }
})

describe('enterprise Chat presentation script deduplication', () => {
  it('skips redundant theme, locale, and navigation-toggle deliveries across resize frames until appearance changes', async () => {
    const f = fixture()
    try {
      f.host.present(f.owner, { ...presentation, locale: 'zh' })
      await flush()
      const view = fake.views[0]
      view.webContents.executeJavaScript.mockClear()
      view.webContents.send.mockClear()

      for (const width of [1080, 1040, 1000]) {
        f.host.present(f.owner, { ...presentation, locale: 'zh', bounds: { ...presentation.bounds, width } })
      }
      await flush()
      const resizeScripts = view.webContents.executeJavaScript.mock.calls.map(([script]: [string]) => script)
      expect(resizeScripts).toHaveLength(3)
      expect(resizeScripts.every((script: string) => script.includes('dshChatViewportRevision'))).toBe(true)
      expect(view.webContents.send).not.toHaveBeenCalledWith('enterprise-chat:navigation-toggle', expect.anything())

      f.host.present(f.owner, { ...presentation, theme: 'light', locale: 'en' })
      await flush()
      const scripts = view.webContents.executeJavaScript.mock.calls.map(([script]: [string]) => String(script))
      expect(scripts.some((script: string) => script.includes("dshHostTheme = 'light'"))).toBe(true)
      expect(scripts.some((script: string) => script.includes('dshHostLocale = "en"'))).toBe(true)
    } finally { f.host.dispose() }
  })

  it.each(['http://127.0.0.1:43129', 'dsh-app://app'])('paints settings backdrops in the Chromium frame at %s', async (origin) => {
    const { SettingsBackdrop } = await import('../packages/dtt-desktop-enterprise/desktop/settings-backdrop')
    const resize = vi.fn()
    const toDataURL = vi.fn(() => 'data:image/png;base64,cG5n')
    const mount = vi.fn()
    const mountImage = vi.fn()
    const remove = vi.fn()
    const location = { origin }
    const renderer = createContext({
      location,
      document: {
        body: { append: mount },
        createElement: () => ({ remove, setAttribute: vi.fn(), style: {}, attachShadow: () => ({ append: mountImage }) })
      },
      Image: class { style = {}; decode = async () => {} },
      requestAnimationFrame: queueMicrotask
    })
    const owner = {
      isDestroyed: () => false,
      webContents: {
        mainFrame: { origin },
        getZoomFactor: () => 1,
        getURL: () => `${origin}/chat`,
        executeJavaScriptInIsolatedWorld: vi.fn(async (_world: number, [{ code }]: [{ code: string }]) => runInContext(code, renderer))
      }
    } as unknown as Electron.BrowserWindow
    const view = {
      getVisible: () => true,
      getBounds: () => ({ x: 0, y: 0, width: 800, height: 600 }),
      webContents: {
        capturePage: vi.fn(async () => ({
          isEmpty: () => false,
          // Retina capture: 2x the DIP bounds. It must be kept at physical
          // resolution so displaying it at 100% stays sharp.
          getSize: () => ({ width: 1600, height: 1200 }),
          resize,
          toDataURL
        }))
      }
    } as unknown as Electron.WebContentsView
    const note = vi.fn()
    const backdrop = new SettingsBackdrop(note)
    backdrop.ensure(owner, view, 12, () => {})
    await flush()
    expect(mount).toHaveBeenCalledOnce()
    expect(note).not.toHaveBeenCalled()
    expect(resize).not.toHaveBeenCalled()
    expect(toDataURL).toHaveBeenCalledOnce()
    expect(mountImage).toHaveBeenLastCalledWith(expect.objectContaining({ src: 'data:image/png;base64,cG5n' }))
    backdrop.clear()
    expect(remove).toHaveBeenCalledOnce()

    backdrop.ensure(owner, view, 12, () => {})
    await flush()
    expect(mount).toHaveBeenCalledTimes(2)
    expect(mountImage).toHaveBeenLastCalledWith(expect.objectContaining({ src: 'data:image/png;base64,cG5n' }))
    backdrop.clear()

    location.origin = 'https://other.example'
    backdrop.ensure(owner, view, 12, () => {})
    await flush()
    expect(mount).toHaveBeenCalledTimes(2)
    expect(note).toHaveBeenCalledWith('[enterprise-settings] backdrop_failed stage=paint')
    backdrop.clear()
  })
})
