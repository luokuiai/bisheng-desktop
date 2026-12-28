import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  ipc: new Map<string, (...args: unknown[]) => unknown>(),
  listeners: new Map<string, (...args: unknown[]) => void>(),
  userData: '',
  supported: true,
  createMacUpdater: vi.fn(),
  defaultUpdaterAccess: vi.fn(),
  quit: vi.fn(),
  updater: {
    autoDownload: true,
    allowDowngrade: true,
    allowPrerelease: true,
    autoInstallOnAppQuit: true,
    checkForUpdates: vi.fn(),
    setFeedURL: vi.fn(),
    downloadUpdate: vi.fn(),
    installDownloadedUpdate: vi.fn(),
    on: vi.fn()
  }
}))

vi.mock('electron-updater', () => ({ default: { get autoUpdater() { mocks.defaultUpdaterAccess(); return mocks.updater } } }))
vi.mock('../src/main/update/mac-updater', () => ({
  MacUpdater: class { constructor() { mocks.createMacUpdater(); return mocks.updater } }
}))
vi.mock('../src/main/update/windows-updater', () => ({
  WindowsUpdater: class { constructor() { return mocks.updater } }
}))
vi.mock('electron', () => ({
  app: {
    isPackaged: true,
    getVersion: () => '1.0.1',
    getPath: () => mocks.userData,
    getAppPath: () => mocks.userData,
    quit: mocks.quit,
    isReady: () => true
  },
  BrowserWindow: { getAllWindows: () => [] },
  powerMonitor: { on: vi.fn(), removeListener: vi.fn() },
  ipcMain: {
    handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
      mocks.ipc.set(channel, handler)
    })
  }
}))
vi.mock('../src/main/update/update-policy', async (importOriginal) => ({
  ...await importOriginal<object>(),
  supportsAutoUpdates: () => mocks.supported
}))

let manager: typeof import('../src/main/update/update-manager')
const originalPlatform = process.platform

function start() {
  manager.startUpdateManager({ prepareToInstall: async () => {} })
}
function emit(event: string, value?: unknown) {
  mocks.listeners.get(event)?.(value)
}

beforeEach(async () => {
  Object.defineProperty(process, 'platform', { value: 'win32' })
  vi.useFakeTimers()
  vi.resetModules()
  vi.resetAllMocks()
  mocks.ipc.clear()
  mocks.listeners.clear()
  mocks.supported = true
  mocks.userData = await mkdtemp(join(tmpdir(), 'bisheng-update-'))
  await writeFile(join(mocks.userData, 'package.json'), JSON.stringify({
    dshDesktopUpdateSource: 'packaged',
    dshDesktopUpdates: { updatesBaseUrl: 'https://updates.example/desktop/', strategy: 'feed' }
  }))
  mocks.updater.on.mockImplementation((event: string, listener: (...args: unknown[]) => void) => {
    mocks.listeners.set(event, listener)
  })
  mocks.updater.installDownloadedUpdate.mockResolvedValue(undefined)
  mocks.updater.checkForUpdates.mockImplementation(async () => {
    emit('checking-for-update')
    emit('update-not-available')
  })
  manager = await import('../src/main/update/update-manager')
})

afterEach(async () => {
  manager.stopUpdateManager()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  await rm(mocks.userData, { recursive: true, force: true })
  Object.defineProperty(process, 'platform', { value: originalPlatform })
})

it('checks the stable feed on manual request and reports the current version', async () => {
  start()
  manager.registerUpdateHandlers({ assertTrusted: () => {} })
  await mocks.ipc.get('updates:check')?.()
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledOnce()
  expect(manager.getUpdateStatus()).toMatchObject({ phase: 'up-to-date', manual: true })
  expect(mocks.updater).toMatchObject({
    autoDownload: false, allowDowngrade: false, allowPrerelease: false, autoInstallOnAppQuit: false
  })
})

it.each(['win32', 'darwin'])('uses the enterprise login URL on %s and follows a changed base', async platform => {
  Object.defineProperty(process, 'platform', { value: platform })
  await writeFile(join(mocks.userData, 'package.json'), JSON.stringify({ dshDesktopUpdateSource: 'enterprise' }))
  let state: { connected: boolean; base?: string; connectionKey?: string } = { connected: false }
  let listener: ((next: typeof state) => void) | undefined
  const unbind = manager.bindEnterpriseUpdateAccount({
    snapshot: () => state,
    subscribe(cb) { listener = cb; return () => { listener = undefined } }
  })
  start()
  await manager.checkForUpdates(true)
  expect(mocks.updater.checkForUpdates).not.toHaveBeenCalled()
  expect(manager.getUpdateStatus()).toMatchObject({ phase: 'error', manual: true })
  state = { connected: true, base: 'https://enterprise.example.com/platform', connectionKey: 'k1' }
  listener?.(state)
  await vi.advanceTimersByTimeAsync(0)
  expect(mocks.updater.setFeedURL).toHaveBeenLastCalledWith({ provider: 'generic', url: 'https://enterprise.example.com/gateway/desktop-updates/' })
  mocks.updater.checkForUpdates.mockImplementation(async () => emit('update-available', { version: '1.0.2' }))
  await manager.checkForUpdates(true)
  mocks.updater.checkForUpdates.mockResolvedValueOnce(undefined)
  state = { connected: true, base: 'https://another.example.com', connectionKey: 'k2' }
  listener?.(state)
  await manager.downloadAvailableUpdate()
  expect(mocks.updater.downloadUpdate).not.toHaveBeenCalled()
  await manager.checkForUpdates(true)
  expect(mocks.updater.setFeedURL).toHaveBeenLastCalledWith({ provider: 'generic', url: 'https://another.example.com/gateway/desktop-updates/' })
  await manager.downloadAvailableUpdate()
  expect(mocks.updater.downloadUpdate).toHaveBeenCalledOnce()
  unbind()
})

it('rejects an enterprise offer when the URL changes during the check', async () => {
  await writeFile(join(mocks.userData, 'package.json'), JSON.stringify({ dshDesktopUpdateSource: 'enterprise' }))
  let state = { connected: true, base: 'https://enterprise.example.com/', connectionKey: 'k1' }
  let listener: ((next: typeof state) => void) | undefined
  mocks.updater.checkForUpdates.mockResolvedValueOnce(undefined)
  const unbind = manager.bindEnterpriseUpdateAccount({
    snapshot: () => state,
    subscribe(cb) { listener = cb; return () => { listener = undefined } }
  })
  start()
  await vi.advanceTimersByTimeAsync(0)
  mocks.updater.checkForUpdates.mockImplementationOnce(async () => {
    state = { connected: true, base: 'https://another.example.com/', connectionKey: 'k2' }
    listener?.(state)
    emit('update-available', { version: '1.0.2' })
  })
  mocks.updater.checkForUpdates.mockResolvedValue(undefined)
  await manager.checkForUpdates(true)
  await manager.downloadAvailableUpdate()
  expect(mocks.updater.downloadUpdate).not.toHaveBeenCalled()
  unbind()
})

function enterpriseAccount(connected: boolean) {
  let state = { connected, base: 'https://enterprise.example.com/', connectionKey: 'k1' }
  type AccountState = typeof state
  let listener: ((state: AccountState) => void) | undefined
  const unsubscribe = vi.fn(() => { listener = undefined })
  return {
    snapshot: () => state,
    subscribe(callback: (state: AccountState) => void) { listener = callback; return unsubscribe },
    emit(connected: boolean) { state = { ...state, connected }; listener?.(state) },
    unsubscribe
  }
}

it.each(['win32', 'darwin'])('checks immediately when entering %s with a connected enterprise account', async platform => {
  Object.defineProperty(process, 'platform', { value: platform })
  await writeFile(join(mocks.userData, 'package.json'), JSON.stringify({ dshDesktopUpdateSource: 'enterprise' }))
  const account = enterpriseAccount(true)
  mocks.updater.checkForUpdates.mockImplementation(async () => emit('update-available', { version: '1.0.2' }))
  start()
  const unbind = manager.bindEnterpriseUpdateAccount(account)
  await vi.advanceTimersByTimeAsync(0)
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledOnce()
  expect(manager.getUpdateStatus()).toMatchObject({ phase: 'available', manual: false, source: 'startup', availableVersion: '1.0.2' })
  expect(mocks.updater.downloadUpdate).not.toHaveBeenCalled()
  account.emit(true)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledOnce()
  unbind()
})

it('waits for login, checks on connection, pauses background checks on logout and unsubscribes on stop', async () => {
  await writeFile(join(mocks.userData, 'package.json'), JSON.stringify({ dshDesktopUpdateSource: 'enterprise' }))
  const account = enterpriseAccount(false)
  start()
  const unbind = manager.bindEnterpriseUpdateAccount(account)
  await vi.advanceTimersByTimeAsync(6 * 60 * 60 * 1_000)
  expect(mocks.updater.checkForUpdates).not.toHaveBeenCalled()
  account.emit(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledOnce()
  account.emit(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledOnce()
  account.emit(false)
  await vi.advanceTimersByTimeAsync(6 * 60 * 60 * 1_000)
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledOnce()
  account.emit(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledTimes(2)
  unbind()
  expect(account.unsubscribe).toHaveBeenCalledOnce()
  account.emit(true)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledTimes(2)
})

it('rejects installation from a previously configured enterprise URL', async () => {
  await writeFile(join(mocks.userData, 'package.json'), JSON.stringify({ dshDesktopUpdateSource: 'enterprise' }))
  let state = { connected: true, base: 'https://enterprise.example.com/', connectionKey: 'k1' }
  let listener: ((next: typeof state) => void) | undefined
  mocks.updater.checkForUpdates.mockResolvedValueOnce(undefined)
  const unbind = manager.bindEnterpriseUpdateAccount({
    snapshot: () => state,
    subscribe(cb) { listener = cb; return () => { listener = undefined } }
  })
  manager.registerUpdateHandlers({ assertTrusted: () => {} })
  start()
  await vi.advanceTimersByTimeAsync(0)
  mocks.updater.checkForUpdates.mockImplementationOnce(async () => emit('update-available', { version: '1.0.2' }))
  mocks.updater.checkForUpdates.mockResolvedValue(undefined)
  mocks.updater.downloadUpdate.mockImplementationOnce(async () => {
    emit('update-downloaded', { version: '1.0.2' })
    state = { connected: true, base: 'https://another.example.com/', connectionKey: 'k2' }
    listener?.(state)
    return []
  })
  await manager.checkForUpdates(true)
  await manager.downloadAvailableUpdate()
  await mocks.ipc.get('updates:install')?.({})
  expect(mocks.updater.installDownloadedUpdate).not.toHaveBeenCalled()
  unbind()
})

it('checks again after reconnecting even when the previous login found an update', async () => {
  await writeFile(join(mocks.userData, 'package.json'), JSON.stringify({ dshDesktopUpdatesEnabled: true, dshDesktopUpdateSource: 'enterprise' }))
  const account = enterpriseAccount(true)
  mocks.updater.checkForUpdates.mockImplementation(async () => emit('update-available', { version: '1.0.2' }))
  start()
  const unbind = manager.bindEnterpriseUpdateAccount(account)
  await vi.advanceTimersByTimeAsync(0)
  const first = manager.getUpdateStatus().presentationId
  account.emit(false)
  account.emit(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledTimes(2)
  expect(manager.getUpdateStatus()).toMatchObject({ phase: 'available', manual: false, source: 'startup' })
  expect(manager.getUpdateStatus().presentationId).not.toBe(first)
  unbind()
})

it('gives repeated manual requests distinct presentation IDs, including a cached downloaded update', async () => {
  start()
  mocks.updater.checkForUpdates.mockImplementation(async () => emit('update-available', { version: '1.0.2' }))
  await manager.checkForUpdates(true)
  emit('update-downloaded', { version: '1.0.2' })
  const first = await manager.checkForUpdates(true)
  const second = await manager.checkForUpdates(true)
  expect(first.phase).toBe('downloaded')
  expect(second.phase).toBe('downloaded')
  expect(second.presentationId).not.toBe(first.presentationId)
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledOnce()
})

it('forwards real updater progress only for an active download and resets it on failure and retry', async () => {
  start()
  mocks.updater.checkForUpdates.mockImplementation(async () => emit('update-available', { version: '1.2.0' }))
  await manager.checkForUpdates(true)
  emit('download-progress', { percent: 12 })
  expect(manager.getUpdateStatus().downloadPercent).toBeUndefined()
  mocks.updater.downloadUpdate.mockImplementationOnce(async () => {
    expect(manager.getUpdateStatus().downloadPercent).toBeUndefined()
    emit('download-progress', { percent: 42.5 })
    expect(manager.getUpdateStatus()).toMatchObject({ phase: 'downloading', downloadPercent: 42.5 })
    for (const invalid of [null, {}, { percent: '80' }, { percent: Infinity }, { percent: NaN }]) emit('download-progress', invalid)
    expect(manager.getUpdateStatus().downloadPercent).toBe(42.5)
    throw new Error('Disconnected')
  })
  await manager.downloadAvailableUpdate()
  expect(manager.getUpdateStatus()).toMatchObject({ phase: 'error' })
  expect(manager.getUpdateStatus().downloadPercent).toBeUndefined()
  await manager.checkForUpdates(true)
  mocks.updater.downloadUpdate.mockImplementationOnce(async () => {
    expect(manager.getUpdateStatus().downloadPercent).toBeUndefined()
    emit('download-progress', { percent: 100 })
    expect(manager.getUpdateStatus().downloadPercent).toBe(100)
    emit('update-downloaded', { version: '1.2.0' })
  })
  await manager.downloadAvailableUpdate()
  emit('download-progress', { percent: 10 })
  expect(manager.getUpdateStatus()).toMatchObject({ phase: 'downloaded', downloadPercent: 100 })
})

it('checks automatically on startup and at the periodic interval', async () => {
  start()
  start()
  await vi.advanceTimersByTimeAsync(30_000)
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledOnce()
  expect(manager.getUpdateStatus().manual).toBe(false)
  await vi.advanceTimersByTimeAsync(6 * 60 * 60 * 1_000)
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledTimes(2)
})

it('does not check or configure the updater when a Dev build has not started the manager', async () => {
  await manager.checkForUpdates(true)
  expect(manager.getUpdateStatus().phase).toBe('unsupported')
  expect(mocks.updater.on).not.toHaveBeenCalled()
  expect(mocks.updater.checkForUpdates).not.toHaveBeenCalled()
})

it('keeps unsupported platforms and unpackaged builds disabled', async () => {
  mocks.supported = false
  start()
  await manager.checkForUpdates(true)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(manager.getUpdateStatus().phase).not.toBe('checking')
  expect(mocks.updater.checkForUpdates).not.toHaveBeenCalled()
})

it.each(['win32', 'darwin'])('does not initialize or check updates on %s when the packaged feed is disabled', async platform => {
  Object.defineProperty(process, 'platform', { value: platform })
  await writeFile(join(mocks.userData, 'package.json'), JSON.stringify({ dshDesktopUpdatesEnabled: false }))
  start()
  manager.registerUpdateHandlers({ assertTrusted: () => {} })
  await mocks.ipc.get('updates:check')?.()
  await vi.advanceTimersByTimeAsync(7 * 60 * 60 * 1_000)
  expect(manager.getUpdateStatus().phase).toBe('unsupported')
  expect(vi.getTimerCount()).toBe(0)
  expect(mocks.defaultUpdaterAccess).not.toHaveBeenCalled()
  expect(mocks.createMacUpdater).not.toHaveBeenCalled()
  expect(mocks.updater.on).not.toHaveBeenCalled()
  expect(mocks.updater.checkForUpdates).not.toHaveBeenCalled()
  await manager.downloadAvailableUpdate()
  expect(mocks.updater.downloadUpdate).not.toHaveBeenCalled()
  expect(mocks.updater.installDownloadedUpdate).not.toHaveBeenCalled()
})

it('keeps packages without an explicit update policy disabled', async () => {
  await writeFile(join(mocks.userData, 'package.json'), '{}')
  start()
  await manager.checkForUpdates(true)
  expect(manager.getUpdateStatus().phase).toBe('unsupported')
  expect(mocks.defaultUpdaterAccess).not.toHaveBeenCalled()
  expect(mocks.updater.checkForUpdates).not.toHaveBeenCalled()
})

it('does not allow the download action without trusted sender validation', () => {
  manager.registerUpdateHandlers({
    assertTrusted: () => { throw new Error('Untrusted update sender') }
  })
  expect(() => mocks.ipc.get('updates:download')?.({})).toThrow('Untrusted update sender')
  expect(mocks.updater.downloadUpdate).not.toHaveBeenCalled()
})

it('does not open a changed offer while an earlier consent waits for a manual check', async () => {
  start()
  mocks.updater.checkForUpdates.mockImplementation(async () => emit('update-available', { version: '1.0.2' }))
  await manager.checkForUpdates(true)
  let finishCheck: (() => void) | undefined
  mocks.updater.checkForUpdates.mockImplementationOnce(() => {
    emit('update-available', { version: '1.0.2' })
    return new Promise<void>(resolve => { finishCheck = resolve })
  })
  const checking = manager.checkForUpdates(true)
  await Promise.resolve()
  const opening = manager.downloadAvailableUpdate()
  emit('update-available', { version: '1.0.3' })
  finishCheck?.()
  await checking
  await opening
  expect(mocks.updater.downloadUpdate).not.toHaveBeenCalled()
})

it('preserves a failed check and allows a manual retry', async () => {
  start()
  mocks.updater.checkForUpdates.mockRejectedValueOnce(new Error('metadata request failed'))
  await manager.checkForUpdates(true)
  expect(manager.getUpdateStatus()).toMatchObject({ phase: 'error', message: 'metadata request failed' })
  await manager.checkForUpdates(true)
  expect(manager.getUpdateStatus().phase).toBe('up-to-date')
})

it.each(['win32', 'darwin'])('downloads on %s after a trusted click and only installs a staged update', async platform => {
  Object.defineProperty(process, 'platform', { value: platform })
  const sender = {}
  manager.registerUpdateHandlers({ assertTrusted: event => {
    if (event !== sender) throw new Error('Untrusted update sender')
  } })
  start()
  mocks.updater.checkForUpdates.mockImplementation(async () => emit('update-available', { version: '1.0.2' }))
  await manager.checkForUpdates(true)
  expect(mocks.createMacUpdater).toHaveBeenCalledTimes(platform === 'darwin' ? 1 : 0)
  expect(mocks.updater.downloadUpdate).not.toHaveBeenCalled()
  const action = mocks.ipc.get('updates:download')
  const install = mocks.ipc.get('updates:install')
  expect(install).toBeDefined()
  expect(() => action?.({})).toThrow('Untrusted update sender')
  await install?.(sender)
  expect(mocks.updater.installDownloadedUpdate).not.toHaveBeenCalled()
  let finish: (() => void) | undefined
  mocks.updater.downloadUpdate.mockImplementationOnce(() => new Promise<void>(resolve => {
    finish = () => { emit('update-downloaded', { version: '1.0.2' }); resolve() }
  }))
  mocks.updater.installDownloadedUpdate.mockRejectedValueOnce(new Error('Installation path is not writable'))
  const download = action?.(sender)
  emit('download-progress', { percent: 10 })
  expect(manager.getUpdateStatus()).toMatchObject({ phase: 'downloading', availableVersion: '1.0.2' })
  await install?.(sender)
  expect(mocks.updater.installDownloadedUpdate).not.toHaveBeenCalled()
  await action?.(sender)
  await manager.checkForUpdates(true)
  expect(mocks.updater.downloadUpdate).toHaveBeenCalledOnce()
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledOnce()
  finish?.()
  await download
  expect(manager.getUpdateStatus()).toMatchObject({ phase: 'error', message: 'Installation path is not writable' })
  expect(mocks.updater.installDownloadedUpdate).toHaveBeenCalledTimes(1)
  await manager.checkForUpdates(true)
  await action?.(sender)
  expect(mocks.updater.autoInstallOnAppQuit).toBe(false)
  expect(mocks.quit).not.toHaveBeenCalled()
  expect(() => install?.({})).toThrow('Untrusted update sender')
  expect(mocks.quit).not.toHaveBeenCalled()
})

it.each(['win32', 'darwin'])('reports download failures on %s and supports retry after checking', async platform => {
  Object.defineProperty(process, 'platform', { value: platform })
  start()
  mocks.updater.checkForUpdates.mockImplementation(async () => emit('update-available', { version: '1.0.2' }))
  await manager.checkForUpdates()
  mocks.updater.downloadUpdate.mockImplementationOnce(async () => {
    const error = new Error('Package hash mismatch')
    emit('error', error)
    throw error
  })
  await manager.downloadAvailableUpdate()
  expect(manager.getUpdateStatus()).toMatchObject({ phase: 'error', message: 'Package hash mismatch' })
  await manager.checkForUpdates(true)
  mocks.updater.downloadUpdate.mockImplementationOnce(async () => {
    emit('update-downloaded', { version: '1.0.2' })
    return ['installer.exe']
  })
  await manager.downloadAvailableUpdate()
  expect(manager.getUpdateStatus().phase).toBe('downloaded')
  expect(mocks.quit).not.toHaveBeenCalled()
})

it('honors a skipped version in the background and offers it again on manual request', async () => {
  start()
  manager.skipUpdate('1.0.2')
  mocks.updater.checkForUpdates.mockImplementation(async () => emit('update-available', { version: '1.0.2' }))
  await manager.checkForUpdates()
  expect(manager.getUpdateStatus().phase).toBe('idle')
  await manager.checkForUpdates(true)
  expect(manager.getUpdateStatus().phase).toBe('available')
})
