import { createHash } from 'node:crypto'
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
  download: vi.fn(async (_options: DownloadUpdateOptions) => ['installer.exe'])
}))

vi.mock('electron-updater', () => ({
  default: {
    NsisUpdater: class {
      netSession = { webRequest: { onBeforeRequest: mocks.onBeforeRequest } }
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
    url: new URL('https://updates.example.com/luokui-ai-windows-x64-setup.exe'),
    info: { url: 'luokui-ai-windows-x64-setup.exe', sha512: digest }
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
    [{ ...file, url: new URL('http://updates.example.com/luokui-ai-windows-x64-setup.exe') }],
    [{ ...file, url: new URL('https://user@updates.example.com/luokui-ai-windows-x64-setup.exe') }]
  ]) {
    resolveFiles.mockReturnValueOnce(files)
    await expect(updater.download(options)).rejects.toThrow('HTTPS x64 installer')
  }
  expect(mocks.download).not.toHaveBeenCalled()
  await expect(updater.download(options)).resolves.toEqual(['installer.exe'])
  expect(mocks.download).toHaveBeenCalledExactlyOnceWith(options)
})

it.each([0, 1])('runs the verified NSIS package silently only on a clean exit (%i)', async exitCode => {
  let onQuit: ((code: number) => void) | undefined
  const spawn = vi.fn<(command: string, args?: string[]) => void>()
  const cache = tmpdir()
  const installer = join(cache, 'installer.exe')
  const adapter: AppAdapter = {
    version: '1.2.3', name: 'test', isPackaged: true,
    appUpdateConfigPath: join(cache, 'app-update.yml'), userDataPath: cache, baseCachePath: cache,
    whenReady: async () => {}, quit: vi.fn(), relaunch: vi.fn(), onQuit: handler => { onQuit = handler }
  }
  class NativeUpdater extends NsisUpdater {
    async acceptVerifiedInstaller(): Promise<void> {
      const file = { url: 'installer.exe', sha512: createHash('sha512').update('fixture').digest('base64') }
      this.downloadedUpdateHelper = new DownloadedUpdateHelper(cache)
      await this.downloadedUpdateHelper.setDownloadedFile(
        installer, null, { version: '1.2.4', files: [file], path: file.url, sha512: file.sha512, releaseDate: '' },
        { url: new URL(`https://updates.example.com/${file.url}`), info: file }, file.url, false
      )
      this.addQuitHandler()
    }

    protected override spawnLog(command: string, args?: string[]): Promise<boolean> {
      spawn(command, args)
      return Promise.resolve(true)
    }
  }
  const updater = new NativeUpdater(null, adapter)
  updater.logger = null
  updater.autoInstallOnAppQuit = true
  await updater.acceptVerifiedInstaller()
  expect(onQuit).toBeDefined()
  expect(spawn).not.toHaveBeenCalled()
  onQuit?.(exitCode)
  if (exitCode === 0) expect(spawn).toHaveBeenCalledExactlyOnceWith(installer, ['--updated', '/S'])
  else expect(spawn).not.toHaveBeenCalled()
})
