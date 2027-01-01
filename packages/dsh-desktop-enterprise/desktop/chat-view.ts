import { resolveEnterpriseUrl } from 'dsh-desktop-enterprise/deep-link'
import { moduleRoot, switchingModule, tryModuleNavigation } from '../../dtt-desktop-enterprise/desktop/module-navigation'
import { enterpriseChatPathname } from './shared/enterprise-chat-path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { app, session, shell, WebContentsView, type BrowserWindow, type Session, type WebContents } from 'electron'
import { enterpriseModulePath, parseEnterpriseNavigation, parseChatPage, parseChatId, parseChatName, parseChatPresentation, parseRunningConversations, type EnterpriseChatFrame, type EnterpriseChatHistory, type EnterpriseChatLandingGeometry, type EnterpriseChatPresentation, type EnterpriseChatViewState } from './shared/enterprise-chat-view'
import type { EnterpriseDesktopRuntime } from './enterprise-desktop'
import { MODULE_ROUTE_PATTERN, MODULE_THEME_CSS, moduleThemeScript } from './chat-module-theme'
import { chatDialogViewportScript, guardChatDialogViewportScript } from './chat-dialog-viewport'
import { enterpriseWebOriginOverride } from '../../dtt-desktop-enterprise/desktop/web-origin-override'
import { EnterpriseSettingsView } from './settings-view'
import { SettingsBackdrop } from '../../dtt-desktop-enterprise/desktop/settings-backdrop'
import { EnterpriseRailTooltip } from '../../dtt-desktop-enterprise/desktop/rail-hint'
import { chatLocaleScript } from './chat-locale'
import { FULLSCREEN_MODULE_CAPTION_CSS, chatLayoutCss } from './chat-layout'
import { closeTransientOverlaysScript } from '../../dtt-desktop-enterprise/desktop/dismiss-overlays'
import { animateEnterpriseContent } from '../../dtt-desktop-enterprise/desktop/workspace-content-arrival'
import workspaceContentMotion from '../../dtt-desktop-ui/workspace/static/workspace-content-motion.css?raw'
import { playChatLandingCasesScript, prepareChatLandingCasesScript } from './chat-landing-case-motion'
import { chatLandingGeometryScript, parseChatLandingGeometry } from './chat-landing-geometry'
import { chatLandingTextMotionScript } from './chat-landing-text-motion'
import { parseEnterpriseProfile, type EnterpriseProfile } from '../../dtt-desktop-enterprise/desktop/shared/enterprise-profile'
import { parseUsageSummary, parseUsageStorage, type EnterpriseUsage, type UsageSection } from './shared/enterprise-usage'
import { EnterprisePlatformError, isEnterprisePlatformError } from './enterprise-request'
import { HostedAppView, hostedApplication } from './hosted-app-view'
import { ChatHistoryReads, DttEnterpriseChatView } from './chat-view-dtt'
import type { EnterpriseWebSession } from './web-session'
import { EnterpriseChatProjects } from './chat-projects'
import { projectUuid, type ChatProjectsState, type ProjectConversationPage } from './shared/chat-projects'

/** Remote Chat gets its own in-memory browser session and a presentation-only preload. */
const DOCUMENT_LOAD_TIMEOUT_MS = 45_000
const OVERLAY_EXIT_TIMEOUT_MS = 750
const CHAT_PRESENTATION_WORLD = 1001
const LANDING_GEOMETRY_TIMEOUT_MS = 120
const LANDING_HANDOFF_TIMEOUT_MS = 120
const LANDING_CASE_PREPARE_TIMEOUT_MS = 70
const LANDING_TEXT_MOTION_TIMEOUT_MS = 155
const INITIAL_BACKOFF_MS = [2_000, 5_000, 10_000]
const RENEWAL_BACKOFF_MS = [2_000, 5_000, 10_000, 30_000]
const PROFILE_FOCUS_FLOOR_MS = 1_000
const PROFILE_WRITE_METHODS = new Map([
  ['/api/v1/user/avatar', 'POST'],
  ['/api/v1/user/profile/nickname', 'PATCH']
])
const RETRYABLE_NETWORK_CODES = new Set([
  'ERR_CONNECTION_RESET',
  'ERR_CONNECTION_REFUSED',
  'ERR_INTERNET_DISCONNECTED',
  'ERR_NETWORK_CHANGED',
  'ERR_NAME_NOT_RESOLVED',
  'ERR_TIMED_OUT',
])

type ExchangeStage = 'session' | 'cookie' | 'load' | 'renew'

/**
 * Retry only listed transport failures. isTransientPlatformError treats every Error as transient,
 * which would also retry identity changes and keep a dead session alive.
 */
function isRetryableChatExchangeError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  if (error.message === 'Enterprise account changed.' || error.message === 'Enterprise login required.') return false
  const status = (error instanceof EnterprisePlatformError || 'status' in error) ? (error as { status?: unknown }).status : undefined
  if (status === 401 || status === 409) return false
  if (status === 'timeout') return true
  if (typeof status === 'number' && (status === 408 || status === 429 || status >= 500)) return true
  if (isEnterprisePlatformError(error) && (error.code === 'network_error' || error.uncertain)) return true
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' && RETRYABLE_NETWORK_CODES.has(code)
}

/**
 * macOS quitAndInstall destroys the host window and its child views, then emits `closed`.
 * The webContents getter throws once that native object is gone.
 */
function liveWebContents(view: WebContentsView): WebContents | undefined {
  try {
    const contents = view.webContents
    return contents.isDestroyed() ? undefined : contents
  } catch (error) {
    if (error instanceof TypeError && error.message === 'Object has been destroyed') return undefined
    throw error
  }
}

function exchangeErrorLabel(error: unknown): string {
  const value = error && typeof error === 'object' ? error as { status?: unknown, code?: unknown } : {}
  const status = typeof value.status === 'number' || typeof value.status === 'string' ? String(value.status).slice(0, 16) : 'transport'
  const code = typeof value.code === 'string' && /^[A-Za-z0-9_-]{1,64}$/u.test(value.code) ? value.code : ''
  return `status=${status}${code ? ` code=${code}` : ''}`
}

function backoffStep(steps: readonly number[], attempt: number): number {
  const index = Math.min(Math.max(attempt, 0), steps.length - 1)
  return steps[index] ?? 30_000
}

/** Spread retries so chat renewal does not line up with the work poll or other windows. */
function backoffDelay(baseMs: number): number {
  return Math.round(baseMs * (0.8 + Math.random() * 0.4))
}

function normalizePath(p: string): string {
  return p.replace(/\/+$/u, '')
}

function resolvePreloadPath(): string {
  const candidates = [
    fileURLToPath(new URL('../preload/enterprise-chat.cjs', import.meta.url)),
    join(app.getAppPath(), 'out/preload/enterprise-chat.cjs'),
    join(process.cwd(), 'out/preload/enterprise-chat.cjs'),
    join(import.meta.dirname, '../preload/enterprise-chat.cjs')
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return candidates[0]!
}

const CATALOG_DETAIL_ROUTE = /^\/workspace\/(?:capabilities|apps|skills|square)(?:\/|$)/u
const DIALOG_HOST_MASK_ID = 'dsh-chat-dialog-host-mask'

/** The expanded view stays anchored at the content seat; dim the exposed chrome beside it. */
function hostDialogMaskScript(left: number, top: number, mode: 'prepare' | 'show'): string {
  const width = Math.max(0, left)
  const height = Math.max(0, top)
  return `(() => {
    document.getElementById(${JSON.stringify(DIALOG_HOST_MASK_ID)})?.remove();
    if (${width} <= 0 && ${height} <= 0) return false;
    const mask = document.createElement('div');
    mask.id = ${JSON.stringify(DIALOG_HOST_MASK_ID)};
    mask.setAttribute('aria-hidden', 'true');
    mask.style.cssText = 'position:fixed;inset:0;z-index:900;pointer-events:none';
    const add = (x, y, width, height) => {
      const strip = document.createElement('div');
      strip.style.cssText = 'position:fixed;background:rgba(0,0,0,0.4);pointer-events:none;will-change:opacity;opacity:0;left:' + x + 'px;top:' + y + 'px;width:' + width + ';height:' + height;
      mask.appendChild(strip);
    };
    if (${width} > 0) add(0, 0, ${width} + 'px', '100vh');
    if (${height} > 0) add(${width}, 0, 'calc(100vw - ' + ${width} + 'px)', ${height} + 'px');
    if (${JSON.stringify(mode)} === 'show') for (const strip of mask.children) { strip.style.opacity = '1'; strip.style.pointerEvents = 'auto'; }
    document.body.appendChild(mask);
    return true;
  })()`
}

function startHostDialogMaskScript(): string {
  return `(() => {
    const mask = document.getElementById(${JSON.stringify(DIALOG_HOST_MASK_ID)});
    if (!mask) return false;
    for (const strip of mask.children) { strip.style.opacity = '1'; strip.style.pointerEvents = 'auto'; }
    return true;
  })()`
}

function hideHostDialogMaskScript(): string {
  return `(() => {
    const mask = document.getElementById(${JSON.stringify(DIALOG_HOST_MASK_ID)});
    if (!mask) return false;
    requestAnimationFrame(() => {
      if (!mask.isConnected) return;
      for (const strip of mask.children) { strip.style.opacity = '0'; strip.style.pointerEvents = 'none'; }
    });
    return true;
  })()`
}

function clearHostDialogMaskScript(): string {
  return `(() => { document.getElementById(${JSON.stringify(DIALOG_HOST_MASK_ID)})?.remove(); return true; })()`
}

/** A document load that never settles (platform stalls mid-deploy) must not pin the exchange forever. */
async function loadWithin<T>(operation: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([operation, new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Chat document load timed out.'), { status: 'timeout' })), ms) })])
  } finally { clearTimeout(timer) }
}

export class EnterpriseChatView {
  private projects?: EnterpriseChatProjects
  private projectsRequested = false
  // Projects have no server push; re-read when any Desktop window regains focus.
  private readonly refreshProjectsOnFocus = (): void => { this.projects?.refreshOnFocus() }
  private profileFocusAt = -Infinity
  // Account refreshes may be triggered by several windows in quick succession.
  private readonly refreshProfileOnFocus = (_event: Electron.Event, window: BrowserWindow): void => {
    const main = this.notificationWindow?.()
    if (main !== window || window.isDestroyed()) return
    if (Date.now() - this.profileFocusAt < PROFILE_FOCUS_FLOOR_MS) return
    this.profileFocusAt = Date.now()
    void this.enterprise.profileWindowFocused().catch(() => this.note('[enterprise-chat] foreground_profile_refresh_failed'))
  }
  private projectFocusBound = false
  private modalOpen = false
  private modalOpening = false
  private modalRequest = 0
  private dialogMaskGeometry?: string
  private viewBackground?: string
  private viewRadius?: number
  private deliveredNavigationToggle?: 'en' | 'zh' | null
  private dialogViewport?: { pathname: string; script: string; ready: Promise<void> }
  private dialogViewportRevision = 0
  private preparingLanding?: { view: WebContentsView; url: string }
  private landingCaseRevision = 0
  private landing?: boolean
  private landingPath?: string
  private workspaceDockPath?: string
  private navigation?: ReturnType<typeof parseEnterpriseNavigation>
  private navigationRequest = 0
  private workspaceArrival?: symbol
  private origin?: string
  private base?: string
  private apiBase?: string
  private readonly historyReads = new ChatHistoryReads()
  private routes = new Map<string, string>()
  private deletedConversations = new Set<string>()
  /** Reported by the current enterprise document; a new document starts empty and reports again. */
  private running: string[] = []
  private view?: WebContentsView
  private overlayExitView?: WebContentsView
  private isolated?: Session
  private owner?: BrowserWindow
  private key?: string
  private generation = 0
  private timer?: NodeJS.Timeout
  private pending?: Promise<void>
  private initialAttempt = 0
  private renewalAttempt = 0
  private backoffScheduled = false
  /** True after a workspace document has been ready, so later redirects stay on the renewal schedule. */
  private renewalMode = false
  /** Finite recovery budget after the document leaves /workspace. Independent of the on-workspace renewal counter. */
  private offWorkspaceAttempt = 0
  /** Set while a recovery load is in flight, so its login redirect is not treated as a terminal navigation. */
  private offWorkspaceRecovery = false
  private unsubscribe!: () => void
  private state: EnterpriseChatViewState = { phase: 'idle' }
  private connectionError?: unknown
  private presentation?: EnterpriseChatPresentation
  private settingsView?: EnterpriseSettingsView
  private readonly settingsBackdrop!: SettingsBackdrop
  private readonly railTooltip!: EnterpriseRailTooltip
  private removeOwnerListeners?: () => void
  private get settingsSection() { return this.settingsView?.section }

  private appearance?: string
  private deliveredThemeScript?: string
  private deliveredLocale?: string
  private navigatingMainFrame = false
  private landingTextMotionRevision = 0
  private deliveredFullscreen = false
  private fullscreenRevision = 0
  private fullscreenCssKey?: string

  private webCredential?: EnterpriseWebSession
  private readonly hostedApp!: HostedAppView

  constructor(private enterprise: EnterpriseDesktopRuntime, private note: (line: string) => void, private notificationWindow?: () => BrowserWindow | undefined, options?: { mode?: 'bisheng' | 'dtt' }) {
    if (options?.mode === 'dtt') {
      return new DttEnterpriseChatView(enterprise, note, notificationWindow) as unknown as EnterpriseChatView
    }
    app.on('browser-window-focus', this.refreshProfileOnFocus)
    let profile = enterprise.snapshot().user
    this.settingsBackdrop = new SettingsBackdrop(note)
    this.railTooltip = new EnterpriseRailTooltip(note)
    this.hostedApp = new HostedAppView(() => {
      const account = this.enterprise.snapshot()
      if (account.connected && this.webCredential?.connectionKey === account.connectionKey) return this.webCredential
    }, () => { this.layout(); this.notify() }, note, () => this.presentation && { theme: this.presentation.theme, palette: this.presentation.palette, accent: this.presentation.accent })
    this.unsubscribe = enterprise.subscribe((state) => {
      const nextProfile = state.user
      const profileChanged = profile?.username !== nextProfile?.username ||
        profile?.display_name !== nextProfile?.display_name || profile?.avatar !== nextProfile?.avatar
      profile = nextProfile
      if (!state.connected || (this.key !== undefined && state.connectionKey !== this.key)) this.clear()
      else if (profileChanged && nextProfile) this.notifyWorkspaceProfileChanged()
      this.notify()
      if (state.connected && !this.view && this.state.phase !== 'error' && this.presentation && this.owner && !this.owner.isDestroyed()) {
        void this.connect()
      }
    })
  }

  snapshot(): EnterpriseChatViewState {
    const account = this.enterprise.snapshot()
    const url = this.view ? this.pageURL(this.view.webContents.getURL() || 'about:blank') : undefined
    const projectId = url?.pathname === '/workspace/c/new' ? url.searchParams.get('projectId') : undefined
    return {
      ...this.state,
      settingsProtocolVersion: 1,
      hostedApp: this.hostedApp.snapshot(),
      settingsSection: this.settingsSection,
      settingsReady: this.settingsView?.isReady() ?? false,
      settingsFailure: this.settingsView?.failure,
      navigation: this.navigation,
      path: url?.pathname.replace(/^\/workspace/u, ''),
      landing: this.landing,
      workspaceDockOpen: this.workspaceDockPath !== undefined && this.workspaceDockPath === url?.pathname,
      epoch: this.generation,
      // Profile warmup publishes can arrive after the first connected snapshot.
      // Carry their revision through the existing notification, without resetting the view.
      accountRevision: account.revision,
      conversationId: url?.pathname.match(/\/workspace\/(?:c|chat|linsight)\/([a-zA-Z0-9_-]+)/u)?.[1],
      connected: account.connected,
      projectScope: account.connected ? account.connectionKey : undefined,
      draftProjectId: projectId && /^[a-zA-Z0-9_-]{1,128}$/u.test(projectId) ? projectId : undefined,
      ...(this.running.length ? { running: this.running } : {})
    }
  }

  private notify(): void {
    const window = this.notificationWindow?.() ?? this.owner
    if (window && !window.isDestroyed()) window.webContents.send('enterprise-chat:changed', this.snapshot())
  }

  private notifyWorkspaceProfileChanged(): void {
    const contents = this.view?.webContents
    if (!contents || contents.isDestroyed()) return
    const url = this.pageURL(contents.getURL() || 'about:blank')
    if (url.origin !== this.origin || !/^\/workspace(?:\/|$)/u.test(url.pathname)) return
    // The embedded page refreshes its own profile with its existing web session.
    contents.send('enterprise-chat:profile-changed')
  }

  present(window: BrowserWindow, input: unknown): EnterpriseChatViewState {
    return this.applyPresentation(window, parseChatPresentation(input))
  }

  private applyPresentation(window: BrowserWindow, presentation: EnterpriseChatPresentation): EnterpriseChatViewState {
    if (this.presentation?.workspaceModule !== presentation.workspaceModule) this.workspaceArrival = undefined
    this.presentation = presentation
    if (!presentation.visible || presentation.settings) this.preparingLanding = undefined
    if (this.owner !== window) {
      this.removeOwnerListeners?.()
      this.clear()
      this.owner = window
      const dismissHint = () => this.dismissRailHint()
      const hintEvents = ['blur', 'hide', 'minimize', 'move', 'resize'] as const
      const onOwnerNavigation = (_event: Electron.Event, _url: string, _inPlace: boolean, isMainFrame: boolean): void => {
        if (!isMainFrame || !this.presentation) return
        this.dismissRailHint()
        this.preparingLanding = undefined
        this.presentation = { ...this.presentation, visible: false, backdrop: false, settings: undefined }
        this.syncSettings()
        this.layout()
      }
      const onOwnerClosed = (): void => {
        if (this.owner !== window) return
        this.removeOwnerListeners?.()
        this.clear()
        this.owner = undefined
      }
      const events: NodeJS.EventEmitter = window
      for (const event of hintEvents) events.on(event, dismissHint)
      window.on('resize', this.fitVisibleViewToWindow)
      window.once('closed', onOwnerClosed)
      const ownerContents = window.webContents
      ownerContents.on('did-start-navigation', onOwnerNavigation)
      this.removeOwnerListeners = () => {
        for (const event of hintEvents) events.off(event, dismissHint)
        window.off('resize', this.fitVisibleViewToWindow)
        window.off('closed', onOwnerClosed)
        ownerContents.off('did-start-navigation', onOwnerNavigation)
        this.removeOwnerListeners = undefined
      }
    }
    const view = this.view
    if (presentation.settings || presentation.backdrop) this.dismissRailHint()
    if ((!presentation.visible || presentation.settings) && view?.getVisible() && this.overlayExitView !== view) {
      // Keep Chromium painting while its portaled overlays finish their exit.
      this.overlayExitView = view
      void this.closeTransientOverlays(view).finally(() => {
        if (this.overlayExitView !== view) return
        this.overlayExitView = undefined
        this.layout()
        if (!view.getVisible()) void this.closeTransientOverlays(view)
      })
    }
    this.layout()
    if (this.state.phase !== 'error' && this.enterprise.snapshot().connected && !this.view) void this.connect()
    if (this.view) this.syncSettings()
    return this.snapshot()
  }

  /** The host keeps Work painted until the newly shown Chat renderer has had a frame. */
  async presentWithLandingHandoff(window: BrowserWindow, input: unknown): Promise<EnterpriseChatViewState> {
    const presentation = parseChatPresentation(input)
    const view = this.view, epoch = this.generation
    if (!presentation.visible || !presentation.landingHandoff || presentation.settings ||
        !view || view.getVisible() || this.preparingLanding || this.owner !== window || window.isDestroyed() ||
        window.webContents.isDestroyed() || view.webContents.isDestroyed() || this.state.phase !== 'ready' ||
        this.landing !== true || this.landingPath !== '/workspace/c/new' || this.modalOpen || this.settingsSection ||
        presentation.bounds.width <= 0 || presentation.bounds.height <= 0) return this.applyPresentation(window, presentation)
    const url = view.webContents.getURL(), page = this.pageURL(url || 'about:blank')
    if (page.origin !== this.origin || page.pathname !== '/workspace/c/new') return this.applyPresentation(window, presentation)
    const frame = view.webContents.mainFrame
    const handoff = { view, url }
    const revision = ++this.landingCaseRevision
    const ready = () => this.owner === window && !window.isDestroyed() && !window.webContents.isDestroyed() &&
      this.view === view && epoch === this.generation && !view.webContents.isDestroyed() &&
      view.webContents.mainFrame === frame && view.webContents.getURL() === url &&
      this.presentation?.visible && !this.presentation.settings && this.state.phase === 'ready' &&
      this.landing === true && this.landingPath === '/workspace/c/new' && !this.modalOpen && !this.settingsSection
    const deadline = Date.now() + LANDING_HANDOFF_TIMEOUT_MS
    this.preparingLanding = handoff
    this.applyPresentation(window, presentation)
    try {
      const code = prepareChatLandingCasesScript(url, revision, Date.now() + LANDING_CASE_PREPARE_TIMEOUT_MS)
      await loadWithin(view.webContents.executeJavaScriptInIsolatedWorld(CHAT_PRESENTATION_WORLD, [{ code }]), LANDING_CASE_PREPARE_TIMEOUT_MS)
    } catch {
      if (this.preparingLanding === handoff && ready()) this.note('[enterprise-chat] landing_case_prepare_unavailable')
    }
    // Bounds, theme and presenter updates can arrive while the hidden renderer is preparing.
    // A newer hide or navigation must not reveal the old landing when this promise settles.
    if (this.preparingLanding !== handoff) return this.snapshot()
    this.preparingLanding = undefined
    this.layout()
    if (!ready() || !view.getVisible()) return this.snapshot()
    const code = playChatLandingCasesScript(url, revision)
    try {
      await loadWithin(view.webContents.executeJavaScriptInIsolatedWorld(CHAT_PRESENTATION_WORLD, [{ code }]), Math.max(1, deadline - Date.now()))
    } catch {
      if (ready() && view.getVisible()) this.note('[enterprise-chat] landing_handoff_unavailable')
    }
    return this.snapshot()
  }

  async capture(window: BrowserWindow): Promise<EnterpriseChatFrame | undefined> {
    const view = this.hostedApp.visibleView() ?? this.view, epoch = this.generation
    if (window !== this.owner || window.isDestroyed() || !view?.getVisible() || this.state.phase !== 'ready') return
    const bounds = view.getBounds()
    const url = view.webContents.getURL()
    const zoom = window.webContents.getZoomFactor()
    try {
      const image = await loadWithin(view.webContents.capturePage(), 1_500)
      // Navigation, logout and native resizing invalidate a frame captured for the old surface.
      if (epoch !== this.generation || view !== (this.hostedApp.visibleView() ?? this.view) || !this.presentation?.visible || window.isDestroyed() ||
        url !== view.webContents.getURL() || zoom !== window.webContents.getZoomFactor() ||
        JSON.stringify(bounds) !== JSON.stringify(view.getBounds()) || image.isEmpty()) return
      return { dataURL: image.toDataURL(), bounds: { x: bounds.x / zoom, y: bounds.y / zoom, width: bounds.width / zoom, height: bounds.height / zoom } }
    } catch (error) {
      // A failed backing must not prevent the host menu from receiving input.
      this.note(`[enterprise-chat] overlay_capture_failed: ${error instanceof Error ? error.message : 'unknown capture error'}`)
      return undefined
    }
  }

  /** Measure the landing and its bottom controls without capturing or exposing draft content. */
  async landingGeometry(window: BrowserWindow): Promise<EnterpriseChatLandingGeometry | undefined> {
    const view = this.view, presentation = this.presentation, epoch = this.generation
    if (!view || !presentation || presentation.bounds.width <= 0 || presentation.bounds.height <= 0) return
    const ready = () => this.view === view && epoch === this.generation && this.owner === window && !window.isDestroyed() &&
      !window.webContents.isDestroyed() && !view.webContents.isDestroyed() && this.state.phase === 'ready' &&
      this.landing === true && this.landingPath === '/workspace/c/new' && !this.modalOpen && !this.settingsSection && !this.presentation?.settings
    if (!ready()) return
    const url = view.webContents.getURL(), page = this.pageURL(url || 'about:blank')
    if (page.origin !== this.origin || page.pathname !== '/workspace/c/new') return
    // A cached Chat can be measured from Work. Keep it hidden but put its current seat in place.
    if (!presentation.visible) this.layout(true)
    const bounds = view.getBounds(), hostZoom = window.webContents.getZoomFactor(), viewZoom = view.webContents.getZoomFactor()
    if (bounds.width <= 0 || bounds.height <= 0) return
    const seatWidth = bounds.width / viewZoom, seatHeight = bounds.height / viewZoom
    const frame = view.webContents.mainFrame, contentSize = window.getContentSize().join(',')
    const current = () => ready() && view.webContents.mainFrame === frame && view.webContents.getURL() === url &&
      window.webContents.getZoomFactor() === hostZoom && view.webContents.getZoomFactor() === viewZoom &&
      window.getContentSize().join(',') === contentSize && JSON.stringify(view.getBounds()) === JSON.stringify(bounds) &&
      this.presentation?.visible === presentation.visible && this.presentation.theme === presentation.theme &&
      this.presentation.locale === presentation.locale && this.presentation.landingComposerWidth === presentation.landingComposerWidth &&
      this.presentation.landingComposerCenter === presentation.landingComposerCenter &&
      JSON.stringify(this.presentation.bounds) === JSON.stringify(presentation.bounds)
    const code = chatLandingGeometryScript(url, seatWidth, seatHeight)
    const deadline = Date.now() + LANDING_GEOMETRY_TIMEOUT_MS
    const sample = async (): Promise<unknown> => {
      // Geometry must include the current Work width before it becomes an animation endpoint.
      if (presentation.landingComposerWidth !== undefined) await this.dialogViewport?.ready
      for (let attempt = 0; attempt < 4 && Date.now() < deadline && current(); attempt++) {
        const value: unknown = await view.webContents.executeJavaScriptInIsolatedWorld(CHAT_PRESENTATION_WORLD, [{ code }])
        if (value !== null) return value
        // Native resize lands asynchronously. Wait in main so a hidden Chromium timer cannot stall the retry.
        if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 16))
      }
    }
    try {
      const measured = parseChatLandingGeometry(await loadWithin(sample(), LANDING_GEOMETRY_TIMEOUT_MS), seatWidth, seatHeight)
      if (!measured || !current()) return
      const inHost = ({ x, y, width, height }: EnterpriseChatPresentation['bounds']) => ({
        x: (bounds.x + x * viewZoom) / hostZoom, y: (bounds.y + y * viewZoom) / hostZoom,
        width: width * viewZoom / hostZoom, height: height * viewZoom / hostZoom
      })
      return {
        title: inHost(measured.title), composer: inHost(measured.composer),
        seat: inHost({ x: 0, y: 0, width: seatWidth, height: seatHeight }),
        ...(measured.model ? { model: { label: measured.model.label, width: measured.model.width * viewZoom / hostZoom } } : {}),
        ...(measured.sendOpacity !== undefined ? { sendOpacity: measured.sendOpacity } : {})
      }
    } catch {
      // Geometry is optional for the visual transition; the normal mode switch remains available.
      this.note('[enterprise-chat] landing_geometry_unavailable')
      return undefined
    }
  }

  /** Fade the real writing region around a mode handoff, without changing view visibility. */
  async landingTextMotion(window: BrowserWindow, phase: unknown): Promise<void> {
    if (phase !== 'out' && phase !== 'in') throw new Error('Invalid Chat landing text motion.')
    const view = this.view, epoch = this.generation, visible = phase === 'out'
    if (!view || this.owner !== window || window.isDestroyed() || window.webContents.isDestroyed() || view.webContents.isDestroyed() ||
        view.getVisible() !== visible || this.presentation?.visible !== visible || this.state.phase !== 'ready' ||
        this.landing !== true || this.landingPath !== '/workspace/c/new' || this.modalOpen || this.settingsSection || this.presentation.settings) return
    const frame = view.webContents.mainFrame
    const url = view.webContents.getURL(), page = this.pageURL(url || 'about:blank')
    if (page.origin !== this.origin || page.pathname !== '/workspace/c/new') return
    const revision = ++this.landingTextMotionRevision
    const code = chatLandingTextMotionScript(url, phase, revision, Date.now() + LANDING_TEXT_MOTION_TIMEOUT_MS)
    try {
      await loadWithin(view.webContents.executeJavaScriptInIsolatedWorld(CHAT_PRESENTATION_WORLD, [{ code }]), LANDING_TEXT_MOTION_TIMEOUT_MS)
    } catch {
      // The animation is optional. Navigation and late renderer responses must not block the switch.
      if (epoch === this.generation && view === this.view && !view.webContents.isDestroyed() &&
          frame === view.webContents.mainFrame && url === view.webContents.getURL() && revision === this.landingTextMotionRevision) {
        this.note('[enterprise-chat] landing_text_motion_unavailable')
      }
    }
  }

  retry(): void {
    if (this.settingsView && this.presentation?.settings) {
      this.syncSettings(true)
      return
    }
    this.clear()
    void this.connect()
  }

  closeHostedApp(restoreFocus = true): void {
    if (!this.hostedApp.snapshot()) return
    this.dismissRailHint()
    if (!this.hostedApp.close()) return
    this.layout()
    this.notify()
    if (restoreFocus && this.presentation?.visible && !this.presentation.settings && this.state.phase === 'ready') this.view?.webContents.focus()
  }

  retryHostedApp(): Promise<void> {
    return this.hostedApp.retry(async () => {
      if (!this.webCredential || this.webCredential.expiresAt <= Date.now()) {
        this.cancelTimer()
        await this.connect(true)
      }
      return !!this.webCredential && this.webCredential.expiresAt > Date.now()
    })
  }

  focusSettings(): void {
    if (this.presentation?.visible && this.presentation.settings === this.settingsSection) this.settingsView?.focus()
  }

  /** Fixed self-service reads reuse the identity-owned cookie session, never renderer URLs. */
  private selfServiceReader(epoch: number): { assertCurrent: () => void; read: (path: string) => Promise<unknown>; request: (path: string, init?: { method?: string; body?: unknown }) => Promise<unknown> } {
    if (epoch !== this.generation || !this.isolated || !this.origin || !this.enterprise.snapshot().connected) throw new Error('Enterprise identity changed.')
    const isolated = this.isolated, origin = this.origin
    const assertCurrent = () => {
      if (epoch !== this.generation || isolated !== this.isolated || !this.enterprise.snapshot().connected) throw new Error('Enterprise identity changed.')
    }
    let renewal: Promise<void> | undefined
    const request = async (path: string, init: { method?: string; body?: unknown } = {}): Promise<unknown> => {
      const send = () => {
        assertCurrent()
        const method = init.method ?? 'GET'
        return isolated.fetch(resolveEnterpriseUrl(path, this.apiBase ?? this.base ?? origin).href, {
          method, redirect: 'error', signal: AbortSignal.timeout(15_000),
          ...(init.body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(init.body) })
        })
      }
      let response = await send()
      if (response.status === 401) {
        await response.body?.cancel()
        assertCurrent()
        renewal ??= this.connect()
        await renewal
        assertCurrent()
        response = await send()
      }
      if (!response.ok) {
        await response.body?.cancel()
        throw new Error(`Usage request failed (${response.status}).`)
      }
      const reader = response.body?.getReader()
      if (!reader) throw new Error('Usage response is empty.')
      const chunks: Uint8Array[] = []
      let length = 0
      try {
        while (true) {
          const next = await reader.read()
          if (next.done) break
          length += next.value.byteLength
          if (length > 512 * 1024) throw new Error('Usage response is too large.')
          chunks.push(next.value)
        }
      } finally { await reader.cancel(); reader.releaseLock() }
      const result: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (!result || typeof result !== 'object' || !('status_code' in result) || result.status_code !== 200 || !('data' in result)) throw new Error('Usage unavailable.')
      return result.data
    }
    return { assertCurrent, read: path => request(path), request }
  }

  /** Inbox notifications and pending approvals reuse the active enterprise browser session. */
  async notifications(): Promise<Record<string, unknown>> {
    const epoch = this.generation
    if (!this.enterprise.snapshot().connected) throw new Error('Enterprise identity changed.')
    if (this.state.phase !== 'ready') await this.connect(true)
    const { assertCurrent, request } = this.selfServiceReader(epoch)
    const read = async (path: string) => {
      try { return await request(path) } catch { return undefined }
    }
    const [messages, tasks, requests, counts] = await Promise.all([
      read('/api/v1/message/list?tab=notify&read_state=all&page=1&page_size=50'),
      read('/api/v1/approval/my-tasks'),
      read('/api/v1/approval/my-requests'),
      read('/api/v1/message/unread_count')
    ])
    assertCurrent()
    return { epoch, messages, tasks, requests, counts }
  }

  async notificationAction(input: unknown): Promise<{ ok: true }> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid notification action.')
    const value = input as Record<string, unknown>
    const action = typeof value.action === 'string' ? value.action : ''
    const messageId = Number(value.messageId)
    const taskId = Number(value.taskId)
    const decision = value.decision === 'reject' ? 'reject' : value.decision === 'approve' ? 'approve' : undefined
    const epoch = this.generation
    if (!this.enterprise.snapshot().connected) throw new Error('Enterprise identity changed.')
    if (this.state.phase !== 'ready') await this.connect(true)
    const { assertCurrent, request } = this.selfServiceReader(epoch)
    if (action === 'mark_read') {
      if (!Number.isSafeInteger(messageId) || messageId <= 0) throw new Error('Invalid message.')
      await request('/api/v1/message/mark_read', { method: 'POST', body: { message_ids: [messageId] } })
    } else if (action === 'mark_all_read') {
      await request('/api/v1/message/mark_all_read', { method: 'POST', body: {} })
    } else if (action === 'delete') {
      if (!Number.isSafeInteger(messageId) || messageId <= 0) throw new Error('Invalid message.')
      await request(`/api/v1/message/${messageId}`, { method: 'DELETE' })
    } else if (action === 'cleanup_read') {
      const list = await request('/api/v1/message/list?tab=notify&read_state=read&page=1&page_size=50') as { data?: Array<{ id?: unknown }> }
      for (const row of Array.isArray(list?.data) ? list.data : []) {
        const id = Number(row?.id)
        if (Number.isSafeInteger(id) && id > 0) await request(`/api/v1/message/${id}`, { method: 'DELETE' })
      }
    } else if (action === 'decision') {
      if (!Number.isSafeInteger(taskId) || taskId <= 0 || !decision) throw new Error('Invalid approval decision.')
      await request(`/api/v1/approval/tasks/${taskId}/decision`, { method: 'POST', body: { action: decision } })
    } else {
      throw new Error('Unsupported notification action.')
    }
    assertCurrent()
    return { ok: true }
  }

  async usage(): Promise<EnterpriseUsage> {
    const epoch = this.generation
    if (this.state.phase !== 'ready') await this.connect(true)
    const { assertCurrent, read } = this.selfServiceReader(epoch)
    const section = async <T>(name: 'summary' | 'storage', path: string, parse: (value: unknown) => T): Promise<UsageSection<T>> => {
      try {
        return { status: 'ready', data: parse(await read(path)) }
      } catch (error) {
        // Fixed host stages retain diagnostics while response bodies stay in the host.
        const status = error instanceof Error ? error.message.match(/^Usage request failed \((\d{3})\)\.$/u)?.[1] : undefined
        this.note(`[enterprise-chat] usage_failed section=${name} status=${status ?? 'transport-or-response'}`)
        return { status: 'error' }
      }
    }
    const [summary, storage] = await Promise.all([
      section('summary', '/api/v1/dsh/me/usage-summary', parseUsageSummary),
      section('storage', '/api/v1/quota/effective', parseUsageStorage)
    ])
    assertCurrent()
    return { summary, storage }
  }

  /** Project only display fields from the active enterprise session. */
  async profile(): Promise<EnterpriseProfile | null> {
    const epoch = this.generation
    if (this.state.phase !== 'ready') await this.connect()
    if (epoch !== this.generation || !this.isolated || !this.origin || !this.enterprise.snapshot().connected) return null
    const { read } = this.selfServiceReader(epoch)
    const [user, profile] = await Promise.allSettled([
      read('/api/v1/user/info'), read('/api/v1/dsh/me/profile')
    ])
    if (epoch !== this.generation || !this.enterprise.snapshot().connected) return null
    return parseEnterpriseProfile(
      user.status === 'fulfilled' ? user.value : undefined,
      profile.status === 'fulfilled' ? profile.value : undefined,
      this.apiBase ?? this.base ?? this.origin
    )
  }

  /** Fixed read-only endpoint. The isolated cookie stays in the host session. */
  async projectsState(): Promise<ChatProjectsState> {
    this.projectsRequested = true
    if (!this.projects) await this.connect()
    this.projects?.start()
    // A sidebar read (including its retry button) also re-reads a failed or stale projection.
    this.projects?.refreshIfStale()
    const user = this.enterprise.snapshot().user
    return this.projects ? { ...this.projects.state(), identityLabel: user?.display_name || user?.username || user?.name || user?.id } : { epoch: this.generation, phase: 'idle', connection: 'live', revision: '0', projects: [], assignments: {} }
  }

  async projectAction(input: unknown, epoch: unknown) {
    if (epoch !== this.generation) throw new Error('Project identity changed.')
    await this.projectsState()
    if (!this.projects) throw new Error('Project sync unavailable.')
    return this.projects.action(input, epoch)
  }

  async projectConversations(input: unknown, epoch: unknown): Promise<ProjectConversationPage> {
    if (epoch !== this.generation) throw new Error('Project identity changed.')
    await this.projectsState()
    if (!this.projects) throw new Error('Project sync unavailable.')
    const page = await this.projects.conversations(input, epoch)
    if (epoch !== this.generation) throw new Error('Project identity changed.')
    for (const row of page.items) {
      const route = row.flowType === 20 ? `/workspace/linsight/${row.id}` : [1, 5, 10].includes(row.flowType) ? `/workspace/chat/${row.id}/${parseChatId(row.flowId)}/${row.flowType}` : `/workspace/c/${row.id}`
      if (!this.deletedConversations.has(row.id)) this.routes.set(row.id, route)
    }
    return { ...page, items: page.items.filter(row => !this.deletedConversations.has(row.id)) }
  }

  async history(input: unknown): Promise<EnterpriseChatHistory> {
    const page = parseChatPage(input)
    const epoch = this.generation
    if (this.state.phase !== 'ready') await this.connect()
    const isolated = this.isolated, key = this.key
    if (!isolated || !key || !this.origin) throw new Error('Chat identity changed.')
    return this.historyReads.read(page, epoch, isolated, this.apiBase ?? this.base ?? this.origin, () => {
      const account = this.enterprise.snapshot()
      return epoch === this.generation && isolated === this.isolated && account.connected && account.connectionKey === key
    }, this.routes, this.deletedConversations)
  }

  /** The history grant and confirmation belong to one authenticated identity. */
  async remove(input: unknown, expectedEpoch: unknown): Promise<{ epoch: number }> {
    const id = parseChatId(input)
    const epoch = this.generation
    if (expectedEpoch !== epoch || !this.enterprise.snapshot().connected || !this.routes.has(id)) {
      throw new Error('Select a conversation from current Chat history.')
    }
    if (this.state.phase !== 'ready') await this.connect()
    if (epoch !== this.generation || !this.isolated || !this.origin) throw new Error('Chat identity changed.')
    const response = await this.isolated.fetch(resolveEnterpriseUrl(`/api/v1/chat/${id}`, this.apiBase ?? this.base ?? this.origin).href, {
      method: 'DELETE', redirect: 'error', signal: AbortSignal.timeout(15_000)
    })
    if (!response.ok) throw new Error(`Chat deletion failed (${response.status}).`)
    const result: unknown = await response.json()
    if (epoch !== this.generation) throw new Error('Chat identity changed.')
    if (!result || typeof result !== 'object' || !('status_code' in result) || result.status_code !== 200) {
      throw new Error('Chat deletion failed.')
    }
    this.deletedConversations.add(id)
    this.routes.delete(id)
    this.note('[enterprise-chat] conversation deleted')
    // The server unbinds the project membership in the delete commit; with no push
    // channel, re-read so the sidebar drops the stale assignment.
    void this.projects?.refresh().catch(() => this.note('[project-sync] post_delete_refresh_failed'))
    if (this.snapshot().conversationId === id) {
      try { await this.navigate('/workspace/c/new') }
      catch {
        // Deletion is already committed. navigate restores a document that stayed
        // in the workspace, or starts the same limited recovery as a login redirect.
        // Only an unsettled loading phase still needs the error page.
        if (epoch === this.generation && !this.backoffScheduled && this.state.phase === 'loading') {
          this.state = { phase: 'error', error: 'Chat navigation failed.' }
          this.layout()
          this.notify()
        }
      }
    }
    return { epoch }
  }

  /** Same history grant as deletion. The server also stamps the conversation's update time. */
  async rename(input: unknown, nameInput: unknown, expectedEpoch: unknown): Promise<{ epoch: number }> {
    const id = parseChatId(input)
    const name = parseChatName(nameInput)
    const epoch = this.generation
    if (expectedEpoch !== epoch || !this.enterprise.snapshot().connected || !this.routes.has(id)) {
      throw new Error('Select a conversation from current Chat history.')
    }
    if (this.state.phase !== 'ready') await this.connect()
    if (epoch !== this.generation || !this.isolated || !this.origin) throw new Error('Chat identity changed.')
    const response = await this.isolated.fetch(resolveEnterpriseUrl('/api/v1/chat/conversation/rename', this.apiBase ?? this.base ?? this.origin).href, {
      method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ conversationId: id, name }), signal: AbortSignal.timeout(15_000)
    })
    if (!response.ok) throw new Error(`Chat rename failed (${response.status}).`)
    const result: unknown = await response.json()
    if (epoch !== this.generation) throw new Error('Chat identity changed.')
    if (!result || typeof result !== 'object' || !('status_code' in result) || result.status_code !== 200) {
      throw new Error('Chat rename failed.')
    }
    this.note('[enterprise-chat] conversation renamed')
    // The open document loads a conversation's name once; tell it to read the new one.
    if (this.view && !this.view.webContents.isDestroyed()) this.view.webContents.send('enterprise-chat:conversation-renamed', { conversationId: id })
    return { epoch }
  }

  async open(input: unknown, projectInput?: unknown): Promise<void> {
    const id = parseChatId(input)
    const projectId = projectInput === undefined ? undefined : projectUuid(projectInput)
    if (projectId && id !== 'new') throw new Error('A project can only be selected for a new Chat draft.')
    const epoch = this.generation
    if (this.state.phase !== 'ready') await this.connect()
    if (epoch !== this.generation || !this.view || !this.origin) throw new Error('Chat unavailable.')
    const route = id === 'new' ? `/workspace/c/new${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''}` : this.routes.get(id)
    if (!route) throw new Error('Select a conversation from current Chat history.')
    this.closeHostedApp(false)
    await this.navigate(route, id === 'new')
  }

  /** Known web module pages open even before the navigation report names them. */
  async openPage(input: unknown): Promise<void> {
    const id = parseChatId(input)
    const path = enterpriseModulePath(id, this.navigation)
    if (path === undefined || !this.enterprise.snapshot().connected) throw new Error('Enterprise page unavailable.')
    const epoch = this.generation
    if (this.state.phase !== 'ready' || !this.view || !this.origin) await this.connect()
    if (epoch !== this.generation || !this.view || !this.origin) throw new Error('Enterprise page unavailable.')
    this.closeHostedApp(false)
    // A module change requires a committed screen or a full document load.
    await this.navigate(`/workspace${path}`, false, false)
  }

  /** Open a fresh Chat draft and place a prompt in its composer. */
  async openChatDraft(input: unknown): Promise<void> {
    const prompt = typeof input === 'string' ? input.trim() : ''
    if (!prompt || prompt.length > 20000) throw new Error('Invalid chat draft prompt.')
    const epoch = this.generation
    if (this.state.phase !== 'ready' || !this.view || !this.origin) await this.connect()
    if (epoch !== this.generation || !this.view || !this.origin) throw new Error('Chat unavailable.')
    if ('closeHostedApp' in this && typeof (this as { closeHostedApp?: (restoreFocus?: boolean) => void }).closeHostedApp === 'function') {
      (this as { closeHostedApp: (restoreFocus?: boolean) => void }).closeHostedApp(false)
    }
    await this.open('new')
    if (epoch !== this.generation || !this.view || !this.origin || this.view.webContents.isDestroyed()) throw new Error('Chat unavailable.')
    // Let the web router commit the fresh draft and run its input reset effect.
    await new Promise(resolve => setTimeout(resolve, 120))
    if (epoch !== this.generation || !this.view || !this.origin || this.view.webContents.isDestroyed()) throw new Error('Chat unavailable.')
    this.view.webContents.send('enterprise-chat:chat-draft', prompt)
  }

  /** Keep the identity-owned Chat document and its draft mounted while Settings is open. */
  private syncSettings(reload = false): void {
    const section = this.presentation?.settings
    if (!section) {
      if (this.settingsView) {
        this.settingsView.dispose()
        this.settingsView = undefined
        this.notify()
      }
      return
    }
    const { base, origin, owner, isolated } = this
    if (!base || !origin || !owner || owner.isDestroyed() || !isolated || !this.webCredential || !this.enterprise.snapshot().connected) return
    const settings = this.settingsView ??= new EnterpriseSettingsView(
      owner, isolated, origin, new URL(base).pathname, resolvePreloadPath(),
      () => { this.layout(); this.notify() }, this.note
    )
    if (settings.section === section && !reload) return
    this.note(`[enterprise-settings] navigate section=${section}`)
    settings.load(section, this.entryURL(`/workspace/settings/${section}?dshSettings=1`, base))
  }

  private async navigate(route: string, resetDraft = false, allowInPage = true): Promise<void> {
    const view = this.view, origin = this.origin, epoch = this.generation
    if (!view || !origin) throw new Error('Enterprise page unavailable.')
    const current = this.pageURL(view.webContents.getURL())
    current.searchParams.delete('embed')
    current.searchParams.delete('dshTheme')
    current.searchParams.delete('dshLocale')
    // A new-conversation action must reset the web draft even at the same URL.
    // Existing conversations and module pages retain their idempotent navigation.
    const request = ++this.navigationRequest
    if (!resetDraft && !switchingModule(view.webContents) && current.pathname + current.search === route) return
    const currentPath = () => request === this.navigationRequest && epoch === this.generation && this.view === view && !view.webContents.isDestroyed()
      ? this.pageURL(view.webContents.getURL()).pathname : undefined
    this.dismissRailHint()
    await this.closeTransientOverlays(view)
    if (request !== this.navigationRequest || epoch !== this.generation || this.view !== view) return
    const committed = !allowInPage && await tryModuleNavigation(view.webContents, route, currentPath)
    if (request !== this.navigationRequest || epoch !== this.generation || this.view !== view) return
    if (committed && moduleRoot(this.pageURL(view.webContents.getURL()).pathname) === route) return
    if (allowInPage && !switchingModule(view.webContents)) {
      const accepted = await view.webContents.executeJavaScript(`(() => {
        const event = new CustomEvent('dsh:navigate', { detail: { path: ${JSON.stringify(route.slice('/workspace'.length))}, resetDraft: ${resetDraft} }, cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      })()`)
      if (request !== this.navigationRequest || epoch !== this.generation || this.view !== view) return
      // Navigation may unmount the old composer after the first dismissal.
      void this.closeTransientOverlays(view)
      if (accepted === true) return
    }
    this.state = { phase: 'loading' }
    this.layout()
    try {
      await loadWithin(view.webContents.loadURL(this.entryURL(route, this.base ?? origin)), DOCUMENT_LOAD_TIMEOUT_MS)
    } catch (error) {
      if (request === this.navigationRequest && epoch === this.generation && this.view === view) {
        this.navigatingMainFrame = false
        if (this.onWorkspace()) {
          this.state = { phase: 'ready' }
          this.layout()
          this.notify()
        } else {
          this.noteDocumentLeftWorkspace()
        }
      }
      throw error
    }
  }

  private dismissRailHint(): void {
    if (this.presentation?.railHint) {
      const { railHint: _railHint, ...presentation } = this.presentation
      this.presentation = presentation
    }
    this.railTooltip.hide()
  }

  private async closeTransientOverlays(view: WebContentsView): Promise<void> {
    if (this.view !== view || view.webContents.isDestroyed()) return
    const page = this.pageURL(view.webContents.getURL() || 'about:blank')
    if (page.origin !== this.origin || !/^\/workspace(?:\/|$)/u.test(page.pathname)) return
    try {
      await loadWithin(view.webContents.executeJavaScript(closeTransientOverlaysScript()), OVERLAY_EXIT_TIMEOUT_MS)
    } catch {
      // A closing or unresponsive renderer must not block UI navigation.
      this.note('[enterprise-chat] dismiss_overlays_failed')
    }
  }

  /** Native menu zoom changes do not necessarily trigger a renderer presentation. */
  syncZoom(window: BrowserWindow): void {
    if (window === this.owner) this.layout()
  }

  private readonly fitVisibleViewToWindow = (): void => {
    const owner = this.owner
    const view = this.view
    if (!owner || owner.isDestroyed() || !view?.getVisible()) return
    if (this.modalOpen) { this.layout(); return }
    const [width = 0, height = 0] = owner.getContentSize()
    const bounds = view.getBounds()
    // Resize the surface in place. The window can shrink before the host
    // commits its responsive sidebar, so only the host may move the top/left edges.
    const nextWidth = Math.max(0, Math.min(width - bounds.x, bounds.width))
    const nextHeight = Math.max(0, Math.min(height - bounds.y, bounds.height))
    if (nextWidth !== bounds.width || nextHeight !== bounds.height) view.setBounds({ ...bounds, width: nextWidth, height: nextHeight })
  }

  /** macOS fullscreen removes the traffic-light row, so module titles use the 32px shell bar. */
  private syncFullscreen(): void {
    if (process.platform !== 'darwin' || !this.view || !this.owner || this.owner.isDestroyed() || this.state.phase !== 'ready') return
    const fullscreen = this.owner.isFullScreen?.() === true
    if (this.deliveredFullscreen === fullscreen) return
    this.deliveredFullscreen = fullscreen
    const view = this.view
    const contents = view.webContents
    const revision = ++this.fullscreenRevision
    if (contents.isDestroyed()) { this.deliveredFullscreen = false; return }
    if (fullscreen) {
      const generation = this.generation
      void contents.insertCSS(FULLSCREEN_MODULE_CAPTION_CSS).then(key => {
        if (generation === this.generation && this.view === view && this.deliveredFullscreen && revision === this.fullscreenRevision) {
          this.fullscreenCssKey = key
          return
        }
        if (!contents.isDestroyed()) void contents.removeInsertedCSS(key).catch(() => {})
      }).catch(() => {
        if (generation === this.generation && this.view === view && revision === this.fullscreenRevision) this.deliveredFullscreen = false
        this.note('[enterprise-chat] fullscreen_style_failed')
      })
      return
    }
    if (this.fullscreenCssKey) {
      const key = this.fullscreenCssKey
      this.fullscreenCssKey = undefined
      void contents.removeInsertedCSS(key).catch(() => {})
    }
  }

  private layoutRailHint(): void {
    const owner = this.owner
    const presentation = this.presentation
    if (!owner || owner.isDestroyed() || !presentation) { this.railTooltip.hide(); return }
    const { railHint, backdrop, settings } = presentation
    if (!railHint || backdrop || settings || this.modalOpen) { this.railTooltip.hide(); return }
    const zoom = owner.webContents.getZoomFactor()
    const [width = 0, height = 0] = owner.getContentSize()
    const x = Math.min(width, Math.max(0, Math.round(railHint.bounds.x * zoom)))
    const y = Math.min(height, Math.max(0, Math.round(railHint.bounds.y * zoom)))
    const bounds = {
      x, y,
      width: Math.max(0, Math.min(width - x, Math.ceil(railHint.bounds.width * zoom))),
      height: Math.max(0, Math.min(height - y, Math.ceil(railHint.bounds.height * zoom)))
    }
    if (bounds.width <= 0 || bounds.height <= 0) { this.railTooltip.hide(); return }
    this.railTooltip.present(owner, railHint, bounds, presentation, zoom)
  }

  private layout(measureHiddenLanding = false): void {
    if (!this.owner || this.owner.isDestroyed() || !this.presentation) return
    // Rail hints render as a native child window for every workspace surface,
    // including host-owned pages without an active WebContentsView.
    this.layoutRailHint()
    if (!this.view) return
    // A WebContentsView has independent Chromium zoom. Resize alone only changes
    // its native bounds, leaving remote text and controls at their original size.
    const zoom = this.owner.webContents.getZoomFactor()
    if (this.view.webContents.getZoomFactor() !== zoom) this.view.webContents.setZoomFactor(zoom)
    this.syncFullscreen()
    const { bounds, visible, theme } = this.presentation
    const { hostedAppBounds, backdrop, settings } = this.presentation
    const pathname = this.pageURL(this.view.webContents.getURL() || 'about:blank').pathname
    const navigationToggle = this.canExpandWorkspaceNavigation(pathname) ? this.presentation.locale ?? 'en' : null
    if (process.platform === 'darwin' && !this.navigatingMainFrame && navigationToggle !== this.deliveredNavigationToggle) {
      this.deliveredNavigationToggle = navigationToggle
      this.view.webContents.send('enterprise-chat:navigation-toggle', navigationToggle)
    }
    if (this.overlayExitView === this.view && (!visible || settings)) return
    const hosted = !!this.hostedApp.snapshot()
    const [width = 0, height = 0] = this.owner.getContentSize()
    const fit = (rect: Electron.Rectangle): Electron.Rectangle => {
      const x = Math.min(width, Math.max(0, Math.round(rect.x * zoom)))
      const y = Math.min(height, Math.max(0, Math.round(rect.y * zoom)))
      return { x, y, width: Math.max(0, Math.min(width - x, Math.ceil(rect.width * zoom))), height: Math.max(0, Math.min(height - y, Math.ceil(rect.height * zoom))) }
    }
    if (backdrop && this.enterprise.snapshot().connected) {
      const front = this.hostedApp.visibleView() ?? this.view
      this.settingsBackdrop.ensure(this.owner, front, this.presentation.radius ?? 0, () => this.layout())
      if (this.settingsBackdrop.pending) return
    } else this.settingsBackdrop.clear()
    if (this.settingsView) {
      this.settingsView.present(this.presentation, fit(bounds), visible && settings === this.settingsView.section)
    }
    if (hosted && visible && hostedAppBounds && !this.presentation.settings && !backdrop) {
      const x = Math.min(width, Math.round(hostedAppBounds.x * zoom))
      const y = Math.min(height, Math.round(hostedAppBounds.y * zoom))
      this.hostedApp.present({ x, y, width: Math.min(width - x, Math.round(hostedAppBounds.width * zoom)), height: Math.min(height - y, Math.round(hostedAppBounds.height * zoom)) })
    } else this.hostedApp.present(undefined)
    const shown = visible && this.state.phase === 'ready' && !settings && !hosted && !backdrop
    if (!shown || this.presentation.settings) this.discardDialogBacking()
    if (!shown && this.view.getVisible()) this.view.setVisible(false)
    // Settings hides the view while changing locale; its navigation labels still need updates.
    if (this.state.phase === 'ready') this.applyLocale()
    const landingComposerWidth = pathname === '/workspace/c/new' ? this.presentation.landingComposerWidth : undefined
    if (!visible && !measureHiddenLanding && landingComposerWidth === undefined) return
    const x = Math.max(0, Math.round(bounds.x * zoom))
    const y = Math.max(0, Math.round(bounds.y * zoom))
    const contentBounds = { x, y, width: Math.max(0, Math.min(width - x, Math.round(bounds.width * zoom))), height: Math.max(0, Math.min(height - y, Math.round(bounds.height * zoom))) }
    const catalogDetails = CATALOG_DETAIL_ROUTE.test(pathname)
    const windowDialog = this.modalOpen && !this.modalOpening && !settings && !catalogDetails
    const coveredLeft = this.presentation.coveredLeft ?? 0
    const crop = Math.min(contentBounds.width, Math.max(0, Math.round((bounds.x + coveredLeft) * zoom) - x))
    const dialogMask = windowDialog && shown && this.owner && !this.owner.isDestroyed()
      ? `${Math.max(0, (x + crop) / zoom)}:${Math.max(0, y / zoom)}`
      : undefined
    const modulePage = new RegExp(MODULE_ROUTE_PATTERN, 'u').test(pathname)
    const surface = modulePage ? this.presentation.palette?.surface : this.workspaceChatSurface(pathname)
    const background = surface ? `#${surface.map((channel) => channel.toString(16).padStart(2, '0')).join('')}` : theme === 'dark' ? '#141416' : '#ffffff'
    const viewZoom = this.view.webContents.getZoomFactor()
    const hostCenter = this.presentation.landingComposerCenter
    // Native bounds are clipped for the resize handle and rounded in DIPs.
    const center = hostCenter === undefined ? undefined : (hostCenter * zoom - x) / viewZoom
    const landingComposerCenter = landingComposerWidth !== undefined && center !== undefined &&
      center - landingComposerWidth / 2 >= 0 && center + landingComposerWidth / 2 <= contentBounds.width / viewZoom
      ? center : undefined
    // Install the seat before any modal appears. CSS follows native resizing in the same paint;
    // opening/closing a dialog must not asynchronously replace root positioning or transparency.
    const viewportScript = chatDialogViewportScript(!this.presentation.settings ? {
      x: x / viewZoom, y: y / viewZoom, width: contentBounds.width / viewZoom, height: contentBounds.height / viewZoom,
      windowWidth: width / viewZoom, windowHeight: height / viewZoom, background,
      crop: crop / viewZoom, radius: (this.presentation.radius ?? 0) / viewZoom, keepDialogsInSeat: catalogDetails,
      anchorOrigin: true, landingComposerWidth, landingComposerCenter
    } : undefined)
    if (this.state.phase === 'ready' &&
        (this.dialogViewport?.pathname !== pathname || this.dialogViewport.script !== viewportScript)) {
      const script = guardChatDialogViewportScript(viewportScript, new URL(this.view.webContents.getURL()).pathname, ++this.dialogViewportRevision)
      const ready = this.view.webContents.executeJavaScript(script).then(() => {}, () => {
        if (this.dialogViewport?.ready === ready) this.dialogViewport = undefined
        this.note('[enterprise-chat] dialog_viewport_failed')
      })
      this.dialogViewport = { pathname, script: viewportScript, ready }
    }
    if (dialogMask && dialogMask !== this.dialogMaskGeometry && this.owner && !this.owner.isDestroyed()) {
      this.dialogMaskGeometry = dialogMask
      const [left, top] = dialogMask.split(':').map(Number) as [number, number]
      void this.owner.webContents.executeJavaScript(hostDialogMaskScript(left, top, 'show')).catch(() => {
        if (this.dialogMaskGeometry === dialogMask) this.dialogMaskGeometry = undefined
      })
    } else if (!dialogMask && this.dialogMaskGeometry && this.owner && !this.owner.isDestroyed()) {
      this.dialogMaskGeometry = undefined
      void this.owner.webContents.executeJavaScript(hideHostDialogMaskScript()).catch(() => {})
    }
    if (!visible && !measureHiddenLanding) return
    const nextBounds = windowDialog ? { x: x + crop, y, width, height } : {
      ...contentBounds, x: x + crop, width: contentBounds.width - crop
    }
    const currentBounds = this.view.getBounds()
    if (!currentBounds || currentBounds.x !== nextBounds.x || currentBounds.y !== nextBounds.y ||
      currentBounds.width !== nextBounds.width || currentBounds.height !== nextBounds.height) this.view.setBounds(nextBounds)
    // Let the desktop own the exposed window pixels and the cropped card edge.
    const radius = windowDialog || crop ? 0 : this.presentation.radius ?? 0
    if (this.viewRadius !== radius) { this.view.setBorderRadius(radius); this.viewRadius = radius }
    const backing = windowDialog || crop ? '#00000000' : background
    if (this.viewBackground !== backing) { this.view.setBackgroundColor(backing); this.viewBackground = backing }
    if (this.state.phase === 'ready') this.applyTheme()
    // A newly visible native view can otherwise composite with its previous bounds or backing.
    const preparing = this.preparingLanding?.view === this.view && this.preparingLanding.url === this.view.webContents.getURL()
    if (shown && !preparing && !this.view.getVisible()) this.view.setVisible(true)
    if (shown && !preparing && !this.modalOpen) this.playWorkspaceArrival(pathname)
  }

  private playWorkspaceArrival(pathname: string): void {
    const view = this.view
    const module = this.presentation?.workspaceModule
    const modulePath = module === undefined ? undefined : enterpriseModulePath(module, this.navigation)
    const contents = view && liveWebContents(view)
    if (!view || !contents || !modulePath || this.workspaceArrival) return
    const current = new URL(contents.getURL())
    if (current.origin !== this.origin) return
    const destination = `/workspace${modulePath}`.replace(/\/$/u, '')
    if (pathname !== destination && !pathname.startsWith(`${destination}/`)) return
    const arrival = Symbol()
    this.workspaceArrival = arrival
    void animateEnterpriseContent(contents, workspaceContentMotion, current.pathname, () =>
      liveWebContents(view) === contents && this.view === view && this.workspaceArrival === arrival &&
      this.presentation?.visible === true && !this.presentation.backdrop && !this.presentation.settings &&
      !this.modalOpen && !this.hostedApp.snapshot()
    ).catch(() => this.note('[enterprise-chat] workspace_arrival_failed'))
  }

  private canExpandWorkspaceNavigation(pathname: string): boolean {
    const presentation = this.presentation
    return process.platform === 'darwin' && this.state.phase === 'ready' && !!presentation?.workspaceModule &&
      presentation.visible && presentation.showNavigationToggle === true && !presentation.backdrop &&
      !presentation.settings && !this.modalOpen && !this.hostedApp.snapshot() &&
      new RegExp(MODULE_ROUTE_PATTERN, 'u').test(pathname) && !pathname.startsWith('/workspace/settings')
  }

  private workspaceChatSurface(pathname: string) {
    if (this.presentation?.workspaceCard && /^\/workspace(?:\/(?:c|chat|linsight)(?:\/|$)|\/?$)/u.test(pathname)) {
      return this.presentation.palette?.surface
    }
  }

  /** Theme reaches the document on every presentation, load and in-page route change. */
  private applyTheme(): void {
    const theme = this.presentation?.theme
    if (!this.view || !theme || this.navigatingMainFrame) return
    const palette = this.presentation?.palette
    const pathname = this.pageURL(this.view.webContents.getURL() || 'about:blank').pathname
    const surface = this.workspaceChatSurface(pathname)
    const script = moduleThemeScript(theme, palette, surface, process.platform, this.base ? new URL(this.base).pathname : '/', this.presentation?.accent)
    if (script === this.deliveredThemeScript) return
    this.deliveredThemeScript = script
    const epoch = this.generation
    void this.view.webContents.executeJavaScript(script).then((result: unknown) => {
      if (this.generation !== epoch || this.deliveredThemeScript !== script) return
      const summary = `theme=${theme} palette=${palette ? palette.surface.join(' ') : 'absent'} ${typeof result === 'string' ? result : 'unreported'}`
      if (summary === this.appearance) return
      this.appearance = summary
      this.note(`[enterprise-chat] appearance ${summary}`)
    }).catch(() => {
      if (this.generation === epoch && this.deliveredThemeScript === script) this.deliveredThemeScript = undefined
      this.note('[enterprise-chat] appearance_delivery_failed')
    })
  }

  /** Business routing uses a base-relative pathname; physical URLs stay at the browser boundary. */
  private pageURL(value: string): URL {
    const url = new URL(value)
    const pathname = this.base && url.origin === this.origin ? enterpriseChatPathname(url.pathname, new URL(this.base).pathname) : ''
    url.pathname = pathname || '/'
    return url
  }

  private entryURL(path: string, base: string): string {
    const url = resolveEnterpriseUrl(path, base)
    url.searchParams.set('embed', 'dsh')
    url.searchParams.set('dshTheme', this.presentation?.theme ?? 'light')
    if (this.presentation?.locale) url.searchParams.set('dshLocale', this.presentation.locale)
    return url.href
  }

  private applyLocale(): void {
    const locale = this.presentation?.locale
    if (!this.view || !locale || this.navigatingMainFrame || this.deliveredLocale === locale) return
    this.deliveredLocale = locale
    const epoch = this.generation
    void this.view.webContents.executeJavaScript(chatLocaleScript(locale)).catch(() => {
      if (this.generation === epoch && this.deliveredLocale === locale) this.deliveredLocale = undefined
      this.note('[enterprise-chat] locale_delivery_failed')
    })
  }

  private connect(explicitRetry = false): Promise<void> {
    // Sidebar/history reads retain the failure. User and scheduled retries may
    // leave it; logout and account changes discard the old connection entirely.
    if (this.backoffScheduled) return this.pending ?? Promise.resolve()
    if (this.pending) return this.pending
    if (this.state.phase === 'error' && !explicitRetry) {
      return Promise.reject(this.connectionError ?? new Error('Enterprise Chat connection failed.'))
    }
    const state = this.enterprise.snapshot()
    if (!state.connected || !state.connectionKey || !this.owner || this.owner.isDestroyed()) return Promise.resolve()
    const generation = this.generation
    const key = state.connectionKey
    this.key = key
    this.connectionError = undefined
    if (!this.view || this.state.phase === 'error') this.state = { phase: 'loading' }
    this.layout()
    this.notify()
    const operation = this.exchange(key, generation)
    this.pending = operation
    void operation.finally(() => { if (this.pending === operation) this.pending = undefined })
    return operation
  }

  private async exchange(key: string, generation: number): Promise<void> {
    let stage: ExchangeStage = 'session'
    try {
      const issued = await this.enterprise.webSession(key)
      if (generation !== this.generation || this.key !== key || !this.owner || this.owner.isDestroyed()) return
      const devOrigin = enterpriseWebOriginOverride(process.env, app.isPackaged)
      const credential = devOrigin ? { ...issued, base: devOrigin + '/' } : issued
      this.webCredential = credential
      this.apiBase = issued.base
      if (!this.view) {
        const origin = new URL(credential.base).origin
        this.origin = origin
        this.base = credential.base
        const isolated = session.fromPartition(`enterprise-chat-${randomUUID()}`)
        isolated.setPermissionRequestHandler((_contents, permission, callback, details) => {
          callback(permission === 'clipboard-sanitized-write' && details.requestingUrl.startsWith(origin + '/'))
        })
        isolated.setPermissionCheckHandler((_contents, permission, requestingOrigin) => permission === 'clipboard-sanitized-write' && requestingOrigin === origin)
        const view = new WebContentsView({ webPreferences: { session: isolated, preload: resolvePreloadPath(), additionalArguments: ['--dsh-enterprise-base-path=' + encodeURIComponent(new URL(credential.base).pathname)], contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true } })
        // Observe successful saves on this identity-owned browser session. Use the
        // server's current profile and permissions rather than request data.
        isolated.webRequest.onCompleted({ urls: [
          resolveEnterpriseUrl('/api/v1/dsh/capabilities/*/availability', credential.base).href,
          resolveEnterpriseUrl('/workspace/api/v1/dsh/capabilities/*/availability', credential.base).href,
          ...[...PROFILE_WRITE_METHODS.keys()].flatMap(path => [resolveEnterpriseUrl(path, credential.base).href, resolveEnterpriseUrl('/workspace' + path, credential.base).href])
        ] }, details => {
          if (generation !== this.generation || this.view !== view || this.key !== key) return
          const sender = details.webContentsId
          if (sender === undefined || details.statusCode !== 200 || (sender !== view.webContents.id && sender !== this.settingsView?.view.webContents.id)) return
          const saved = this.pageURL(details.url)
          if (saved.origin !== origin) return
          const apiPath = saved.pathname.replace(/^\/workspace\//u, '/')
          if (PROFILE_WRITE_METHODS.get(apiPath) === details.method) {
            void this.enterprise.profileUpdated(key).catch(() => this.note('[enterprise-chat] saved_profile_refresh_failed'))
          } else if (details.method === 'PUT' && /^\/api\/v1\/dsh\/capabilities\/[1-9][0-9]*\/availability$/u.test(apiPath)) {
            if (this.owner && !this.owner.isDestroyed()) this.owner.webContents.send('enterprise-chat:tools-changed')
          }
        })
        view.setVisible(false)
        view.setBackgroundColor(this.presentation?.theme === 'dark' ? '#141416' : '#ffffff')
        view.webContents.setWindowOpenHandler(({ url, postBody }) => {
          if (this.view !== view || generation !== this.generation) return { action: 'deny' }
          const target = !postBody && hostedApplication(origin, view.webContents.getURL(), url, new URL(credential.base).pathname)
          if (target) {
            const account = this.enterprise.snapshot()
            if (this.owner && !this.owner.isDestroyed() && this.presentation?.visible && !this.presentation.settings && !this.presentation.backdrop &&
                this.state.phase === 'ready' && account.connected && account.connectionKey === key) {
              this.hostedApp.open(this.owner, target)
            }
            return { action: 'deny' }
          }
          if (/^https?:\/\//u.test(url)) void shell.openExternal(url).catch(() => this.note('[enterprise-chat] external_link_failed'))
          return { action: 'deny' }
        })
        const allowNavigation = (event: Electron.Event, url: string): void => {
          try { resolveEnterpriseUrl(url, credential.base) }
          catch { event.preventDefault() }
        }
        view.webContents.on('ipc-message', (event, channel, input: unknown) => {
          if (generation !== this.generation || this.view !== view || event.senderFrame !== view.webContents.mainFrame) return
          const url = this.pageURL(view.webContents.getURL())
          if (url.origin !== origin || !url.pathname.startsWith('/workspace/')) return
          if (!input || typeof input !== 'object') return
          const report = input as Record<string, unknown>
          // Creation can race the SPA promotion from /c/new to the persisted id.
          // Accept that one transition; all other stale-path reports stay rejected.
          const creation = report.creation && typeof report.creation === 'object' ? report.creation as Record<string, unknown> : undefined
          const promotedCreation = channel === 'enterprise-chat:project-conversation-created' &&
            report.path === '/workspace/c/new' && typeof creation?.conversationId === 'string' &&
            url.pathname === `/workspace/c/${creation.conversationId}`
          if (report.path !== url.pathname && !promotedCreation) return
          if (channel === 'enterprise-chat:open-work-draft') {
            const prompt = report.prompt
            if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 20000) return
            this.owner?.webContents.send('enterprise-chat:open-work-draft', prompt)
            return
          }
          if (channel === 'enterprise-chat:open-host-chat') {
            this.owner?.webContents.send('enterprise-chat:open-host-chat')
            return
          }
          if (channel === 'enterprise-chat:expand-workspace-navigation') {
            const owner = this.owner
            const contents = owner && !owner.isDestroyed() ? owner.webContents : undefined
            if (!contents || contents.isDestroyed() || !this.canExpandWorkspaceNavigation(url.pathname)) return
            contents.focus()
            contents.send(channel)
            return
          }
          if (channel === 'enterprise-chat:workspace-dock') {
            if (!/^\/workspace\/c\/[a-zA-Z0-9_-]+$/u.test(url.pathname) || typeof report.open !== 'boolean') return
            const next = report.open ? url.pathname : undefined
            if (this.workspaceDockPath === next) return
            this.workspaceDockPath = next
            this.notify()
            return
          }
          if (channel === 'enterprise-chat:modal-motion') {
            if (typeof report.closing !== 'boolean') return
            if (!this.modalOpen) return
            if (report.closing) return
            const owner = this.owner
            if (!owner || owner.isDestroyed()) return
            void owner.webContents.executeJavaScript(startHostDialogMaskScript()).catch(() => {})
            return
          }
          if (channel === 'enterprise-chat:modal') {
            if (typeof report.open !== 'boolean') return
            const changed = report.open !== this.modalOpen
            const request = changed ? ++this.modalRequest : this.modalRequest
            const opening = report.open && changed
            this.modalOpen = report.open
            const owner = this.owner
            if (opening && owner && this.presentation?.visible && !this.presentation.settings && !CATALOG_DETAIL_ROUTE.test(url.pathname)) {
              this.modalOpening = true
              const mask = this.dialogMaskGeometryForPresentation()
              void (async () => {
                if (mask && owner && !owner.isDestroyed()) {
                  this.dialogMaskGeometry = mask
                  const [left, top] = mask.split(':').map(Number) as [number, number]
                  try { await owner.webContents.executeJavaScript(hostDialogMaskScript(left, top, 'prepare')) }
                  catch { if (this.dialogMaskGeometry === mask) this.dialogMaskGeometry = undefined }
                }
                if (request !== this.modalRequest || !this.modalOpen || this.view !== view) return
                this.modalOpening = false
                this.layout()
                if (mask && owner && !owner.isDestroyed()) void owner.webContents.executeJavaScript(startHostDialogMaskScript()).catch(() => {})
                if (this.presentation?.visible) view.webContents.focus()
              })()
            } else {
              if (!report.open) this.modalOpening = false
              this.layout()
              if (opening && this.presentation?.visible) view.webContents.focus()
            }
            return
          }
          if (channel === 'enterprise-chat:navigation') {
            try { this.navigation = parseEnterpriseNavigation(report.navigation); this.notify() }
            catch { this.note('[enterprise-chat] invalid_navigation_report') }
            return
          }
          if (channel === 'enterprise-chat:running') {
            try {
              const running = parseRunningConversations(report.ids)
              if (running.join() === this.running.join()) return
              this.running = running
              this.notify()
            } catch { this.note('[enterprise-chat] invalid_running_report') }
            return
          }
          if (channel === 'enterprise-chat:project-conversation-created') {
            try { this.projects?.conversationCreated(report.creation) }
            catch { this.note('[enterprise-chat] invalid_project_creation_report') }
            return
          }
          if (channel !== 'enterprise-chat:landing' || !/^\/workspace\/c\/[a-zA-Z0-9_-]+$/u.test(url.pathname) || typeof report.landing !== 'boolean') return
          this.landing = url.pathname === '/workspace/c/new' && report.landing
          this.landingPath = url.pathname
          this.notify()
        })
        // Older pages write the same theme back via history.replaceState.
        let themedPath: string | undefined
        view.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
          if (isMainFrame && !isInPlace && generation === this.generation && this.view === view) {
            themedPath = undefined
            this.dismissRailHint()
            this.navigatingMainFrame = true
            this.deliveredThemeScript = undefined
            this.deliveredLocale = undefined
            this.deliveredNavigationToggle = undefined
            this.resetModalPresentation()
            this.dialogViewport = undefined
            this.landing = undefined
            this.landingPath = undefined
            this.layout()
            // Streams and docking belong to the outgoing document.
            const stateChanged = this.running.length > 0 || this.workspaceDockPath !== undefined
            this.running = []
            this.workspaceDockPath = undefined
            if (stateChanged) this.notify()
          }
        })
        view.webContents.on('did-navigate-in-page', (_event, _url, isMainFrame) => {
          if (isMainFrame && generation === this.generation && this.view === view) {
            if (!this.onWorkspace()) {
              this.noteDocumentLeftWorkspace()
              return
            }
            this.dismissRailHint()
            this.resetModalPresentation()
            view.webContents.send('enterprise-chat:sync-modal')
            // New Chat can navigate to the same blank route without changing
            // React's landing value, so the page may not report it a second time.
            // A report already delivered for the current path also survives the
            // navigation event; other routes must establish their own state.
            const pathname = this.pageURL(view.webContents.getURL()).pathname
            if (themedPath !== pathname) this.deliveredThemeScript = undefined
            themedPath = pathname
            this.deliveredLocale = undefined
            if (this.landingPath !== pathname) {
              this.landing = undefined
              this.landingPath = undefined
            }
            if (this.workspaceDockPath !== pathname) this.workspaceDockPath = undefined
            this.layout()
            if (this.state.phase === 'ready') this.applyTheme()
            if (this.state.phase === 'ready') this.applyLocale()
            this.notify()
          }
        })
        view.webContents.on('will-navigate', allowNavigation)
        view.webContents.on('will-redirect', allowNavigation)
        view.webContents.on('will-attach-webview', (event) => event.preventDefault())
        view.webContents.on('render-process-gone', () => {
          if (generation !== this.generation || this.view !== view) return
          this.clear(); this.state = { phase: 'error' }; this.note('[enterprise-chat] renderer_gone'); this.notify()
        })
        view.webContents.on('did-finish-load', () => {
          if (generation !== this.generation || this.view !== view) return
          this.navigatingMainFrame = false
          this.deliveredFullscreen = false
          this.fullscreenCssKey = undefined
          this.fullscreenRevision += 1
          if (this.pageURL(view.webContents.getURL()).pathname.match(/^\/workspace(?:\/|$)/u) !== null) {
            // Host-owned module styles live in this document until the next full load replaces it.
            void view.webContents.insertCSS(`${MODULE_THEME_CSS}\n${chatLayoutCss(process.platform, credential.base)}`).catch(() => this.note('[enterprise-chat] module_style_failed'))
            this.dialogViewport = undefined
            this.state = { phase: 'ready' }; void this.syncSettings(); this.layout(); this.notify()
          } else {
            this.noteDocumentLeftWorkspace()
          }
        })
        this.isolated = isolated
        this.view = view
        this.owner.contentView.addChildView(view)
      }
      const view = this.view
      if (!view) throw new Error('Enterprise page unavailable.')
      stage = 'cookie'
      for (const cookieBase of new Set([credential.base, issued.base])) {
        await view.webContents.session.cookies.set({ url: cookieBase, name: credential.cookieName, value: credential.cookie, path: '/', httpOnly: true, secure: new URL(cookieBase).protocol === 'https:', sameSite: 'lax', expirationDate: credential.expiresAt / 1000 })
      }
      if (generation !== this.generation) return
      if (!this.projects && this.isolated && this.origin) {
        const isolated = this.isolated, origin = this.origin
        const account = this.enterprise.snapshot()
        this.projects = new EnterpriseChatProjects({
          epoch: generation, expectedUserId: account.user?.id, expectedTenantId: account.tenant?.id,
          fetch: (path, init) => {
            if (generation !== this.generation || isolated !== this.isolated || !this.enterprise.snapshot().connected) throw new Error('Project identity changed.')
            return isolated.fetch(resolveEnterpriseUrl(path, this.apiBase ?? this.base ?? origin).href, init)
          },
          renew: () => this.connect(), note: this.note,
          changed: state => {
            if (generation !== this.generation) return
            const owner = this.notificationWindow?.() ?? this.owner
            if (owner && !owner.isDestroyed()) owner.webContents.send('enterprise-chat:projects-changed', { ...state, identityLabel: account.user?.display_name || account.user?.username || account.user?.name || account.user?.id })
            if (this.view && !this.view.webContents.isDestroyed()) this.view.webContents.send('enterprise-chat:projects-changed')
          }
        })
        if (this.projectsRequested) this.projects.start()
        if (!this.projectFocusBound) { app.on('browser-window-focus', this.refreshProjectsOnFocus); this.projectFocusBound = true }
      }
      stage = this.renewalMode ? 'renew' : 'load'
      const reloaded = !this.onWorkspace()
      if (reloaded) {
        this.offWorkspaceRecovery = this.renewalMode
        try {
          await loadWithin(view.webContents.loadURL(this.entryURL('/workspace/', credential.base)), DOCUMENT_LOAD_TIMEOUT_MS)
        } finally { this.offWorkspaceRecovery = false }
      }
      if (generation !== this.generation) return
      if (!this.onWorkspace()) {
        this.noteDocumentLeftWorkspace()
        return
      }
      // The workspace shell finishes before the client decides it is logged in.
      // A recovery reload must keep its attempt count until a later renewal
      // finds the document still here; otherwise every login redirect starts over.
      const recovering = reloaded && this.offWorkspaceAttempt > 0
      this.renewalMode = true
      this.initialAttempt = 0
      this.renewalAttempt = 0
      if (!recovering) this.offWorkspaceAttempt = 0
      if (this.state.phase !== 'ready') {
        this.state = { phase: 'ready' }
        this.notify()
      }
      this.layout()
      this.syncSettings()
      if (generation !== this.generation) return
      if (!this.onWorkspace()) {
        if (!this.backoffScheduled) this.noteDocumentLeftWorkspace()
        return
      }
      if (!recovering) this.offWorkspaceAttempt = 0
      this.armTimer(Math.max(1000, credential.expiresAt - Date.now() - 30_000), key, false)
      this.note('[enterprise-chat] session_ready')
    } catch (error) {
      if (generation !== this.generation) return
      this.recoverExchange(key, error, stage)
    }
  }

  private onWorkspace(): boolean {
    const view = this.view
    if (!view || view.webContents.isDestroyed()) return false
    try { return this.pageURL(view.webContents.getURL()).pathname.match(/^\/workspace(?:\/|$)/u) !== null }
    catch { return false }
  }

  private cancelTimer(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    this.backoffScheduled = false
  }

  /** One timer owns both the normal renewal and failure backoff. The callback drops its own mutex before connecting. */
  private armTimer(delayMs: number, key: string, backoff: boolean): void {
    clearTimeout(this.timer)
    const generation = this.generation
    this.backoffScheduled = backoff
    this.timer = setTimeout(() => {
      this.backoffScheduled = false
      this.timer = undefined
      if (generation !== this.generation || this.key !== key) return
      const state = this.enterprise.snapshot()
      if (!state.connected || state.connectionKey !== key) return
      void this.connect(true)
    }, delayMs)
  }

  private failExchange(key: string, error: unknown, stage: ExchangeStage): void {
    this.clear()
    this.connectionError = error
    this.key = key
    this.state = { phase: 'error' }
    this.note(`[enterprise-chat] session_failed stage=${stage} ${exchangeErrorLabel(error)}`)
    this.notify()
  }

  private recoverExchange(key: string, error: unknown, stage: ExchangeStage): void {
    const keepDocument = this.renewalMode && !!this.view && !this.view.webContents.isDestroyed()
    if (!isRetryableChatExchangeError(error)) {
      this.failExchange(key, error, stage)
      return
    }
    if (keepDocument) {
      if (!this.onWorkspace()) {
        if (!this.continueOffWorkspace(key, error, stage)) this.failExchange(key, error, stage)
        return
      }
      this.offWorkspaceAttempt = 0
      this.note(`[enterprise-chat] session_renew_failed stage=${stage} ${exchangeErrorLabel(error)}`)
      const delay = backoffDelay(backoffStep(RENEWAL_BACKOFF_MS, this.renewalAttempt))
      this.renewalAttempt += 1
      this.armTimer(delay, key, true)
      this.notify()
      return
    }
    if (this.initialAttempt >= INITIAL_BACKOFF_MS.length) {
      this.failExchange(key, error, stage)
      return
    }
    const delay = backoffDelay(backoffStep(INITIAL_BACKOFF_MS, this.initialAttempt))
    this.initialAttempt += 1
    this.note(`[enterprise-chat] session_retry stage=${stage} attempt=${this.initialAttempt} ${exchangeErrorLabel(error)}`)
    if (this.view) {
      const attempt = this.initialAttempt
      this.clear()
      this.initialAttempt = attempt
      this.key = key
    }
    this.state = { phase: 'loading' }
    this.armTimer(delay, key, true)
    this.notify()
  }

  /**
   * A document that has reached /workspace can recover from a later login redirect.
   * A redirect during an in-flight recovery must not spend another attempt.
   * The first load, before any workspace document, stays a terminal error.
   */
  private noteDocumentLeftWorkspace(): void {
    const key = this.key
    const state = this.enterprise.snapshot()
    const sameAccount = Boolean(key) && state.connected && state.connectionKey === key
    const canRecover = this.renewalMode && sameAccount && !!this.view && !this.view.webContents.isDestroyed()
    if (canRecover && (this.backoffScheduled || this.offWorkspaceRecovery)) {
      this.renewalMode = true
      this.state = { phase: 'loading' }
      this.layout()
      this.note('[enterprise-chat] renewal_left_workspace')
      this.notify()
      return
    }
    if (canRecover && key) {
      const redirect = new Error('Chat left the workspace.')
      if (!this.continueOffWorkspace(key, redirect, 'renew')) this.failExchange(key, redirect, 'renew')
      return
    }
    this.cancelTimer()
    if (this.state.phase !== 'error') {
      this.state = { phase: 'error' }
      this.layout()
      this.note('[enterprise-chat] unexpected_login_redirect')
      this.notify()
    }
  }

  /** did-finish-load must not reset this counter; only success and clear() do. */
  private continueOffWorkspace(key: string, error: unknown, stage: ExchangeStage): boolean {
    if (this.offWorkspaceAttempt >= INITIAL_BACKOFF_MS.length) return false
    const delay = backoffDelay(backoffStep(INITIAL_BACKOFF_MS, this.offWorkspaceAttempt))
    this.offWorkspaceAttempt += 1
    this.state = { phase: 'loading' }
    this.layout()
    this.note(`[enterprise-chat] session_renew_failed stage=${stage} ${exchangeErrorLabel(error)}`)
    this.armTimer(delay, key, true)
    this.notify()
    return true
  }

  private dialogMaskGeometryForPresentation(): string | undefined {
    const presentation = this.presentation, owner = this.owner
    if (!presentation || !owner || owner.isDestroyed()) return undefined
    const [width = 0, height = 0] = owner.getContentSize()
    const zoom = owner.webContents.getZoomFactor()
    const bounds = presentation.bounds
    const x = Math.max(0, Math.round(bounds.x * zoom))
    const y = Math.max(0, Math.round(bounds.y * zoom))
    const contentWidth = Math.max(0, Math.min(width - x, Math.round(bounds.width * zoom)))
    const crop = Math.min(contentWidth, Math.max(0, Math.round((bounds.x + (presentation.coveredLeft ?? 0)) * zoom) - x))
    return `${Math.max(0, (x + crop) / zoom)}:${Math.max(0, y / zoom)}`
  }

  private discardDialogBacking(): void {
    this.modalOpening = false
    const hadMask = this.dialogMaskGeometry !== undefined
    this.dialogMaskGeometry = undefined
    if (hadMask && this.owner && !this.owner.isDestroyed()) {
      void this.owner.webContents.executeJavaScript(clearHostDialogMaskScript()).catch(() => {})
    }
  }

  private resetModalPresentation(): void {
    this.modalRequest++
    this.modalOpen = false
    this.discardDialogBacking()
  }

  private clear(): void {
    this.webCredential = undefined
    this.hostedApp.close()
    this.connectionError = undefined
    // A new account must not inherit the previous session's focus floor.
    this.profileFocusAt = -Infinity
    if (this.projectFocusBound) { app.removeListener('browser-window-focus', this.refreshProjectsOnFocus); this.projectFocusBound = false }
    this.projects?.dispose()
    this.projects = undefined
    this.projectsRequested = false
    this.resetModalPresentation()
    this.viewBackground = undefined
    this.viewRadius = undefined
    this.deliveredNavigationToggle = undefined
    this.deliveredThemeScript = undefined
    this.deliveredLocale = undefined
    this.deliveredFullscreen = false
    this.fullscreenCssKey = undefined
    this.fullscreenRevision += 1
    this.navigatingMainFrame = false
    this.dialogViewport = undefined
    this.preparingLanding = undefined
    this.railTooltip.dispose()
    this.settingsBackdrop.clear()
    this.settingsView?.dispose()
    this.settingsView = undefined
    this.landing = undefined
    this.landingPath = undefined
    this.workspaceDockPath = undefined
    this.navigation = undefined
    this.workspaceArrival = undefined
    this.navigationRequest++
    this.generation += 1
    this.initialAttempt = 0
    this.renewalAttempt = 0
    this.offWorkspaceAttempt = 0
    this.offWorkspaceRecovery = false
    this.backoffScheduled = false
    this.renewalMode = false
    clearTimeout(this.timer)
    this.timer = undefined
    this.pending = undefined
    this.key = undefined
    this.origin = undefined
    this.base = undefined
    this.apiBase = undefined
    this.historyReads.clear()
    this.routes.clear()
    this.deletedConversations.clear()
    this.running = []
    const view = this.view
    const isolated = this.isolated
    this.view = undefined
    this.overlayExitView = undefined
    this.isolated = undefined
    if (view) {
      if (this.owner && !this.owner.isDestroyed()) this.owner.contentView.removeChildView(view)
      liveWebContents(view)?.close()
    }
    if (isolated) {
      isolated.webRequest.onCompleted(null)
      void isolated.clearStorageData().then(() => isolated.closeAllConnections()).catch(() => this.note('[enterprise-chat] session_cleanup_failed'))
    }
    this.state = { phase: 'idle' }
  }

  dispose(): void {
    app.removeListener('browser-window-focus', this.refreshProfileOnFocus)
    this.removeOwnerListeners?.()
    this.unsubscribe()
    this.clear()
  }
}
