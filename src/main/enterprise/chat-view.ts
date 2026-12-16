import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { app, session, shell, WebContentsView, type BrowserWindow, type IpcMainInvokeEvent, type Session, type WebContents } from 'electron'
import { parseEnterpriseNavigation, parseChatPage, parseChatId, parseChatPresentation, type EnterpriseChatHistory, type EnterpriseChatPresentation, type EnterpriseChatViewState, type EnterpriseViewBounds } from '../../shared/enterprise-chat-view'
import type { EnterpriseDesktopRuntime } from './enterprise-desktop'
import { MODULE_ROUTE_PATTERN, MODULE_THEME_CSS, moduleThemeScript } from './chat-module-theme'
import { chatDialogViewportScript } from './chat-dialog-viewport'
import { closeTransientOverlaysScript } from './dismiss-overlays'
import { chatLocaleScript } from './chat-locale'
import { chatLayoutCss } from './chat-layout'
import { parseUsageSummary, parseUsageStorage, type EnterpriseUsage, type UsageSection } from '../../shared/enterprise-usage'
import { parseEnterpriseProfile, type EnterpriseProfile } from '../../shared/enterprise-profile'
import { EnterprisePlatformError, isEnterprisePlatformError } from './enterprise-request'
import { HostedAppView, hostedApplication } from './hosted-app-view'
import type { EnterpriseWebSession } from './web-session'
import { EnterpriseSettingsView } from './settings-view'
import { SettingsBackdrop } from './settings-backdrop'
import { EnterpriseRailTooltip, intersectsHint } from './rail-hint'
import { enterpriseWebOriginOverride } from './web-origin-override'
import { EnterprisePluginCenter } from './plugin-center'
import { WORKSPACE_PLUGIN_CATALOG_CHANGED } from '../../shared/enterprise-plugin-center'
import { SETTINGS_PLUGIN_CATALOG_CHANGED } from '../../shared/enterprise-market-settings'
import { animateEnterpriseContent } from './workspace-content-arrival'
import workspaceContentMotion from '../../../packages/dsh-desktop-client-ui/workspace/static/workspace-content-motion.css?raw'

/** Remote Chat gets its own in-memory browser session and narrow preload. */
const DOCUMENT_LOAD_TIMEOUT_MS = 45_000
const CHAT_ROUTE = /^\/workspace(?:\/(?:c|chat|linsight)(?:\/|$)|\/?$)/u
const INITIAL_BACKOFF_MS = [2_000, 5_000, 10_000]
const RENEWAL_BACKOFF_MS = [2_000, 5_000, 10_000, 30_000]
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

/** A document load that never settles (platform stalls mid-deploy) must not pin the exchange forever. */
async function loadWithin<T>(operation: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([operation, new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Chat document load timed out.'), { status: 'timeout' })), ms) })])
  } finally { clearTimeout(timer) }
}

function windowBounds(bounds: EnterpriseViewBounds, zoom: number, width: number, height: number, roundSize = Math.round): EnterpriseViewBounds {
  const x = Math.max(0, Math.round(bounds.x * zoom))
  const y = Math.max(0, Math.round(bounds.y * zoom))
  return { x, y, width: Math.max(0, Math.min(width - x, roundSize(bounds.width * zoom))), height: Math.max(0, Math.min(height - y, roundSize(bounds.height * zoom))) }
}

export class EnterpriseChatView {
  private modalOpen = false
  private dialogViewport?: string
  private viewportVisible = false
  /** Set while a hide waits for the embedded exit animations to settle. */
  private hidingForOverlays = false
  private landing?: boolean
  private workspaceDockPath?: string
  private navigation?: ReturnType<typeof parseEnterpriseNavigation>
  private navigationRequest = 0
  private origin?: string
  private routes = new Map<string, string>()
  private deletedConversations = new Set<string>()
  private view?: WebContentsView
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
  private unsubscribe: () => void
  private state: EnterpriseChatViewState = { phase: 'idle' }
  private presentation?: EnterpriseChatPresentation
  private workspaceArrival?: symbol
  private settingsView?: EnterpriseSettingsView
  private backdrop: SettingsBackdrop
  private railTooltip: EnterpriseRailTooltip
  private removeHintListeners?: () => void
  private backgroundRadius = 0
  private appearance?: string
  private deliveredThemeScript?: string
  private deliveredLocale?: string
  private navigatingMainFrame = false
  private webCredential?: EnterpriseWebSession
  private hostedApp: HostedAppView
  private pluginCenter: EnterprisePluginCenter
  private workspacePluginCatalogDirty = false

  constructor(private enterprise: EnterpriseDesktopRuntime, private note: (line: string) => void,
    private notificationWindow?: () => BrowserWindow | undefined, private harnessUrl?: () => string | undefined) {
    this.pluginCenter = new EnterprisePluginCenter(note, (source, { owner, account }) => {
      const current = this.enterprise.snapshot()
      if (!current.connected || current.connectionKey !== account.connectionKey || owner.isDestroyed()) return
      if (source === 'settings') {
        this.workspacePluginCatalogDirty = true
        this.notifyWorkspacePluginCatalog()
      } else if (!owner.webContents.isDestroyed()) {
        owner.webContents.send(SETTINGS_PLUGIN_CATALOG_CHANGED)
      }
    })
    this.backdrop = new SettingsBackdrop(note)
    this.railTooltip = new EnterpriseRailTooltip(note)
    this.hostedApp = new HostedAppView(() => {
      const account = this.enterprise.snapshot()
      const credential = this.webCredential
      if (account.connected && credential && credential.connectionKey === account.connectionKey) {
        // A local dev web origin override still carries the enterprise-issued cookie;
        // authorize requests against the origin the workspace actually loads from.
        return this.origin ? { ...credential, base: this.origin } : credential
      }
    }, () => { this.layout(); this.notify() }, note, () => this.presentation && { theme: this.presentation.theme, palette: this.presentation.palette })
    this.unsubscribe = enterprise.subscribe((state) => {
      if (!state.connected || (this.key !== undefined && state.connectionKey !== this.key)) this.clear()
      this.notify()
      // The workspace menu is built from this document's navigation report, so
      // load it in the background even while the native view is not visible.
      if (state.connected && !this.view && this.state.phase !== 'error' && this.presentation && this.owner && !this.owner.isDestroyed()) {
        void this.connect()
      }
    })
  }

  snapshot(): EnterpriseChatViewState {
    const pathname = this.view ? new URL(this.view.webContents.getURL() || 'about:blank').pathname : undefined
    const workspaceDockOpen = this.workspaceDockPath !== undefined && this.workspaceDockPath === pathname
    return { ...this.state, settingsProtocolVersion: 1, settingsSection: this.settingsView?.section, settingsReady: this.settingsView?.isReady() ?? false, settingsFailure: this.settingsView?.failure, navigation: this.navigation, path: pathname?.replace(/^\/workspace/u, ''), landing: this.landing, workspaceDockOpen, epoch: this.generation, conversationId: this.view?.webContents.getURL().match(/\/workspace\/(?:c|chat|linsight)\/([a-zA-Z0-9_-]+)/u)?.[1], connected: this.enterprise.snapshot().connected, hostedApp: this.hostedApp.snapshot() }
  }

  private activePluginWorkspace() {
    const owner = this.owner
    const account = this.enterprise.snapshot()
    const harnessUrl = this.harnessUrl?.()
    const view = this.view?.webContents
    if (!owner || owner.isDestroyed() || !harnessUrl || !account.connected || !this.key ||
        account.connectionKey !== this.key || this.state.phase !== 'ready' ||
        !view || view.isDestroyed() || !this.presentation?.visible || this.presentation.backdrop ||
        this.presentation.settings || this.hostedApp.snapshot() ||
        !this.navigation?.entries.some(entry => entry.id === 'plugins' && entry.path === '/plugins')) return
    const url = new URL(view.getURL() || 'about:blank')
    if (url.origin === this.origin && url.pathname === '/workspace/plugins') {
      return { owner, account, harnessUrl, view, locale: this.presentation.locale }
    }
  }

  private notifyWorkspacePluginCatalog(): void {
    if (!this.workspacePluginCatalogDirty) return
    const workspace = this.activePluginWorkspace()
    if (!workspace) return
    try {
      workspace.view.send(WORKSPACE_PLUGIN_CATALOG_CHANGED)
      this.workspacePluginCatalogDirty = false
    } catch { this.note('[enterprise-plugin] workspace_catalog_notification_failed') }
  }

  pluginCatalog(event: IpcMainInvokeEvent, input: unknown) {
    return this.pluginCenter.request(() => {
      const workspace = this.activePluginWorkspace()
      const frame = event.senderFrame
      if (!workspace || !frame || event.sender !== workspace.view || frame !== workspace.view.mainFrame) {
        throw new Error('Enterprise plugins are only available in the active plugin center.')
      }
      const sender = new URL(frame.url)
      if (sender.origin !== this.origin || sender.pathname !== '/workspace/plugins') {
        throw new Error('Enterprise plugins are only available in the active plugin center.')
      }
      return workspace
    }, input)
  }

  changeMarketPlugin(assertOwner: () => BrowserWindow, locale: string, input: unknown) {
    return this.pluginCenter.changeFromSettings(() => {
      const owner = assertOwner()
      const account = this.enterprise.snapshot()
      const harnessUrl = this.harnessUrl?.()
      if (!account.connected || !harnessUrl) throw new Error('The local plugin manager is unavailable.')
      return { owner, account, harnessUrl, locale }
    }, input)
  }

  private notify(): void {
    const window = this.notificationWindow?.() ?? this.owner
    if (window && !window.isDestroyed()) window.webContents.send('enterprise-chat:changed', this.snapshot())
  }

  present(window: BrowserWindow, input: unknown): EnterpriseChatViewState {
    const presentation = parseChatPresentation(input)
    if (this.owner !== window) {
      this.clear()
      this.removeHintListeners?.()
      this.owner = window
      const dismiss = () => this.dismissRailHint()
      const events = ['blur', 'hide', 'minimize', 'move', 'resize'] as const
      const emitter: NodeJS.EventEmitter = window
      for (const event of events) emitter.on(event, dismiss)
      this.removeHintListeners = () => { for (const event of events) emitter.removeListener(event, dismiss) }
      window.once('closed', () => {
        if (this.owner !== window) return
        this.removeHintListeners?.(); this.removeHintListeners = undefined
        this.clear(); this.owner = undefined
      })
      window.webContents.on('did-start-navigation', (_event, _url, _inPlace, isMainFrame) => {
        if (this.owner === window && isMainFrame && this.presentation) {
          this.dismissRailHint()
          this.presentation = { ...this.presentation, visible: false, backdrop: false, settings: undefined }
          this.syncSettings()
          this.layout()
        }
      })
    }
    if (this.presentation?.workspaceModule !== presentation.workspaceModule) this.workspaceArrival = undefined
    this.presentation = presentation
    this.syncSettings()
    this.layout()
    if (this.state.phase !== 'error' && this.enterprise.snapshot().connected && !this.view) void this.connect()
    return this.snapshot()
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
    if (!this.hostedApp.close()) return
    this.dismissRailHint()
    this.backdrop.clear()
    this.layout()
    this.notify()
    if (restoreFocus && this.presentation?.visible && !this.presentation.settings && this.state.phase === 'ready') this.view?.webContents.focus()
  }

  retryHostedApp(): Promise<void> {
    return this.hostedApp.retry(async () => {
      if (!this.webCredential || this.webCredential.expiresAt <= Date.now()) {
        this.cancelTimer()
        await this.connect()
      }
      return !!this.webCredential && this.webCredential.expiresAt > Date.now()
    })
  }

  focusSettings(): void {
    this.settingsView?.focus()
  }

  /** One authenticated JSON read over the identity-owned cookie session. */
  private async readSelfService(path: string): Promise<unknown> {
    const epoch = this.generation
    if (this.state.phase !== 'ready') await this.connect()
    if (epoch !== this.generation || !this.isolated || !this.origin || !this.enterprise.snapshot().connected) throw new Error('Enterprise identity changed.')
    const isolated = this.isolated, origin = this.origin
    const assertCurrent = () => {
      if (epoch !== this.generation || isolated !== this.isolated || !this.enterprise.snapshot().connected) throw new Error('Enterprise identity changed.')
    }
    const request = () => {
      assertCurrent()
      return isolated.fetch(new URL(path, origin).href, { redirect: 'error', signal: AbortSignal.timeout(15_000) })
    }
    let response = await request()
    if (response.status === 401) {
      await response.body?.cancel()
      assertCurrent()
      await this.connect()
      assertCurrent()
      response = await request()
    }
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`Enterprise request failed (${response.status}).`)
    }
    const reader = response.body?.getReader()
    if (!reader) throw new Error('Enterprise response is empty.')
    const chunks: Uint8Array[] = []
    let length = 0
    try {
      while (true) {
        const next = await reader.read()
        if (next.done) break
        length += next.value.byteLength
        if (length > 512 * 1024) throw new Error('Enterprise response is too large.')
        chunks.push(next.value)
      }
    } finally { await reader.cancel(); reader.releaseLock() }
    const result: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!result || typeof result !== 'object' || !('status_code' in result) || result.status_code !== 200 || !('data' in result)) throw new Error('Enterprise data unavailable.')
    return result.data
  }

  /** Fixed self-service reads reuse the identity-owned cookie session, never renderer URLs. */
  async usage(): Promise<EnterpriseUsage> {
    const epoch = this.generation
    const assertCurrent = () => {
      if (epoch !== this.generation || !this.enterprise.snapshot().connected) throw new Error('Usage identity changed.')
    }
    const section = async <T>(name: 'summary' | 'storage', path: string, parse: (value: unknown) => T): Promise<UsageSection<T>> => {
      try {
        return { status: 'ready', data: parse(await this.readSelfService(path)) }
      } catch (error) {
        // Fixed host stages retain diagnostics while response bodies stay in the host.
        const status = error instanceof Error ? error.message.match(/^Enterprise request failed \((\d{3})\)\.$/u)?.[1] : undefined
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

  /** Optional avatar/department projection; the renderer degrades when either read fails. */
  async profile(): Promise<EnterpriseProfile | null> {
    const epoch = this.generation
    if (this.state.phase !== 'ready') await this.connect()
    if (epoch !== this.generation || !this.enterprise.snapshot().connected) return null
    const [userInfo, dshProfile] = await Promise.allSettled([
      this.readSelfService('/api/v1/user/info'),
      this.readSelfService('/api/v1/dsh/me/profile')
    ])
    if (epoch !== this.generation || !this.enterprise.snapshot().connected) return null
    return parseEnterpriseProfile(
      userInfo.status === 'fulfilled' ? userInfo.value : undefined,
      dshProfile.status === 'fulfilled' ? dshProfile.value : undefined,
      this.origin
    )
  }

  /** Fixed read-only endpoint. The isolated cookie stays in the host session. */
  async history(input: unknown): Promise<EnterpriseChatHistory> {
    const page = parseChatPage(input)
    const epoch = this.generation
    if (this.state.phase !== 'ready') await this.connect()
    if (epoch !== this.generation || !this.isolated || !this.origin || !this.enterprise.snapshot().connected) throw new Error('Chat identity changed.')
    const response = await this.isolated.fetch(new URL(`/api/v1/chat/list?page=${page}&limit=40`, this.origin).href, { redirect: 'error', signal: AbortSignal.timeout(15_000) })
    if (!response.ok) throw new Error('Chat history unavailable.')
    const result = await response.json() as { data?: unknown }
    if (epoch !== this.generation) throw new Error('Chat identity changed.')
    if (!Array.isArray(result.data) || result.data.length > 40) throw new Error('Invalid Chat history.')
    const items = result.data.filter((row: Record<string, unknown>) => !this.deletedConversations.has(String(row.chat_id))).map((row: Record<string, unknown>) => {
      const id = parseChatId(row.chat_id)
      const flowType = Number(row.flow_type)
      const route = flowType === 20 ? `/workspace/linsight/${id}` : [1, 5, 10].includes(flowType) ? `/workspace/chat/${id}/${parseChatId(String(row.flow_id))}/${flowType}` : `/workspace/c/${id}`
      this.routes.set(id, route)
      return { id, title: String(row.name || row.flow_name || '').slice(0, 500), updatedAt: String(row.update_time || row.create_time || '').slice(0, 50) }
    })
    return { epoch, items, hasMore: result.data.length === 40 }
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
    const response = await this.isolated.fetch(new URL(`/api/v1/chat/${id}`, this.origin).href, {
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

  async open(input: unknown): Promise<void> {
    const id = parseChatId(input)
    const epoch = this.generation
    if (this.state.phase !== 'ready') await this.connect()
    if (epoch !== this.generation || !this.view || !this.origin) throw new Error('Chat unavailable.')
    const route = id === 'new' ? '/workspace/c/new' : this.routes.get(id)
    if (!route) throw new Error('Select a conversation from current Chat history.')
    this.closeHostedApp(false)
    await this.navigate(route)
  }

  /** Only current, account-published module identities can be opened by the host. */
  async openPage(input: unknown): Promise<void> {
    const id = parseChatId(input)
    const entry = this.navigation?.entries.find(item => item.id === id)
    if (!entry || !this.enterprise.snapshot().connected) throw new Error('Enterprise page unavailable.')
    this.closeHostedApp(false)
    await this.navigate(`/workspace${entry.path}`)
  }

  private syncSettings(reload = false): void {
    const section = this.presentation?.settings
    if (!section) {
      const settings = this.settingsView
      this.settingsView = undefined
      if (settings) {
        settings.dispose()
        this.notify()
      }
      return
    }
    const { origin, owner, isolated } = this
    if (!origin || !owner || owner.isDestroyed() || !isolated || !this.webCredential || !this.enterprise.snapshot().connected) return
    const settings = this.settingsView ??= new EnterpriseSettingsView(owner, isolated, origin, () => {
      this.layout()
      this.notify()
    }, this.note)
    if (!reload && settings.section === section) return
    this.note(`[enterprise-settings] navigate section=${section}`)
    settings.load(section, this.entryURL(`/workspace/settings/${section}?dshSettings=1`, origin))
  }

  private async navigate(route: string): Promise<void> {
    const view = this.view, origin = this.origin, epoch = this.generation
    if (!view || !origin) throw new Error('Enterprise page unavailable.')
    const current = new URL(view.webContents.getURL())
    current.searchParams.delete('embed')
    current.searchParams.delete('dshTheme')
    current.searchParams.delete('dshLocale')
    const request = ++this.navigationRequest
    if (current.pathname + current.search === route) return
    this.dismissRailHint()
    await this.closeTransientOverlays(view.webContents)
    const accepted = await view.webContents.executeJavaScript(`(() => {
      const event = new CustomEvent('dsh:navigate', { detail: { path: ${JSON.stringify(route.slice('/workspace'.length))} }, cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    })()`)
    // The route re-render can unmount the composer after the dismissal above.
    // Sweep once more so a layer that exits late cannot stay behind.
    void this.closeTransientOverlays(view.webContents)
    if (request !== this.navigationRequest || epoch !== this.generation || this.view !== view || accepted === true) return
    this.state = { phase: 'loading' }
    this.layout()
    try {
      await loadWithin(view.webContents.loadURL(this.entryURL(route, origin)), DOCUMENT_LOAD_TIMEOUT_MS)
    } catch (error) {
      if (request === this.navigationRequest && epoch === this.generation && this.view === view) {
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
    if (this.presentation?.railHint) delete this.presentation.railHint
    this.railTooltip.hide()
  }

  /**
   * Remote Chat owns its composer overlays. Close them before the native view
   * is hidden or the host changes its in-document route; the embedded build
   * cannot observe clicks that land on the desktop rail.
   */
  private async closeTransientOverlays(contents?: WebContents): Promise<void> {
    const target = contents ?? this.view?.webContents
    if (!target || target.isDestroyed()) return
    await target.executeJavaScript(closeTransientOverlaysScript()).catch(() => false)
  }

  private layout(): void {
    if (!this.view || !this.owner || this.owner.isDestroyed() || !this.presentation) return
    const { bounds, visible, theme, hostedAppBounds, coveredLeft, settings, backdrop } = this.presentation
    // An open composer overlay must finish its exit animation while the view
    // still paints: hiding first drops the animation and strands the layer.
    if (this.viewportVisible && !visible) {
      if (this.hidingForOverlays) return
      this.hidingForOverlays = true
      void this.closeTransientOverlays()
        .catch(() => this.note('[enterprise-chat] dismiss_overlays_failed'))
        .finally(() => {
          this.hidingForOverlays = false
          this.viewportVisible = false
          this.layout()
          // A view that no longer paints cannot finish its exit animations;
          // this second pass masks whatever the first one could not settle.
          void this.closeTransientOverlays()
        })
      return
    }
    this.viewportVisible = visible
    const zoom = this.owner.webContents.getZoomFactor()
    const [width = 0, height = 0] = this.owner.getContentSize()
    if (settings || backdrop || !visible || this.modalOpen) this.dismissRailHint()
    if (backdrop && this.enterprise.snapshot().connected) {
      const hostedView = this.hostedApp.visibleView()
      const opaqueSurface = hostedView ? true : !this.modalOpen && !(coveredLeft && coveredLeft > 0)
      this.backdrop.ensure(this.owner, hostedView ?? this.view, hostedView ? 0 : this.backgroundRadius, () => this.layout(), opaqueSurface)
      if (this.backdrop.pending) return
    }
    if (settings || backdrop || !visible) {
      this.view.setVisible(false)
      this.hostedApp.present(undefined)
      if (settings) this.settingsView?.present(this.presentation, windowBounds(bounds, zoom, width, height, Math.ceil), visible)
      if (this.state.phase === 'ready') this.applyLocale()
      if (!backdrop) this.backdrop.clear()
      return
    }
    const hosted = !!this.hostedApp.snapshot()
    this.view.setVisible(!hosted && this.state.phase === 'ready')
    if (this.state.phase === 'ready') this.applyLocale()
    this.hostedApp.present(hosted && hostedAppBounds ? windowBounds(hostedAppBounds, zoom, width, height) : undefined)
    // Fractional card edges round down inside the embedded document and expose a
    // page scrollbar (macOS "always show"); ceil keeps the viewport at least the
    // card's size, and the card clips the extra pixel.
    const contentBounds = windowBounds(bounds, zoom, width, height, Math.ceil)
    const { x, y } = contentBounds
    const pathname = new URL(this.view.webContents.getURL() || 'about:blank').pathname
    // Module pages (catalog details + knowledge + subscription) already draw
    // their own modal backdrop. Keep them in the same native content viewport on
    // every platform while that backdrop enters and exits, so the page never
    // reflows, shifts to the window origin, or grows over the titlebar/rail.
    const catalogPane = /^\/workspace\/(?:apps|capabilities|plugins|skills|square|knowledge|channel)(?:\/|$)/u.test(pathname)
    const windowDialog = this.modalOpen && !catalogPane
    const crop = !windowDialog && coveredLeft
      ? Math.min(contentBounds.width, Math.max(0, Math.round((bounds.x + coveredLeft) * zoom) - x))
      : 0
    const guestBounds = windowDialog ? { x: 0, y: 0, width, height } : {
      ...contentBounds, x: x + crop, width: contentBounds.width - crop
    }
    this.view.setBounds(guestBounds)
    const hint = this.presentation.railHint
    const frontBounds = hosted ? this.hostedApp.visibleView()?.getBounds() : this.state.phase === 'ready' ? guestBounds : undefined
    const hintBounds = hint && windowBounds(hint.bounds, zoom, width, height)
    if (hint && hintBounds && frontBounds && intersectsHint(hintBounds, frontBounds)) {
      this.railTooltip.present(this.owner, hint, hintBounds, this.presentation, zoom)
    } else {
      this.railTooltip.hide()
    }
    // The host card is drawn by the desktop skin; the native view must not
    // paint square corners over it. Dialogs fill the window and stay square.
    const radius = this.presentation.radius ?? 0
    this.backgroundRadius = windowDialog || crop ? 0 : radius
    this.view.setBorderRadius(this.backgroundRadius)
    const viewZoom = this.view.webContents.getZoomFactor()
    const viewportScript = chatDialogViewportScript(windowDialog || crop ? {
      x: (windowDialog ? x : -crop) / viewZoom, y: windowDialog ? y / viewZoom : 0,
      width: contentBounds.width / viewZoom, height: contentBounds.height / viewZoom
    } : undefined, crop ? { radius: radius / viewZoom } : undefined)
    if (this.state.phase === 'ready' && !this.navigatingMainFrame && viewportScript !== this.dialogViewport) {
      this.dialogViewport = viewportScript
      void this.view.webContents.executeJavaScript(viewportScript).catch(() => {
        if (this.dialogViewport === viewportScript) this.dialogViewport = undefined
        this.note('[enterprise-chat] dialog_viewport_failed')
      })
    }
    const surface = new RegExp(MODULE_ROUTE_PATTERN, 'u').test(pathname)
      ? this.presentation.palette?.surface
      : this.workspaceChatSurface(pathname)
    this.view.setBackgroundColor(windowDialog || crop ? '#00000000' : surface ? `#${surface.map((channel) => channel.toString(16).padStart(2, '0')).join('')}` : theme === 'dark' ? '#141416' : '#ffffff')
    if (this.state.phase === 'ready') this.applyTheme()
    if (!hosted && !this.modalOpen && this.state.phase === 'ready') this.playWorkspaceArrival(pathname)
    this.backdrop.clear()
    this.notifyWorkspacePluginCatalog()
  }

  private playWorkspaceArrival(pathname: string): void {
    const view = this.view
    const module = this.navigation?.entries.find(entry => entry.id === this.presentation?.workspaceModule)
    if (!view || !module || this.workspaceArrival) return
    const current = new URL(view.webContents.getURL())
    if (current.origin !== this.origin) return
    const destination = new URL(`/workspace${module.path}`, current.origin).pathname.replace(/\/$/u, '')
    if (pathname !== destination && !pathname.startsWith(`${destination}/`)) return
    const arrival = Symbol()
    this.workspaceArrival = arrival
    void animateEnterpriseContent(view.webContents, workspaceContentMotion, pathname, () =>
      this.view === view && this.workspaceArrival === arrival && this.presentation?.visible === true &&
      !this.presentation.backdrop && !this.presentation.settings && !this.modalOpen && !this.hostedApp.snapshot()
    ).catch(() => this.note('[enterprise-chat] workspace_arrival_failed'))
  }

  private workspaceChatSurface(pathname: string) {
    const presentation = this.presentation
    if (presentation?.workspaceCard && CHAT_ROUTE.test(pathname)) return presentation.palette?.surface
  }

  /** Theme reaches the document on every presentation, load and in-page route change. */
  private applyTheme(): void {
    const theme = this.presentation?.theme
    if (!this.view || !theme || this.navigatingMainFrame) return
    const palette = this.presentation?.palette
    const pathname = new URL(this.view.webContents.getURL() || 'about:blank').pathname
    const surface = this.workspaceChatSurface(pathname)
    const script = moduleThemeScript(theme, palette, surface, process.platform)
    if (script === this.deliveredThemeScript) return
    this.deliveredThemeScript = script
    void this.view.webContents.executeJavaScript(script).then((result: unknown) => {
      const summary = `theme=${theme} palette=${palette ? palette.surface.join(' ') : 'absent'} ${typeof result === 'string' ? result : 'unreported'}`
      if (summary === this.appearance) return
      this.appearance = summary
      this.note(`[enterprise-chat] appearance ${summary}`)
    }).catch(() => {
      if (this.deliveredThemeScript === script) this.deliveredThemeScript = undefined
      this.note('[enterprise-chat] appearance_delivery_failed')
    })
  }

  private entryURL(path: string, base: string): string {
    const url = new URL(path, base)
    url.searchParams.set('embed', 'dsh')
    url.searchParams.set('dshTheme', this.presentation?.theme ?? 'light')
    if (this.presentation?.locale) url.searchParams.set('dshLocale', this.presentation.locale)
    return url.href
  }

  private applyLocale(): void {
    const locale = this.presentation?.locale
    if (!this.view || !locale || this.navigatingMainFrame) return
    if (locale === this.deliveredLocale) return
    this.deliveredLocale = locale
    void this.view.webContents.executeJavaScript(chatLocaleScript(locale)).catch(() => {
      if (this.deliveredLocale === locale) this.deliveredLocale = undefined
      this.note('[enterprise-chat] locale_delivery_failed')
    })
  }

  private connect(): Promise<void> {
    if (this.backoffScheduled) return this.pending ?? Promise.resolve()
    if (this.pending) return this.pending
    const state = this.enterprise.snapshot()
    if (!state.connected || !state.connectionKey || !this.owner || this.owner.isDestroyed()) return Promise.resolve()
    const generation = this.generation
    const key = state.connectionKey
    this.key = key
    if (!this.view) this.state = { phase: 'loading' }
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
      const credential = await this.enterprise.webSession(key)
      if (generation !== this.generation || this.key !== key || !this.owner || this.owner.isDestroyed()) return
      // Development builds can serve the workspace pages from a local dev
      // server while the login, identity and cookie exchange stay remote.
      const issuedOrigin = new URL(credential.base).origin
      const origin = enterpriseWebOriginOverride(process.env, app.isPackaged) ?? issuedOrigin
      if (origin !== issuedOrigin) this.note(`[enterprise-chat] local web origin ${origin}`)
      if (!this.view) {
        this.origin = origin
        const isolated = session.fromPartition(`enterprise-chat-${randomUUID()}`)
        isolated.setPermissionRequestHandler((_contents, permission, callback, details) => {
          callback(permission === 'clipboard-sanitized-write' && details.requestingUrl.startsWith(origin + '/'))
        })
        isolated.setPermissionCheckHandler((_contents, permission, requestingOrigin) => permission === 'clipboard-sanitized-write' && requestingOrigin === origin)
        const view = new WebContentsView({ webPreferences: { session: isolated, preload: join(import.meta.dirname, '../preload/enterprise-chat.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true } })
        isolated.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
          this.note(`[enterprise-chat] DEBUG req ${details.method} ${details.url}`)
          callback({ cancel: false })
        })
        isolated.webRequest.onCompleted({ urls: ['<all_urls>'] }, details => {
          this.note(`[enterprise-chat] DEBUG net ${details.statusCode} ${details.method} ${details.url}`)
        })
        // Observe successful saves on this identity-owned browser session. The
        // notification carries no remote data or authority; Harness rereads permissions.
        isolated.webRequest.onCompleted({ urls: [origin + '/api/v1/dsh/capabilities/*/availability'] }, details => {
          if (generation !== this.generation || this.view !== view || this.key !== key) return
          if (details.webContentsId === undefined ||
              (details.webContentsId !== view.webContents.id && details.webContentsId !== this.settingsView?.view.webContents.id) ||
              details.method !== 'PUT' || details.statusCode !== 200) return
          const saved = new URL(details.url)
          if (saved.origin !== origin || !/^\/api\/v1\/dsh\/capabilities\/[1-9][0-9]*\/availability$/u.test(saved.pathname)) return
          if (this.owner && !this.owner.isDestroyed()) this.owner.webContents.send('enterprise-chat:tools-changed')
        })
        view.setVisible(false)
        view.setBackgroundColor(this.presentation?.theme === 'dark' ? '#141416' : '#ffffff')
        view.webContents.setWindowOpenHandler(({ url, postBody }) => {
          if (this.view !== view || generation !== this.generation) return { action: 'deny' }
          const owner = this.owner
          const target = !postBody && hostedApplication(origin, view.webContents.getURL(), url)
          if (target) {
            const account = this.enterprise.snapshot()
            if (owner && !owner.isDestroyed() && this.presentation?.visible && !this.presentation.settings && !this.presentation.backdrop &&
                this.state.phase === 'ready' && account.connected && account.connectionKey === key) {
              this.dismissRailHint()
              this.hostedApp.open(owner, target)
            }
            return { action: 'deny' }
          }
          if (/^https?:\/\//u.test(url)) void shell.openExternal(url).catch(() => this.note('[enterprise-chat] external_link_failed'))
          return { action: 'deny' }
        })
        const allowNavigation = (event: Electron.Event, url: string): void => {
          this.note(`[enterprise-chat] DEBUG nav_attempt url=${url} current=${view.webContents.getURL()}`)
          if (new URL(url).origin !== origin) event.preventDefault()
        }
        view.webContents.on('ipc-message', (event, channel, input: unknown) => {
          if (generation !== this.generation || this.view !== view || event.senderFrame !== view.webContents.mainFrame) return
          const url = new URL(view.webContents.getURL())
          if (url.origin !== origin || !url.pathname.startsWith('/workspace/')) return
          if (!input || typeof input !== 'object') return
          const report = input as Record<string, unknown>
          if (report.path !== url.pathname) return
          if (channel === 'enterprise-chat:workspace-dock') {
            if (!/^\/workspace\/c\/[a-zA-Z0-9_-]+$/u.test(url.pathname) || typeof report.open !== 'boolean') return
            const next = report.open ? url.pathname : undefined
            if (this.workspaceDockPath === next) return
            this.workspaceDockPath = next
            this.notify()
            return
          }
          if (channel === 'enterprise-chat:modal') {
            if (typeof report.open !== 'boolean') return
            const opening = report.open && !this.modalOpen
            this.modalOpen = report.open
            this.layout()
            if (opening && this.presentation?.visible && !this.presentation.settings && !this.presentation.backdrop) view.webContents.focus()
            return
          }
          if (channel === 'enterprise-chat:navigation') {
            try { this.navigation = parseEnterpriseNavigation(report.navigation); this.notify(); this.notifyWorkspacePluginCatalog() }
            catch { this.note('[enterprise-chat] invalid_navigation_report') }
            return
          }
          if (channel === 'enterprise-chat:guest-open-work') {
            if (typeof report.prompt !== 'string' || typeof report.send !== 'boolean') return
            const prompt = report.prompt.trim().slice(0, 20000)
            if (!prompt) return
            const owner = this.owner
            if (owner && !owner.isDestroyed()) owner.webContents.send('enterprise-chat:open-work', { prompt, send: report.send })
            return
          }
          if (channel !== 'enterprise-chat:landing' || !/^\/workspace\/c\/[a-zA-Z0-9_-]+$/u.test(url.pathname) || typeof report.landing !== 'boolean') return
          this.landing = url.pathname === '/workspace/c/new' && report.landing
          this.notify()
        })
        const resetDeliveredState = () => {
          this.dialogViewport = undefined
          this.deliveredThemeScript = undefined
          this.deliveredLocale = undefined
        }
        view.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
          if (isMainFrame && !isInPlace && generation === this.generation && this.view === view) {
            this.navigatingMainFrame = true
            this.dismissRailHint()
            this.modalOpen = false
            this.workspaceDockPath = undefined
            resetDeliveredState()
            this.layout()
          }
        })
        view.webContents.on('did-navigate', (_event, _url) => {
          if (generation === this.generation && this.view === view) {
            this.navigatingMainFrame = false
            this.note(`[enterprise-chat] DEBUG did-navigate url=${_url}`)
            resetDeliveredState()
          }
        })
        view.webContents.on('dom-ready', () => {
          if (generation === this.generation && this.view === view) {
            this.navigatingMainFrame = false
            resetDeliveredState()
            if (this.state.phase === 'ready' && this.onWorkspace()) this.layout()
          }
        })
        view.webContents.on('did-fail-load', (_event, _code, _desc, _url, isMainFrame) => {
          if (isMainFrame && generation === this.generation && this.view === view) {
            this.navigatingMainFrame = false
            resetDeliveredState()
          }
        })
        view.webContents.on('did-navigate-in-page', (_event, _url, isMainFrame) => {
          if (isMainFrame && generation === this.generation && this.view === view) {
            this.navigatingMainFrame = false
            this.dismissRailHint()
            if (!this.onWorkspace()) {
              this.note(`[enterprise-chat] DEBUG did-navigate-in-page-left url=${_url}`)
              this.noteDocumentLeftWorkspace()
              return
            }
            this.modalOpen = false
            this.deliveredThemeScript = undefined
            view.webContents.send('enterprise-chat:sync-modal')
            this.landing = undefined
            if (this.workspaceDockPath !== new URL(this.view.webContents.getURL()).pathname) this.workspaceDockPath = undefined
            this.layout()
            if (this.state.phase === 'ready') this.applyTheme()
            this.deliveredLocale = undefined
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
          if (generation !== this.generation) return
          this.navigatingMainFrame = false
          resetDeliveredState()
          if (new URL(view.webContents.getURL()).pathname.startsWith('/workspace')) {
            // Host-owned module styles live in this document until the next full load replaces it.
            void view.webContents.insertCSS(`${MODULE_THEME_CSS}\n${chatLayoutCss(process.platform)}`).catch(() => this.note('[enterprise-chat] module_style_failed'))
            this.state = { phase: 'ready' }; this.layout(); this.notify()
          } else {
            this.noteDocumentLeftWorkspace()
          }
        })
        view.webContents.on('console-message', (_event, level, message, line, sourceId) => {
          if (generation !== this.generation || this.view !== view) return
          this.note(`[enterprise-chat] DEBUG console[${level}] ${message} (${sourceId}:${line})`)
        })
        this.isolated = isolated
        this.view = view
        this.owner.contentView.addChildView(view)
      }
      const view = this.view
      if (!view) throw new Error('Enterprise page unavailable.')
      stage = 'cookie'
      // Seed the cookie on the origin the view actually loads. With the local
      // web override that is the loopback dev server, which forwards the
      // session to the platform API.
      await view.webContents.session.cookies.set({ url: origin, name: credential.cookieName, value: credential.cookie, path: '/', httpOnly: true, secure: new URL(origin).protocol === 'https:', sameSite: 'lax', expirationDate: credential.expiresAt / 1000 })
      {
        const seeded = await view.webContents.session.cookies.get({ url: origin })
        this.note(`[enterprise-chat] DEBUG cookie-seed name=${credential.cookieName} len=${credential.cookie.length} origin=${origin} count=${seeded.length} ${seeded.map(c => `${c.name}:${String(c.value).slice(0, 8)}:${c.secure ? 's' : 'n'}:${c.sameSite}`).join(',')}`)
      }
      if (generation !== this.generation) return
      this.webCredential = credential
      stage = this.renewalMode ? 'renew' : 'load'
      const reloaded = !this.onWorkspace()
      if (reloaded) {
        this.offWorkspaceRecovery = this.renewalMode
        try {
          await loadWithin(view.webContents.loadURL(this.entryURL('/workspace/', origin)), DOCUMENT_LOAD_TIMEOUT_MS)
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
    try { return new URL(view.webContents.getURL()).pathname.startsWith('/workspace') }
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
      void this.connect()
    }, delayMs)
  }

  private failExchange(key: string, error: unknown, stage: ExchangeStage): void {
    this.clear()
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
    try { if (this.view && !this.view.webContents.isDestroyed()) this.note(`[enterprise-chat] DEBUG left_workspace url=${this.view.webContents.getURL()}`) } catch { /* debug only */ }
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

  private clear(): void {
    this.dismissRailHint()
    this.railTooltip.dispose()
    this.webCredential = undefined
    this.backdrop.clear()
    this.settingsView?.dispose()
    this.settingsView = undefined
    this.hostedApp.close()
    this.modalOpen = false
    this.navigatingMainFrame = false
    this.dialogViewport = undefined
    this.deliveredThemeScript = undefined
    this.deliveredLocale = undefined
    this.landing = undefined
    this.workspaceDockPath = undefined
    this.navigation = undefined
    this.workspacePluginCatalogDirty = false
    this.navigationRequest++
    this.workspaceArrival = undefined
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
    this.routes.clear()
    this.deletedConversations.clear()
    const view = this.view
    const isolated = this.isolated
    this.view = undefined
    this.isolated = undefined
    if (view) {
      if (this.owner && !this.owner.isDestroyed()) this.owner.contentView.removeChildView(view)
      if (!view.webContents.isDestroyed()) view.webContents.close()
    }
    if (isolated) {
      isolated.webRequest.onCompleted(null)
      void isolated.clearStorageData().then(() => isolated.closeAllConnections()).catch(() => this.note('[enterprise-chat] session_cleanup_failed'))
    }
    this.state = { phase: 'idle' }
  }

  dispose(): void {
    this.unsubscribe()
    this.removeHintListeners?.()
    this.clear()
  }
}
