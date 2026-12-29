import { randomUUID } from 'node:crypto'
import { session, shell, webFrameMain, WebContentsView, type BrowserWindow, type Rectangle, type Session } from 'electron'
import type { EnterpriseAccent, EnterpriseHostedAppState, EnterprisePalette } from './shared/enterprise-chat-view'
import { FRAME_DARK_CSS, MODULE_THEME_CSS, hostedAppThemeScript, moduleThemeScript } from './chat-module-theme'
import { READER_FRAME_LAYOUT_CSS } from './chat-layout'
import { enterpriseChatPathname } from './shared/enterprise-chat-path'
import type { EnterpriseWebSession } from './web-session'

const LOAD_TIMEOUT_MS = 45_000
const NETWORK_REQUESTS = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }
/** The preview route only consumes these parameters; anything else keeps the link external. */
const KNOWLEDGE_FILE_PARAMS = new Set(['name', 'type', 'spaceId'])
const MAX_QUERY_VALUE = 512

function frameThemeScript(theme: 'light' | 'dark'): string {
  if (theme === 'light') return `document.getElementById('dsh-host-frame-dark')?.remove()`
  return `(() => {
    const styleId = 'dsh-host-frame-dark'
    let style = document.getElementById(styleId)
    if (!style) {
      style = document.createElement('style')
      style.id = styleId
      ;(document.head || document.documentElement).appendChild(style)
    }
    style.textContent = ${JSON.stringify(FRAME_DARK_CSS)}
  })()`
}

export interface HostedApplication {
  kind: EnterpriseHostedAppState['kind']
  /** Host surface identity: the application slug or the knowledge file id. */
  slug: string
  origin: string
  path: string
  /** Validated replay of the preview query; empty for applications. */
  query: string
}

interface OpenApplication {
  owner: BrowserWindow
  target: HostedApplication
  phase: EnterpriseHostedAppState['phase']
  isolated?: Session
  view?: WebContentsView
  timer?: NodeJS.Timeout
  focused?: boolean
  theme?: string
  contentInset?: number
  measuredWidth?: number
  measuringWidth?: number
  measureRevision?: number
}

/**
 * Hosted applications own their layout, so their content column is measured
 * instead of assuming one global max-width. This only reads the centered
 * top-level max-width wrapper, matching both the 1000px template and wider
 * custom app shells such as the 1180px leadership app.
 */
const HOSTED_CONTENT_INSET_SCRIPT = `(async () => {
  /* dsh-hosted-content-inset */
  const read = () => {
    const width = window.innerWidth
    const candidates = []
    for (const element of document.querySelectorAll('body *')) {
      const style = getComputedStyle(element)
      if (style.display === 'none' || style.visibility === 'hidden') continue
      const maxWidth = parseFloat(style.maxWidth)
      if (!Number.isFinite(maxWidth) || maxWidth < width * 0.35) continue
      const rect = element.getBoundingClientRect()
      if (rect.width < width * 0.35 || rect.height <= 0) continue
      if (Math.abs(rect.left + rect.width / 2 - width / 2) > 2.5) continue
      const inset = Math.round(rect.left + (parseFloat(style.paddingLeft) || 0))
      if (inset < 0 || inset > width / 2) continue
      candidates.push({ inset, width: rect.width, top: rect.top })
    }
    const best = candidates.filter(item => item.top <= 120).sort((a, b) => b.width - a.width)[0] ??
      candidates.sort((a, b) => b.width - a.width)[0]
    return best ? best.inset : null
  }
  let inset = read()
  for (let attempt = 0; attempt < 30 && inset === null; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 100))
    inset = read()
  }
  return inset
})()`

/**
 * Applications open through their `/apps/<slug>` proxy. Knowledge files open the platform's
 * preview route, which is a normal authenticated document rather than a proxied application.
 */
export function hostedApplication(origin: string, source: string, destination: string, basePath = '/'): HostedApplication | undefined {
  if (!URL.canParse(source) || !URL.canParse(destination)) return
  const from = new URL(source)
  const to = new URL(destination)
  const prefix = basePath.replace(/\/+$/u, '')
  const fromPath = enterpriseChatPathname(from.pathname, basePath)
  const toPath = enterpriseChatPathname(to.pathname, basePath)
  if (from.origin !== origin || !/^\/workspace(?:\/|$)/u.test(fromPath)) return
  if (to.origin !== origin || to.username || to.password || to.hash) return
  const route = (pathname: string): string => pathname.replace(/^\/workspace(?=\/|$)/u, '') || '/'
  if (!to.search && /^\/(?:apps|square)(?:\/|$)/u.test(route(fromPath))) {
    const slug = /^\/apps\/([a-z0-9][a-z0-9-]{0,95})\/?$/u.exec(route(toPath))?.[1]
    if (slug) return { kind: 'app', slug, origin, path: `${prefix}/apps/${slug}`, query: '' }
  }
  const fileId = /^\/workspace\/knowledge\/file\/([A-Za-z0-9_-]{1,128})\/?$/u.exec(toPath)?.[1]
  if (!fileId) return
  const query = new URLSearchParams()
  for (const [key, value] of to.searchParams) {
    if (!KNOWLEDGE_FILE_PARAMS.has(key) || value.length > MAX_QUERY_VALUE) return
    query.append(key, value)
  }
  const encoded = query.toString()
  return { kind: 'knowledge-file', slug: fileId, origin, path: `${prefix}/workspace/knowledge/file/${fileId}`, query: encoded ? `?${encoded}` : '' }
}

/** The preview document itself and its authenticated platform requests. */
function ownsRequest(target: HostedApplication, raw: string, allowWebSocket = false): boolean {
  if (!URL.canParse(raw)) return false
  const url = new URL(raw)
  // App proxy and Chromium must agree on the route that owns the request.
  if (url.username || url.password || /%(?:2f|5c|25)/iu.test(url.pathname)) return false
  const origin = allowWebSocket ? url.origin.replace(/^ws/u, 'http') : url.origin
  if (origin !== target.origin) return false
  return target.kind === 'knowledge-file' || url.pathname === target.path || url.pathname.startsWith(target.path + '/')
}

/**
 * Converted documents and media are published as signed URLs on the platform's storage host.
 * Those requests carry no enterprise credential, so they pass through untouched like a browser.
 */
function passesAsStorageResource(target: HostedApplication, details: { url: string, method?: string }): boolean {
  if (target.kind !== 'knowledge-file' || !URL.canParse(details.url)) return false
  if (details.method !== undefined && details.method !== 'GET' && details.method !== 'HEAD') return false
  const url = new URL(details.url)
  if (url.username || url.password || url.origin === target.origin) return false
  return url.protocol === 'http:' || url.protocol === 'https:'
}

/** Hosted applications may display remote images without gaining general network access. */
export function passesAsExternalImageResource(
  target: HostedApplication,
  details: { url: string, method?: string, resourceType?: string }
): boolean {
  if (target.kind !== 'app' || details.resourceType !== 'image' || !URL.canParse(details.url)) return false
  if (details.method !== undefined && details.method !== 'GET' && details.method !== 'HEAD') return false
  const url = new URL(details.url)
  if (url.username || url.password || url.origin === target.origin) return false
  return url.protocol === 'http:' || url.protocol === 'https:'
}

/**
 * Archived articles keep links to the source site. Those belong in the user's
 * browser; anything on the platform origin must stay inside the hosted view.
 */
function opensExternally(target: HostedApplication, raw: string): boolean {
  if (!URL.canParse(raw)) return false
  const url = new URL(raw)
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== target.origin
}

export class HostedAppView {
  private active?: OpenApplication

  constructor(
    private credential: () => EnterpriseWebSession | undefined,
    private changed: () => void,
    private note: (line: string) => void,
    private appearance?: () => { theme: 'light' | 'dark', palette?: EnterprisePalette, accent?: EnterpriseAccent } | undefined
  ) {}

  snapshot(): EnterpriseHostedAppState | undefined {
    return this.active && {
      kind: this.active.target.kind,
      slug: this.active.target.slug,
      phase: this.active.phase,
      ...(this.active.contentInset === undefined ? {} : { contentInset: this.active.contentInset })
    }
  }

  visibleView(): WebContentsView | undefined {
    const view = this.active?.view
    if (view?.getVisible()) return view
  }

  open(owner: BrowserWindow, target: HostedApplication): void {
    if (this.active?.owner === owner && this.active.target.origin === target.origin && this.active.target.path === target.path &&
        this.active.target.query === target.query && this.active.phase !== 'error') return
    this.close()
    const active: OpenApplication = { owner, target, phase: 'loading' }
    this.active = active
    this.changed()
    try {
      this.load(active)
    } catch {
      this.fail(active, 'setup')
    }
  }

  private load(active: OpenApplication): void {
    const { owner, target } = active
    const isolated = session.fromPartition(`enterprise-app-${randomUUID()}`)
    active.isolated = isolated
    const view = new WebContentsView({
      webPreferences: { session: isolated, contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true }
    })
    active.view = view
    view.setVisible(false)
    if (target.kind === 'knowledge-file') view.setBackgroundColor(this.surfaceColor())
    const contents = view.webContents
    const authorized = (details: { url: string, webContentsId?: number }): EnterpriseWebSession | undefined => {
      if (this.active !== active || active.view !== view || details.webContentsId !== contents.id ||
          !ownsRequest(target, details.url, true)) return
      const credential = this.credential()
      if (credential && new URL(credential.base).origin === target.origin && credential.expiresAt > Date.now()) return credential
      // A request can hit the view during renewal. Surface expiry as retryable
      // instead of leaving the displayed app with a broken authenticated API.
      queueMicrotask(() => this.fail(active, 'session_expired'))
    }
    const allowedStorageRequest = (details: { url: string, method?: string, webContentsId?: number }): boolean =>
      this.active === active && active.view === view && details.webContentsId === contents.id &&
      passesAsStorageResource(target, details)
    const allowedExternalImageRequest = (details: { url: string, method?: string, resourceType?: string, webContentsId?: number }): boolean =>
      this.active === active && active.view === view && details.webContentsId === contents.id &&
      passesAsExternalImageResource(target, details)
    isolated.setPermissionCheckHandler(() => false)
    isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    isolated.webRequest.onBeforeRequest(NETWORK_REQUESTS, (details, callback) => {
      callback({ cancel: !authorized(details) && !allowedStorageRequest(details) && !allowedExternalImageRequest(details) })
    })
    // Keep the enterprise credential out of the app's cookie store and preload.
    // The workspace renews it, and only this app's proxy route receives it. Storage
    // hosts belong to signed URLs and deliberately receive no cookie.
    isolated.webRequest.onBeforeSendHeaders(NETWORK_REQUESTS, (details, callback) => {
      const credential = authorized(details)
      if (!credential) {
        if (allowedStorageRequest(details)) {
          callback({})
          return
        }
        if (allowedExternalImageRequest(details)) {
          const requestHeaders = Object.fromEntries(Object.entries(details.requestHeaders)
            .filter(([key]) => !['cookie', 'authorization'].includes(key.toLowerCase())))
          callback({ requestHeaders })
          return
        }
        callback({ cancel: true })
        return
      }
      const requestHeaders = Object.fromEntries(Object.entries(details.requestHeaders)
        .filter(([key]) => !['cookie', 'authorization'].includes(key.toLowerCase())))
      requestHeaders.Cookie = `${credential.cookieName}=${credential.cookie}`
      callback({ requestHeaders })
    })
    const allowNavigation = (event: Electron.Event<{ url: string, isMainFrame: boolean }>): void => {
      if (ownsRequest(target, event.url)) return
      // Preview documents render converted HTML and media in child frames served by the
      // storage host. Only the document's own frame is held to the platform origin.
      if (target.kind === 'knowledge-file' && !event.isMainFrame) return
      event.preventDefault()
    }
    contents.on('will-frame-navigate', allowNavigation)
    contents.on('will-redirect', (event, url, _isInPlace, isMainFrame) => {
      if (ownsRequest(target, url)) return
      if (target.kind === 'knowledge-file' && !isMainFrame) return
      event.preventDefault()
    })
    contents.on('will-attach-webview', event => event.preventDefault())
    contents.setWindowOpenHandler(({ url, postBody }) => {
      if (!postBody && opensExternally(target, url)) {
        void shell.openExternal(url).catch(() => this.note('[enterprise-app] external_link_failed'))
      }
      return { action: 'deny' }
    })
    contents.on('did-navigate', (_event, _url, status) => {
      if (status >= 400) this.fail(active, `http_${status}`)
    })
    // A permitted in-document navigation replaces the stylesheet scope, so both are
    // re-delivered on every completed load and theme changes still reuse the guard.
    contents.on('did-finish-load', () => {
      if (this.active !== active || active.view !== view) return
      active.measuredWidth = undefined
      active.measuringWidth = undefined
      active.measureRevision = (active.measureRevision ?? 0) + 1
      if (active.phase === 'ready') this.measureContent(active)
      void contents.insertCSS(READER_FRAME_LAYOUT_CSS).catch(() => this.note('[enterprise-app] reader_layout_failed'))
      // A new document starts without the host dataset, and `present()` may have
      // stamped the summary while it was still loading, so an application always
      // receives the current theme once per finished load instead of using the cache.
      if (active.target.kind === 'app') {
        const appearance = this.appearance?.()
        if (!appearance) {
          this.applyFrameTheme(active)
          return
        }
        active.theme = appearance.theme
        this.deliverHostedAppTheme(active, appearance.theme)
        this.applyFrameTheme(active)
        return
      }
      this.applyTheme(active, true)
      this.applyFrameTheme(active)
    })
    contents.on('did-frame-finish-load', (_event, isMainFrame, frameProcessId, frameRoutingId) => {
      if (this.active !== active || active.view !== view || isMainFrame || active.target.kind !== 'knowledge-file') return
      const frame = webFrameMain.fromId(frameProcessId, frameRoutingId)
      if (!frame) return
      const appearance = this.appearance?.()
      if (!appearance) return
      void frame.executeJavaScript(frameThemeScript(appearance.theme)).catch(() => this.note('[enterprise-app] frame_theme_delivery_failed'))
    })
    contents.once('render-process-gone', () => this.fail(active, 'renderer_gone'))
    contents.once('destroyed', () => {
      if (active.view === view) this.fail(active, 'view_destroyed')
    })
    owner.contentView.addChildView(view)
    active.timer = setTimeout(() => this.fail(active, 'load_timeout'), LOAD_TIMEOUT_MS)
    void contents.loadURL(target.origin + target.path + target.query + (target.kind === 'app' ? '/' : '')).then(() => {
      if (this.active !== active || active.view !== view) return
      clearTimeout(active.timer)
      active.phase = 'ready'
      this.changed()
      this.measureContent(active)
    }).catch(() => this.fail(active, 'load'))
  }

  present(bounds: Rectangle | undefined): void {
    const active = this.active
    if (!active?.view) return
    if (bounds) active.view.setBounds(bounds)
    const visible = active.phase === 'ready' && !!bounds && bounds.width > 0 && bounds.height > 0
    active.view.setVisible(visible)
    if (visible) this.applyTheme(active, false)
    if (visible && !active.focused) {
      active.focused = true
      active.view.webContents.focus()
    }
    if (active.phase === 'ready' && bounds && bounds.width > 0) this.measureContent(active)
  }

  private measureContent(active: OpenApplication): void {
    const view = active.view
    const contents = view?.webContents
    if (!view || !contents || contents.isDestroyed() || active.phase !== 'ready') return
    const width = Math.round(view.getBounds()?.width ?? 0)
    if (!width || active.measuredWidth === width || active.measuringWidth === width) return
    active.measuringWidth = width
    const revision = (active.measureRevision ?? 0) + 1
    active.measureRevision = revision
    void contents.executeJavaScript(HOSTED_CONTENT_INSET_SCRIPT).then(value => {
      if (this.active !== active || active.view !== view || active.measureRevision !== revision) return
      active.measuringWidth = undefined
      if (typeof value !== 'number' || !Number.isFinite(value)) return
      const inset = Math.round(value)
      if (inset < 0 || inset > 2000) return
      active.measuredWidth = width
      if (active.contentInset === inset) return
      active.contentInset = inset
      this.changed()
    }).catch(() => {
      if (this.active !== active || active.measureRevision !== revision) return
      active.measuringWidth = undefined
      this.note('[enterprise-app] content_inset_failed')
    })
  }

  async retry(refresh: () => Promise<boolean>): Promise<void> {
    const active = this.active
    if (active?.phase !== 'error') return
    if (await refresh() && this.active === active && !active.owner.isDestroyed()) this.open(active.owner, active.target)
  }

  close(): boolean {
    const current = this.active
    if (!current) return false
    this.active = undefined
    this.release(current)
    return true
  }

  /**
   * Preview pages are platform documents, so they follow the host palette like module routes.
   * Hosted applications own their palettes; they only receive the resolved mode.
   */
  private applyTheme(active: OpenApplication, styles: boolean): void {
    const kind = active.target.kind
    if (kind !== 'app' && kind !== 'knowledge-file') return
    const contents = active.view?.webContents
    if (!contents || contents.isDestroyed()) return
    const appearance = this.appearance?.()
    if (!appearance) return
    if (kind === 'app') {
      if (active.theme === appearance.theme) return
      active.theme = appearance.theme
      this.deliverHostedAppTheme(active, appearance.theme)
      return
    }
    const summary = `${appearance.theme}:${appearance.palette ? appearance.palette.surface.join(' ') : 'absent'}:${appearance.accent ? JSON.stringify(appearance.accent) : 'default'}`
    if (!styles && active.theme === summary) return
    active.theme = summary
    if (styles) void contents.insertCSS(MODULE_THEME_CSS).catch(() => this.note('[enterprise-app] theme_style_failed'))
    void contents.executeJavaScript(moduleThemeScript(appearance.theme, appearance.palette, undefined, undefined, undefined, appearance.accent))
      .catch(() => this.note('[enterprise-app] theme_delivery_failed'))
  }

  private deliverHostedAppTheme(active: OpenApplication, theme: 'light' | 'dark'): void {
    const contents = active.view?.webContents
    if (!contents || contents.isDestroyed()) return
    void contents.executeJavaScript(hostedAppThemeScript(theme)).catch(() => {
      // The document may still be navigating; the next finish or presentation retries.
      if (this.active === active && active.theme === theme) active.theme = undefined
      this.note('[enterprise-app] theme_delivery_failed')
    })
  }

  private applyFrameTheme(active: OpenApplication): void {
    if (active.target.kind !== 'knowledge-file') return
    const contents = active.view?.webContents
    if (!contents || contents.isDestroyed()) return
    const appearance = this.appearance?.()
    if (!appearance) return
    const mainFrame = contents.mainFrame
    if (!mainFrame || !Array.isArray(mainFrame.framesInSubtree)) return
    for (const frame of mainFrame.framesInSubtree) {
      if (frame === contents.mainFrame || frame.isDestroyed() || frame.detached) continue
      void frame.executeJavaScript(frameThemeScript(appearance.theme)).catch(() => this.note('[enterprise-app] frame_theme_delivery_failed'))
    }
  }

  private surfaceColor(): string {
    const appearance = this.appearance?.()
    const surface = appearance?.palette?.surface
    if (surface) return `#${surface.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
    return appearance?.theme === 'dark' ? '#141416' : '#ffffff'
  }

  private fail(active: OpenApplication, stage: string): void {
    if (this.active !== active || active.phase === 'error') return
    active.phase = 'error'
    this.release(active)
    this.note(`[enterprise-app] failed stage=${stage}`)
    this.changed()
  }

  private release(active: OpenApplication): void {
    clearTimeout(active.timer)
    const { view, isolated } = active
    active.view = undefined
    active.isolated = undefined
    // The partition can outlive its view. Deny late requests without retaining
    // the former owner, the view, or the credential callback in its handlers.
    isolated?.webRequest.onBeforeRequest(NETWORK_REQUESTS, (_details, callback) => callback({ cancel: true }))
    isolated?.webRequest.onBeforeSendHeaders(NETWORK_REQUESTS, (_details, callback) => callback({ cancel: true }))
    if (view && !active.owner.isDestroyed()) active.owner.contentView.removeChildView(view)
    const contents = view?.webContents
    if (contents && !contents.isDestroyed()) contents.close()
    if (!isolated) return
    void Promise.all([isolated.clearStorageData(), isolated.closeAllConnections()])
      .catch(() => this.note('[enterprise-app] session_cleanup_failed'))
  }
}
