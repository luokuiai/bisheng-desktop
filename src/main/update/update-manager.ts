import { CancellationToken } from 'builder-util-runtime'
import type { DesktopLocale } from '../../shared/desktop-locale'
import { encodePopupNotesMetadata } from '../../shared/update-release-notes'
import { join } from 'node:path'
import { ApplicationRollback, type ApplicationRollbackStatus } from './application-rollback'
import { isPrereleaseVersion, isVersion } from '../desktop-service/service'
import { app, BrowserWindow, ipcMain, net, powerMonitor, type IpcMainInvokeEvent } from 'electron'
import { readPackageUpdateConfig, readPackageUpdateSource } from './package-update-config'
import type { DesktopUpdateConfig } from './update-config'
import { enterpriseUpdateFeed } from './enterprise-feed'
import { MacUpdater } from './mac-updater'
import { WindowsUpdater } from './windows-updater'
import type { AvailableRelease, UpdateStatus } from '../../shared/contracts'
import {
  AUTO_INSTALL_ON_APP_QUIT,
  shouldCheckAfterResume,
  supportsAutoUpdates,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_STARTUP_DELAY_MS,
  UPDATE_STARTUP_JITTER_MS
} from './update-policy'
import {
  initialUpdateStatus,
  reduceUpdateStatus,
  normalizeReleaseNotes,
  type UpdateStateEvent
} from './update-state'
import {
  readSkippedVersion,
  shouldOfferUpdate,
  skippedVersionPath,
  writeSkippedVersion
} from './skipped-version'
import {
  archiveFeedUrl,
  compareVersions,
  fetchAvailableReleases,
  type VersionIndexRequest
} from './version-catalog'
import { UpdateHttpExecutor } from './http-executor'
import { setUpdateHttpExecutor } from './upstream-api'

let autoUpdater: MacUpdater | WindowsUpdater
let source: ReturnType<typeof readPackageUpdateSource> = 'disabled'
let account: EnterpriseUpdateAccount | undefined
let accountKey: string | undefined
let accountGeneration = 0
let selectedGeneration: number | undefined
let activeDownload: CancellationToken | undefined

interface EnterpriseUpdateState {
  connected: boolean
  base?: string
  connectionKey?: string
}

interface EnterpriseUpdateAccount {
  snapshot(): EnterpriseUpdateState
  subscribe(listener: (state: EnterpriseUpdateState) => void): () => void
}

/** The authenticated product broker owns this binding for its lifetime. */
export function bindEnterpriseUpdateAccount(next: EnterpriseUpdateAccount): () => void {
  account = next
  const onChange = (state: EnterpriseUpdateState): void => {
    const key = state.connected && state.base && state.connectionKey
      ? JSON.stringify([state.base, state.connectionKey]) : undefined
    if (key === accountKey) return
    accountKey = key
    accountGeneration++
    if (source !== 'enterprise') return
    activeDownload?.cancel()
    selectedUpdateVersion = undefined
    transition({ type: 'reset' })
    if (key && !checkPromise && !downloading) void checkForUpdates(false, 'startup')
  }
  const unsubscribe = next.subscribe(onChange)
  onChange(next.snapshot())
  return () => {
    unsubscribe()
    if (account === next) {
      account = undefined
      onChange({ connected: false })
    }
  }
}

function isCurrentUpdate(generation = selectedGeneration): boolean {
  return source === 'packaged' || (source === 'enterprise' && !!accountKey && generation === accountGeneration)
}

function updateFeed(): string {
  if (source === 'packaged') return readPackageUpdateConfig(app.getAppPath()).updatesBaseUrl
  const state = account?.snapshot()
  if (source !== 'enterprise' || !state?.connected || !accountKey) throw new Error('Connect to the enterprise service before checking for updates.')
  return enterpriseUpdateFeed(state.base)
}

// Default-session Chromium fetch follows that session's proxy configuration.
const requestVersionIndex: VersionIndexRequest = (url, init) => net.fetch(url, init)

function fetchDesktopReleases(): Promise<AvailableRelease[]> {
  if (source !== 'packaged') return Promise.resolve([])
  return fetchAvailableReleases(app.getVersion(), requestVersionIndex, readPackageUpdateConfig(app.getAppPath()))
}

let status = initialUpdateStatus(app.getVersion())
let prepareToInstall: (() => Promise<void>) | undefined
let installFailed: (() => Promise<void>) | undefined
let canCheckAutomatically: (() => boolean) | undefined
let startupTimer: NodeJS.Timeout | undefined
let intervalTimer: NodeJS.Timeout | undefined
let checkPromise: Promise<unknown> | undefined
let lastCheckedAt = 0
let installing = false
let downloading = false
let started = false
let handlersRegistered = false
let updateLocale: (() => DesktopLocale) | undefined
let skippedVersion: string | undefined
let skipLoaded = false
let manualCheck = false
let manualCheckRequested = false
let presentationId = 0
let pendingDowngrade = false
let selectedUpdateVersion: string | undefined
let checkingFeed = false
let rollbackLedger: ApplicationRollback | undefined
let rollbackPromise: Promise<UpdateStatus> | undefined
let rollbackTarget: string | undefined
const ROLLBACK_OWNER = Symbol('application-rollback')
let rollbackOwnsUpdater = false
let rollbackCompatibility: ((targetVersion: string) => Promise<{ compatible: boolean; reason?: string }>) | undefined

function applicationRollback(): ApplicationRollback {
  return rollbackLedger ??= new ApplicationRollback(join(app.getPath('userData'), 'application-rollback.json'), {
    version: app.getVersion(), platform: process.platform, arch: process.arch, packaged: app.isPackaged
  })
}

export async function getApplicationRollbackStatus(): Promise<ApplicationRollbackStatus> {
  try {
    const result = await applicationRollback().status()
    if (!result.available || !result.targetVersion) return result
    if (!rollbackCompatibility) return { ...result, available: false, reason: 'data-compatibility-unverified' }
    const compatibility = await rollbackCompatibility(result.targetVersion)
    if (!compatibility.compatible) return { ...result, available: false, reason: compatibility.reason ?? 'data-compatibility-unverified' }
    const releases = await fetchDesktopReleases()
    if (!releases.some(release => release.version === result.targetVersion)) {
      return { ...result, available: false, reason: 'previous-version-archive-unavailable' }
    }
    return result
  } catch (error) {
    return { available: false, reason: errorMessage(error) }
  }
}

/** No renderer-supplied version: recovery can only return to the actual prior installation. */
export async function rollbackApplication(): Promise<UpdateStatus> {
  if (rollbackPromise) return rollbackPromise
  rollbackPromise = (async () => {
    const available = await getApplicationRollbackStatus()
    if (!available.available) throw new Error(available.reason ?? 'rollback-unavailable')
    if (checkPromise || downloading || installing || ['checking', 'downloading', 'downloaded'].includes(status.phase)) {
      throw new Error('updater-busy')
    }
    try {
      rollbackOwnsUpdater = true
      rollbackTarget = await applicationRollback().begin()
      const result = await installSpecificVersionOwned(rollbackTarget, ROLLBACK_OWNER)
      if (result.phase !== 'downloaded' || result.availableVersion !== rollbackTarget) {
        throw new Error(result.message ?? 'rollback-download-failed')
      }
      const requested = await installDownloadedUpdateOwned(ROLLBACK_OWNER)
      if (!requested) throw new Error(status.message ?? 'rollback-install-not-requested')
      if (status.phase === 'error') throw new Error(status.message ?? 'rollback-install-failed')
      return getUpdateStatus()
    } catch (error) {
      try { await applicationRollback().fail(errorMessage(error)) }
      catch (journalError) {
        throw new Error(`${errorMessage(error)}; rollback journal write failed: ${errorMessage(journalError)}`)
      }
      throw error
    } finally {
      rollbackTarget = undefined
      rollbackOwnsUpdater = false
    }
  })()
  try { return await rollbackPromise } finally { rollbackPromise = undefined }
}

export function getUpdateStatus(): UpdateStatus {
  return { ...status, locale: updateLocale?.() }
}

export function registerUpdateHandlers(options: { locale?: () => DesktopLocale; assertTrusted: (event: IpcMainInvokeEvent) => void }): void {
  updateLocale = options.locale ?? updateLocale
  if (handlersRegistered) return
  handlersRegistered = true
  function handle<T extends unknown[]>(channel: string, callback: (...args: T) => unknown): void {
    ipcMain.handle(channel, (event, ...args: T) => {
      options.assertTrusted(event)
      return callback(...args)
    })
  }
  handle('updates:status', getUpdateStatus)
  handle('updates:check', () => checkForUpdates(true))
  handle('updates:install', installDownloadedUpdate)
  handle('updates:skip', skipUpdate)
  handle('updates:download', downloadAvailableUpdate)
  handle('updates:list-versions', fetchDesktopReleases)
  handle('updates:install-version', installSpecificVersion)
}

function skipFile(): string {
  return skippedVersionPath(app.getPath('userData'))
}

function currentSkippedVersion(): string | undefined {
  if (!skipLoaded) {
    skippedVersion = readSkippedVersion(skipFile())
    skipLoaded = true
  }
  return skippedVersion
}

/**
 * Stop offering one version. The banner goes away for good rather than until
 * the next launch, and a later release is a new question that still gets
 * asked. A manual check overrides this, which is how the user takes back a
 * version they skipped.
 */
export function skipUpdate(version: unknown): UpdateStatus {
  if (rollbackOwnsUpdater || installing) return getUpdateStatus()
  if (typeof version !== 'string' || !version) return getUpdateStatus()
  skippedVersion = version
  skipLoaded = true
  writeSkippedVersion(skipFile(), version)
  transition({ type: 'reset' })
  return getUpdateStatus()
}

export function startUpdateManager(options: {
  prepareToInstall: () => Promise<void>
  installFailed?: () => Promise<void>
  canCheckAutomatically?: () => boolean
  rollbackCompatibility?: (targetVersion: string) => Promise<{ compatible: boolean; reason?: string }>
}): void {
  prepareToInstall = options.prepareToInstall
  installFailed = options.installFailed
  canCheckAutomatically = options.canCheckAutomatically
  rollbackCompatibility = options.rollbackCompatibility
  if (started) return
  started = true

  if (!supportsUpdates()) {
    transition({
      type: 'unsupported',
      message: 'Updates are available in installed macOS and Windows builds.'
    })
    return
  }

  try {
    source = readPackageUpdateSource(app.getAppPath())
    if (source === 'disabled') return
    autoUpdater = process.platform === 'win32' ? new WindowsUpdater() : new MacUpdater()
    configureUpdater()
  } catch (error) {
    source = 'disabled'
    transition({ type: 'error', message: errorMessage(error) })
    return
  }
  startupTimer = setTimeout(
    () => void checkForUpdates(false, 'startup'),
    UPDATE_STARTUP_DELAY_MS + Math.random() * UPDATE_STARTUP_JITTER_MS
  )
  intervalTimer = setInterval(() => void checkForUpdates(), UPDATE_CHECK_INTERVAL_MS)
  powerMonitor.on('resume', checkAfterResume)
}

export async function checkForUpdates(manual = false, reason: UpdateStatus['source'] = manual ? 'manual' : 'runtime'): Promise<UpdateStatus> {
  if (rollbackOwnsUpdater || installing || (!manual && canCheckAutomatically?.() === false)) return getUpdateStatus()
  if (manual) status.presentationId = ++presentationId
  if (!supportsUpdates() || source === 'disabled') {
    transition(
      {
        type: 'unsupported',
        message: 'Update checks are only available in installed macOS and Windows builds.'
      },
      manual
    )
    return getUpdateStatus()
  }

  if (downloading || (!manual && source === 'enterprise' && !accountKey)) return getUpdateStatus()
  if (checkPromise) {
    if (manual) {
      manualCheckRequested = true
      transition({ type: 'present-manual' })
    }
    await checkPromise
    return getUpdateStatus()
  }
  if (['downloading', 'downloaded'].includes(status.phase) || (!manual && status.phase === 'available')) {
    if (manual) {
      manualCheck = true
      transition({ type: 'present-manual' })
    }
    return getUpdateStatus()
  }

  if (!manual && reason === 'startup') status.presentationId = ++presentationId
  transition({ type: 'check', manual, source: reason })
  manualCheck = manual
  manualCheckRequested = manual
  lastCheckedAt = Date.now()
  selectedUpdateVersion = undefined
  const generation = accountGeneration
  checkPromise = (async () => {
    try {
      const feed = updateFeed()
      selectedGeneration = generation
      checkingFeed = true
      autoUpdater.setFeedURL({ provider: 'generic', url: feed })
      autoUpdater.allowPrerelease = isPrereleaseVersion(app.getVersion())
      autoUpdater.allowDowngrade = false
      await autoUpdater.checkForUpdates()
    } catch (error) {
      // A synchronous metadata failure must release the lock after its promise is assigned.
      await Promise.resolve()
      if (source !== 'enterprise' || generation === accountGeneration) transition({ type: 'error', message: errorMessage(error) })
    } finally {
      checkingFeed = false
      checkPromise = undefined
      if (source === 'enterprise' && accountKey && generation !== accountGeneration) void checkForUpdates(false, 'startup')
    }
  })()
  await checkPromise

  return getUpdateStatus()
}

/**
 * Start the download the user just accepted. Consent and download are one
 * action — an update sits at `available` until it is taken.
 */
export async function downloadAvailableUpdate(): Promise<UpdateStatus> {
  return downloadAvailableUpdateOwned()
}

async function downloadAvailableUpdateOwned(owner?: symbol): Promise<UpdateStatus> {
  if ((rollbackOwnsUpdater && owner !== ROLLBACK_OWNER) || installing) return getUpdateStatus()
  if (status.phase !== 'available' || downloading) return getUpdateStatus()
  const expectedVersion = status.availableVersion
  const generation = selectedGeneration
  // A queued manual check can replace an automatic offer. Consent to A must
  // not download B; history installs already own this lock and cannot await it.
  if (checkPromise && !pendingDowngrade) await checkPromise
  if (generation !== selectedGeneration || !isCurrentUpdate(generation) || status.phase !== 'available' || status.availableVersion !== expectedVersion || downloading) {
    return getUpdateStatus()
  }
  const cancellation = new CancellationToken()
  activeDownload = cancellation
  downloading = true
  transition({ type: 'downloading' })

  try {
    await autoUpdater.downloadUpdate(cancellation)
    if (isCurrentUpdate(generation) && !pendingDowngrade) await installDownloadedUpdate()
  } catch (error) {
    if (isCurrentUpdate(generation)) transition({ type: 'error', message: errorMessage(error) })
  } finally {
    activeDownload = undefined
    downloading = false
    if (source === 'enterprise' && accountKey && generation !== accountGeneration) void checkForUpdates(false, 'startup')
  }

  return getUpdateStatus()
}

/**
 * Install a specific past release, downgrades included. The feed is pointed at
 * that version's archive directory for one check + download, then restored to
 * the stable channel. A successful install resumes normal `latest` auto-updates
 * — there is no version pinning.
 */
export async function installSpecificVersion(version: unknown): Promise<UpdateStatus> {
  return installSpecificVersionOwned(version)
}

async function installSpecificVersionOwned(version: unknown, owner?: symbol): Promise<UpdateStatus> {
  if ((rollbackOwnsUpdater && owner !== ROLLBACK_OWNER) || installing) return getUpdateStatus()
  if (!isVersion(version) || compareVersions(version, app.getVersion()) >= 0) return getUpdateStatus()
  if (!supportsUpdates() || source !== 'packaged') return getUpdateStatus()
  if (checkPromise || ['checking', 'downloading', 'downloaded'].includes(status.phase)) {
    return getUpdateStatus()
  }

  manualCheck = true
  status.presentationId = ++presentationId
  transition({ type: 'check', manual: true })
  lastCheckedAt = Date.now()
  checkPromise = (async () => {
    let config: Readonly<DesktopUpdateConfig> | undefined
    try {
      config = readPackageUpdateConfig(app.getAppPath())
      const releases = await fetchDesktopReleases()
      if (!releases.some(release => release.version === version)) {
        throw new Error('Selected version is not in the release history')
      }
      selectedUpdateVersion = version
      pendingDowngrade = true
      autoUpdater.setFeedURL({ provider: 'generic', url: archiveFeedUrl(version, config) })
      autoUpdater.allowDowngrade = true
      autoUpdater.allowPrerelease = isPrereleaseVersion(version)
      const result = await autoUpdater.checkForUpdates()
      if (result?.updateInfo.version !== version) throw new Error('Update archive does not match the selected version')
      if (status.phase === 'available' && status.availableVersion === version) {
        await downloadAvailableUpdateOwned(owner)
      } else if (status.phase !== 'downloading' && status.phase !== 'downloaded') {
        transition({ type: 'error', message: '在更新源未找到该版本' })
      }
    } catch (error) {
      await Promise.resolve()
      transition({ type: 'error', message: errorMessage(error) })
    } finally {
      checkPromise = undefined
      if (config) autoUpdater.setFeedURL({ provider: 'generic', url: config.updatesBaseUrl })
      autoUpdater.allowDowngrade = false
      pendingDowngrade = false
      autoUpdater.allowPrerelease = false
    }
  })()
  await checkPromise

  return getUpdateStatus()
}

export async function installDownloadedUpdate(): Promise<void> {
  await installDownloadedUpdateOwned()
}

async function installDownloadedUpdateOwned(owner?: symbol): Promise<boolean> {
  if (rollbackOwnsUpdater && owner !== ROLLBACK_OWNER) return false
  if (status.phase !== 'downloaded' || installing) return false
  const version = status.availableVersion
  if (!isCurrentUpdate() || !version || version !== selectedUpdateVersion || (rollbackTarget && version !== rollbackTarget)) {
    transition({ type: 'error', message: 'downloaded-version-mismatch' }, true)
    return false
  }
  const generation = selectedGeneration
  const isAuthorized = (): boolean => isCurrentUpdate(generation) && status.phase === 'downloaded' && status.availableVersion === version
  installing = true
  let prepareStarted = false

  try {
    // Persist all fallible journal work before stopping the runtime. The
    // installer state is not proof that the replacement application launched.
    if (rollbackTarget) await applicationRollback().markInstalling()
    else await applicationRollback().recordUpgrade(version)
    if (!prepareToInstall) throw new Error('updater-not-initialized')
    prepareStarted = true
    await prepareToInstall()
    if (!isAuthorized()) {
      throw new Error('downloaded-update-changed-during-install')
    }
    await autoUpdater.installDownloadedUpdate(isAuthorized)
    return true
  } catch (error) {
    let message = errorMessage(error)
    if (prepareStarted && installFailed) {
      try { await installFailed() }
      catch (recoveryError) {
        message += `; installation failure recovery failed: ${errorMessage(recoveryError)}`
      }
    }
    installing = false
    if (isCurrentUpdate(generation)) transition({ type: 'error', message }, true)
    return false
  }
}

export function stopUpdateManager(): void {
  if (startupTimer) clearTimeout(startupTimer)
  if (intervalTimer) clearInterval(intervalTimer)
  startupTimer = undefined
  intervalTimer = undefined
  if (started && source !== 'disabled' && app.isReady()) powerMonitor.removeListener('resume', checkAfterResume)
}

function configureUpdater(): void {
  setUpdateHttpExecutor(autoUpdater, new UpdateHttpExecutor(undefined, (authInfo, callback) => {
    autoUpdater.emit('login', authInfo, callback)
  }))
  // The download is ours to start: an update the user skipped should not be
  // fetched at all, and update-available is the only place that is known.
  autoUpdater.autoDownload = false
  // Reset here too: `installSpecificVersion` turns this on transiently, and its
  // `finally` may not run if the process is killed mid-flow.
  autoUpdater.allowDowngrade = false
  autoUpdater.autoInstallOnAppQuit = AUTO_INSTALL_ON_APP_QUIT
  autoUpdater.allowPrerelease = false
  autoUpdater.logger = {
    info: (...args: unknown[]) => console.info('[updater]', ...args),
    warn: (...args: unknown[]) => console.warn('[updater]', ...args),
    error: (...args: unknown[]) => console.error('[updater]', ...args),
    debug: (...args: unknown[]) => console.debug('[updater]', ...args)
  }

  autoUpdater.on('checking-for-update', () =>
    isCurrentUpdate() && transition({ type: 'check', manual: status.manual, source: status.source })
  )
  autoUpdater.on('update-available', (info) => {
    if (!isCurrentUpdate()) return
    // Feed metadata selects the version; archive/policy checks still require an exact match.
    if (checkingFeed && !selectedUpdateVersion && isVersion(info.version)) selectedUpdateVersion = info.version
    if (info.version !== selectedUpdateVersion) {
      transition({ type: 'error', message: 'Update archive does not match the selected version' })
      return
    }
    if (!shouldOfferUpdate(info.version, currentSkippedVersion(), manualCheck || manualCheckRequested)) {
      console.info('[updater] skipping', info.version, 'at the user’s request')
      transition({ type: 'reset' })
      return
    }
    // Offered, not fetched: nothing leaves the network until the user accepts
    // the update, which is the same click that starts the download.
    transition({ type: 'available', version: info.version, releaseNotes: encodePopupNotesMetadata(info) ?? normalizeReleaseNotes(info.releaseNotes) })
  })
  autoUpdater.on('download-progress', (progress: unknown) => {
    if (!downloading || status.phase !== 'downloading' || !isCurrentUpdate() ||
        !progress || typeof progress !== 'object' ||
        !('percent' in progress) || typeof progress.percent !== 'number' || !Number.isFinite(progress.percent)) return
    transition({ type: 'download-progress', percent: progress.percent })
  })
  autoUpdater.on('update-not-available', () => {
    if (isCurrentUpdate()) transition({ type: 'not-available' })
  })
  autoUpdater.on('update-downloaded', (info) => {
    if (!isCurrentUpdate()) return
    if (info.version !== selectedUpdateVersion) {
      transition({ type: 'error', message: 'Update archive does not match the selected version' })
      return
    }
    transition({ type: 'downloaded', version: info.version })
  })
  autoUpdater.on('error', (error) => {
    if (isCurrentUpdate()) transition({ type: 'error', message: errorMessage(error) })
  })
}

function transition(event: UpdateStateEvent, manualOverride?: boolean): void {
  status = reduceUpdateStatus(status, event)
  if (manualOverride !== undefined) {
    status.manual = manualOverride
    if (manualOverride) status.source = 'manual'
  }
  if (pendingDowngrade && event.type !== 'reset') status.downgrade = true

  console.info('[updater] status', status.phase, status.percent ?? '')
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('updates:status-changed', getUpdateStatus())
  }
}

function checkAfterResume(): void {
  if (shouldCheckAfterResume(lastCheckedAt)) void checkForUpdates()
}

function supportsUpdates(): boolean {
  return supportsAutoUpdates(app.isPackaged, process.platform)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
