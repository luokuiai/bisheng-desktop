import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { CancellationToken } from 'builder-util-runtime'
import { expect, it, vi } from 'vitest'
import type { AppAdapter } from 'electron-updater/out/AppAdapter'
import type { DownloadUpdateOptions } from 'electron-updater/out/AppUpdater'
import type { ResolvedUpdateFileInfo } from 'electron-updater'
import { ElectronHttpExecutor } from 'electron-updater/out/electronHttpExecutor'
import { GenericProvider } from 'electron-updater/out/providers/GenericProvider'
import { DownloadedUpdateHelper } from 'electron-updater/out/DownloadedUpdateHelper'
import { NsisUpdater } from 'electron-updater/out/NsisUpdater'
import { WindowsUpdater } from '../src/main/update/windows-updater'

type RequestListener = (details: { url: string }, callback: (result: { cancel: boolean }) => void) => void

const mocks = vi.hoisted(() => ({
  onBeforeRequest: vi.fn<(listener: RequestListener) => void>(),
  closeAllConnections: vi.fn(async () => {}),
  download: vi.fn(async (_options: DownloadUpdateOptions) => ['installer.exe']),
  once: vi.fn(),
  quit: vi.fn(),
  install: vi.fn()
}))

vi.mock('electron', () => ({ app: { once: mocks.once, quit: mocks.quit } }))
vi.mock('electron-updater', () => ({
  default: {
    NsisUpdater: class {
      httpExecutor = { download: vi.fn() }
      netSession = { webRequest: { onBeforeRequest: mocks.onBeforeRequest }, closeAllConnections: mocks.closeAllConnections }
      install = mocks.install
      doDownloadUpdate(options: DownloadUpdateOptions) {
        return mocks.download(options)
      }
    }
  }
}))

class TestUpdater extends WindowsUpdater {
  download(options: DownloadUpdateOptions): Promise<string[]> {
    return super.doDownloadUpdate(options)
  }

  async acceptInstaller(cache: string, installer: string, sha512: string): Promise<void> {
    const file = { url: 'installer.exe', sha512 }
    this.downloadedUpdateHelper = new DownloadedUpdateHelper(cache)
    await this.downloadedUpdateHelper.setDownloadedFile(
      installer, null, { version: '1.2.4', files: [file], path: file.url, sha512, releaseDate: '' },
      { url: new URL(`https://updates.example.com/${file.url}`), info: file }, file.url, false
    )
  }

  protected override get installerPath(): string | null {
    return this.downloadedUpdateHelper?.file ?? null
  }
}

it('rejects insecure requests and redirect destinations on the updater session', () => {
  const updater = new TestUpdater()
  expect(updater.disableWebInstaller).toBe(true)
  const listener = mocks.onBeforeRequest.mock.lastCall?.[0]
  expect(listener).toBeDefined()
  const decide = vi.fn()
  listener?.({ url: 'https://updates.example.com/latest.yml' }, decide)
  listener?.({ url: 'http://updates.example.com/latest.yml' }, decide)
  expect(decide.mock.calls).toEqual([[{ cancel: false }], [{ cancel: true }]])
})

it('hands only a full HTTPS x64 installer with a SHA-512 digest to NSIS download', async () => {
  const digest = createHash('sha512').update('fixture').digest('base64')
  const file: ResolvedUpdateFileInfo = {
    url: new URL('https://updates.example.com/tantan-ai-windows-x64-setup.exe'),
    info: { url: 'tantan-ai-windows-x64-setup.exe', sha512: digest }
  }
  const updater = new TestUpdater()
  const provider = new GenericProvider({ provider: 'generic', url: 'https://updates.example.com/' }, updater, {
    executor: new ElectronHttpExecutor(),
    isUseMultipleRangeRequest: false,
    platform: 'win32'
  })
  const resolveFiles = vi.spyOn(provider, 'resolveFiles')
  const options: DownloadUpdateOptions = {
    updateInfoAndProvider: { provider, info: { version: '1.2.3', files: [file.info], path: file.info.url, sha512: digest, releaseDate: '' } },
    requestHeaders: {},
    cancellationToken: new CancellationToken()
  }
  mocks.download.mockClear()
  for (const files of [
    [],
    [file, file],
    [{ ...file, info: { ...file.info, sha512: '' } }],
    [{ ...file, info: { ...file.info, size: 0 } }],
    [{ ...file, url: new URL('http://updates.example.com/tantan-ai-windows-x64-setup.exe') }],
    [{ ...file, url: new URL('https://user@updates.example.com/tantan-ai-windows-x64-setup.exe') }]
  ]) {
    resolveFiles.mockReturnValueOnce(files)
    await expect(updater.download(options)).rejects.toThrow('HTTPS x64 installer')
  }
  expect(mocks.download).not.toHaveBeenCalled()
  await expect(updater.download(options)).resolves.toEqual(['installer.exe'])
  expect(mocks.download).toHaveBeenCalledExactlyOnceWith(options)
  mocks.download.mockClear()
  mocks.closeAllConnections.mockClear()
  mocks.download.mockRejectedValueOnce(new Error('net::ERR_HTTP2_PROTOCOL_ERROR'))
  await expect(updater.download(options)).resolves.toEqual(['installer.exe'])
  expect(mocks.closeAllConnections).toHaveBeenCalledOnce()
  expect(mocks.download).toHaveBeenCalledTimes(2)
  expect(mocks.download).toHaveBeenLastCalledWith({ ...options, disableDifferentialDownload: true })
})

it.each([0, 1])('arms a silent restart only after verification and only runs on a clean exit (%i)', async exitCode => {
  vi.clearAllMocks()
  const cache = await mkdtemp(join(tmpdir(), 'windows-update-'))
  const installer = join(cache, 'installer.exe')
  const updater = new TestUpdater()
  try {
    await expect(updater.installDownloadedUpdate(() => true)).rejects.toThrow('No downloaded')
    await updater.acceptInstaller(cache, installer, createHash('sha512').update('verified installer').digest('base64'))
    await writeFile(installer, 'changed installer')
    await expect(updater.installDownloadedUpdate(() => true)).rejects.toThrow('SHA-512 verification')
    expect(mocks.once).not.toHaveBeenCalled()
    expect(mocks.quit).not.toHaveBeenCalled()
    await writeFile(installer, 'verified installer')
    await updater.installDownloadedUpdate(() => true)
    expect(mocks.once).toHaveBeenCalledExactlyOnceWith('quit', expect.any(Function))
    expect(mocks.quit).toHaveBeenCalledOnce()
    expect(mocks.install).not.toHaveBeenCalled()
    mocks.once.mock.calls[0]?.[1]({}, exitCode)
    if (exitCode === 0) expect(mocks.install).toHaveBeenCalledExactlyOnceWith(true, true)
    else expect(mocks.install).not.toHaveBeenCalled()
  } finally {
    await rm(cache, { recursive: true, force: true })
  }
})

it('does not install on clean quit after the enterprise offer is revoked', async () => {
  vi.clearAllMocks()
  const cache = await mkdtemp(join(tmpdir(), 'windows-update-revoked-'))
  const installer = join(cache, 'installer.exe')
  const updater = new TestUpdater()
  try {
    await writeFile(installer, 'verified installer')
    const digest = createHash('sha512').update('verified installer').digest('base64')
    await updater.acceptInstaller(cache, installer, digest)
    let authorized = true
    await updater.installDownloadedUpdate(() => authorized)
    authorized = false
    mocks.once.mock.calls[0]?.[1]({}, 0)
    expect(mocks.quit).toHaveBeenCalledOnce()
    expect(mocks.install).not.toHaveBeenCalled()
  } finally {
    await rm(cache, { recursive: true, force: true })
  }
})

it('uses the pinned NSIS updater to pass silent and relaunch flags to the installer', async () => {
  const spawn = vi.fn<(command: string, args?: string[]) => void>()
  const cache = tmpdir()
  const installer = join(cache, 'installer.exe')
  const adapter: AppAdapter = {
    version: '1.2.3', name: 'test', isPackaged: true,
    appUpdateConfigPath: join(cache, 'app-update.yml'), userDataPath: cache, baseCachePath: cache,
    whenReady: async () => {}, quit: vi.fn(), relaunch: vi.fn(), onQuit: vi.fn()
  }
  class NativeUpdater extends NsisUpdater {
    async acceptVerifiedInstaller(): Promise<void> {
      const file = { url: 'installer.exe', sha512: createHash('sha512').update('fixture').digest('base64') }
      this.downloadedUpdateHelper = new DownloadedUpdateHelper(cache)
      await this.downloadedUpdateHelper.setDownloadedFile(
        installer, null, { version: '1.2.4', files: [file], path: file.url, sha512: file.sha512, releaseDate: '' },
        { url: new URL(`https://updates.example.com/${file.url}`), info: file }, file.url, false
      )
    }

    protected override spawnLog(command: string, args?: string[]): Promise<boolean> {
      spawn(command, args)
      return Promise.resolve(true)
    }
  }
  const updater = new NativeUpdater(null, adapter)
  updater.logger = null
  await updater.acceptVerifiedInstaller()
  expect(updater.install(true, true)).toBe(true)
  expect(spawn).toHaveBeenCalledExactlyOnceWith(installer, ['--updated', '/S', '--force-run'])
})
