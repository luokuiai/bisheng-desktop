import { createHash } from 'node:crypto'
import { CancellationToken } from 'builder-util-runtime'
import type { ResolvedUpdateFileInfo } from 'electron-updater'
import type { DownloadExecutorTask, DownloadUpdateOptions } from 'electron-updater/out/AppUpdater'
import { ElectronHttpExecutor } from 'electron-updater/out/electronHttpExecutor'
import { GenericProvider } from 'electron-updater/out/providers/GenericProvider'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MacUpdater } from '../src/main/update/mac-updater'

type RequestListener = (details: { url: string }, callback: (result: { cancel: boolean }) => void) => void

const mocks = vi.hoisted(() => ({
  rosetta: false,
  onBeforeRequest: vi.fn<(listener: RequestListener) => void>(),
  closeAllConnections: vi.fn(async () => {}),
  download: vi.fn(async (_task: DownloadExecutorTask) => ['update.dmg']),
  quit: vi.fn(),
  prepare: vi.fn(),
  launch: vi.fn()
}))

vi.mock('electron', () => ({
  app: {
    get runningUnderARM64Translation() { return mocks.rosetta },
    getVersion: () => '1.2.2',
    getPath: () => '/logs',
    quit: mocks.quit
  }
}))
vi.mock('electron-updater', () => ({
  default: {
    AppUpdater: class {
      netSession = { webRequest: { onBeforeRequest: mocks.onBeforeRequest }, closeAllConnections: mocks.closeAllConnections }
      executeDownload(task: DownloadExecutorTask) {
        return mocks.download(task)
      }
      dispatchUpdateDownloaded() {}
    }
  }
}))
vi.mock('../src/main/update/mac-update-installer', () => ({
  prepareMacUpdate: mocks.prepare,
  launchMacUpdateInstaller: mocks.launch
}))

class TestUpdater extends MacUpdater {
  download(options: DownloadUpdateOptions): Promise<string[]> {
    return super.doDownloadUpdate(options)
  }
}

const originalArchitecture = process.arch
const digest = createHash('sha512').update('fixture').digest('base64')
const files = ['arm64', 'x64'].flatMap(architecture => ['dmg', 'zip'].map(extension => {
  const name = `luokui-ai-mac-${architecture}.${extension}`
  return {
    url: new URL(`https://updates.example.test/${name}`),
    info: { url: name, sha512: digest, size: 120 }
  }
}))

function fixture(offeredFiles: ResolvedUpdateFileInfo[] = files) {
  const updater = new TestUpdater()
  const provider = new GenericProvider({ provider: 'generic', url: 'https://updates.example.test/' }, updater, {
    executor: new ElectronHttpExecutor(),
    isUseMultipleRangeRequest: false,
    platform: 'darwin'
  })
  vi.spyOn(provider, 'resolveFiles').mockReturnValue(offeredFiles)
  const options: DownloadUpdateOptions = {
    updateInfoAndProvider: { provider, info: { version: '1.2.3', files: [], path: '', sha512: digest, releaseDate: '' } },
    requestHeaders: {},
    cancellationToken: new CancellationToken()
  }
  return { updater, options }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.download.mockImplementation(async task => {
    await task.done?.({
      ...task.downloadUpdateOptions.updateInfoAndProvider.info,
      downloadedFile: '/cache/update.dmg'
    })
    return ['/cache/update.dmg']
  })
  mocks.rosetta = false
  Object.defineProperty(process, 'arch', { value: 'x64' })
})

afterEach(() => {
  Object.defineProperty(process, 'arch', { value: originalArchitecture })
})

it('requires HTTPS for manifest and package requests on the updater session', () => {
  new TestUpdater()
  const listener = mocks.onBeforeRequest.mock.lastCall?.[0]
  expect(listener).toBeDefined()
  const decide = vi.fn()
  listener?.({ url: 'https://updates.example.test/latest-mac.yml' }, decide)
  listener?.({ url: 'http://updates.example.test/luokui-ai-mac-x64.dmg' }, decide)
  expect(decide.mock.calls).toEqual([[{ cancel: false }], [{ cancel: true }]])
})

it('reconnects the updater session and retries the verified DMG after an HTTP/2 stream error', async () => {
  const { updater, options } = fixture()
  mocks.download.mockRejectedValueOnce(new Error('net::ERR_HTTP2_PROTOCOL_ERROR'))
  await expect(updater.download(options)).resolves.toEqual(['/cache/update.dmg'])
  expect(mocks.download).toHaveBeenCalledTimes(2)
  expect(mocks.closeAllConnections).toHaveBeenCalledOnce()
  expect(mocks.download.mock.lastCall?.[0].downloadUpdateOptions).toBe(options)
})

it.each([
  ['arm64', false, 'arm64'],
  ['x64', false, 'x64'],
  ['x64', true, 'arm64']
])('downloads the matching DMG on %s (Rosetta %s)', async (architecture, rosetta, target) => {
  Object.defineProperty(process, 'arch', { value: architecture })
  mocks.rosetta = rosetta
  const missing = fixture(files.filter(file => !file.url.pathname.endsWith(`-${target}.dmg`)))
  await expect(missing.updater.download(missing.options)).rejects.toThrow(`HTTPS ${target} DMG`)
  expect(mocks.download).not.toHaveBeenCalled()

  const { updater, options } = fixture()
  await expect(updater.download(options)).resolves.toEqual(['/cache/update.dmg'])
  expect(mocks.download).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    downloadUpdateOptions: options, fileExtension: 'dmg',
    fileInfo: expect.objectContaining({
      url: new URL(`https://updates.example.test/luokui-ai-mac-${target}.dmg`)
    })
  }))
  expect(mocks.quit).not.toHaveBeenCalled()
})

it('rejects ambiguous, insecure or unverified archives before handing them to the downloader', async () => {
  const archive = files.find(file => file.url.pathname.endsWith('-x64.dmg'))
  if (!archive) throw new Error('Missing x64 fixture')
  for (const invalidFiles of [
    [archive, archive],
    [{ ...archive, info: { ...archive.info, sha512: '' } }],
    [{ ...archive, url: new URL(`http://updates.example.test/${archive.info.url}`) }],
    [{ ...archive, url: new URL(`https://user@updates.example.test/${archive.info.url}`) }]
  ]) {
    const { updater, options } = fixture(invalidFiles)
    await expect(updater.download(options)).rejects.toThrow('HTTPS x64 DMG')
  }
  expect(mocks.download).not.toHaveBeenCalled()
})

it('keeps the app open on preparation or helper failure and quits after a successful retry', async () => {
  const { updater, options } = fixture()
  await expect(updater.installDownloadedUpdate(() => true)).rejects.toThrow('No downloaded')
  await updater.download(options)
  mocks.prepare.mockRejectedValueOnce(new Error('SHA-512 verification failed'))
  await expect(updater.installDownloadedUpdate(() => true)).rejects.toThrow('SHA-512 verification failed')
  expect(mocks.launch).not.toHaveBeenCalled()
  const staging = { target: '/Applications/TanTan-AI.app', workspace: '/Applications/.tantan-upgrade-fixture' }
  mocks.prepare.mockResolvedValue(staging)
  mocks.launch.mockRejectedValueOnce(new Error('Cannot spawn helper'))
  await expect(updater.installDownloadedUpdate(() => true)).rejects.toThrow('Cannot spawn helper')
  expect(mocks.quit).not.toHaveBeenCalled()
  await updater.installDownloadedUpdate(() => true)
  expect(mocks.prepare).toHaveBeenLastCalledWith(
    { path: '/cache/update.dmg', sha512: digest, version: '1.2.3' }, process.execPath, process.resourcesPath, '1.2.2'
  )
  expect(mocks.launch).toHaveBeenLastCalledWith(staging, '/logs', expect.anything(), expect.any(Function))
  expect(mocks.quit).toHaveBeenCalledOnce()
})


it('rejects a revoked offer before preparing a replacement application', async () => {
  const { updater, options } = fixture()
  mocks.prepare.mockClear()
  mocks.quit.mockClear()
  await updater.download(options)
  await expect(updater.installDownloadedUpdate(() => false)).rejects.toThrow('no longer authorized')
  expect(mocks.prepare).not.toHaveBeenCalled()
  expect(mocks.quit).not.toHaveBeenCalled()
})
