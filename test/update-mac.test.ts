import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { CancellationToken } from 'builder-util-runtime'
import type { ResolvedUpdateFileInfo } from 'electron-updater'
import type { DownloadUpdateOptions } from 'electron-updater/out/AppUpdater'
import { ElectronHttpExecutor } from 'electron-updater/out/electronHttpExecutor'
import { GenericProvider } from 'electron-updater/out/providers/GenericProvider'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MacUpdater } from '../src/main/update/mac-updater'

type RequestListener = (details: { url: string }, callback: (result: { cancel: boolean }) => void) => void

const mocks = vi.hoisted(() => ({
  rosetta: false,
  onBeforeRequest: vi.fn<(listener: RequestListener) => void>(),
  download: vi.fn(async (_options: DownloadUpdateOptions) => ['update.zip'])
}))

const nativeUpdater = new EventEmitter()
vi.mock('electron', () => ({
  app: { get runningUnderARM64Translation() { return mocks.rosetta } },
  get autoUpdater() { return nativeUpdater }
}))
vi.mock('electron-updater', () => ({
  default: {
    MacUpdater: class {
      netSession = { webRequest: { onBeforeRequest: mocks.onBeforeRequest } }
      doDownloadUpdate(options: DownloadUpdateOptions) {
        return mocks.download(options)
      }
    }
  }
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
  vi.clearAllMocks()
  mocks.rosetta = false
  Object.defineProperty(process, 'arch', { value: 'x64' })
})

afterEach(() => {
  Object.defineProperty(process, 'arch', { value: originalArchitecture })
  nativeUpdater.removeAllListeners()
})

it('requires HTTPS for manifest and package requests on the updater session', () => {
  new TestUpdater()
  const listener = mocks.onBeforeRequest.mock.lastCall?.[0]
  expect(listener).toBeDefined()
  const decide = vi.fn()
  listener?.({ url: 'https://updates.example.test/latest-mac.yml' }, decide)
  listener?.({ url: 'http://updates.example.test/luokui-ai-mac-x64.zip' }, decide)
  expect(decide.mock.calls).toEqual([[{ cancel: false }], [{ cancel: true }]])
})

it.each([
  ['arm64', false, 'arm64'],
  ['x64', false, 'x64'],
  ['x64', true, 'arm64']
])('requires the right ZIP on %s (Rosetta %s) and waits for native staging', async (architecture, rosetta, target) => {
  Object.defineProperty(process, 'arch', { value: architecture })
  mocks.rosetta = rosetta
  const missing = fixture(files.filter(file => !file.url.pathname.endsWith(`-${target}.zip`)))
  await expect(missing.updater.download(missing.options)).rejects.toThrow(`HTTPS ${target} ZIP`)
  expect(mocks.download).not.toHaveBeenCalled()

  const { updater, options } = fixture()
  const ready = vi.fn()
  const downloading = updater.download(options).then(ready)
  await Promise.resolve()
  expect(mocks.download).toHaveBeenCalledExactlyOnceWith(options)
  expect(ready).not.toHaveBeenCalled()
  nativeUpdater.emit('update-downloaded')
  await downloading
  expect(ready).toHaveBeenCalledExactlyOnceWith(['update.zip'])
  expect(nativeUpdater.eventNames()).toEqual([])
})

it('rejects ambiguous, insecure or unverified archives before handing them to the downloader', async () => {
  const archive = files.find(file => file.url.pathname.endsWith('-x64.zip'))
  if (!archive) throw new Error('Missing x64 fixture')
  for (const invalidFiles of [
    [archive, archive],
    [{ ...archive, info: { ...archive.info, sha512: '' } }],
    [{ ...archive, url: new URL(`http://updates.example.test/${archive.info.url}`) }],
    [{ ...archive, url: new URL(`https://user@updates.example.test/${archive.info.url}`) }]
  ]) {
    const { updater, options } = fixture(invalidFiles)
    await expect(updater.download(options)).rejects.toThrow('HTTPS x64 ZIP')
  }
  expect(mocks.download).not.toHaveBeenCalled()
})

it('reports native validation failures and removes stale listeners before a retry', async () => {
  const { updater, options } = fixture()
  const blocked = updater.download(options)
  nativeUpdater.emit('error', new Error('Code signature did not pass validation'))
  await expect(blocked).rejects.toThrow('Code signature did not pass validation')
  expect(nativeUpdater.eventNames()).toEqual([])

  const unavailable = updater.download(options)
  nativeUpdater.emit('update-not-available')
  await expect(unavailable).rejects.toThrow('did not stage')
  expect(nativeUpdater.eventNames()).toEqual([])

  const retry = updater.download(options)
  nativeUpdater.emit('update-downloaded')
  await expect(retry).resolves.toEqual(['update.zip'])
})
