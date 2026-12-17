import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { parse } from 'yaml'

const require = createRequire(import.meta.url)
const { Platform } = require('app-builder-lib')
const { PublishManager, getAppUpdatePublishConfiguration } = require('app-builder-lib/out/publish/PublishManager.js')
const { getConfig } = require('app-builder-lib/out/util/config/config.js')
const { expandMacro } = require('app-builder-lib/out/util/macroExpander.js')
const { createTransformer } = require('app-builder-lib/out/fileTransformer.js')
const { createUpdateInfoTasks, writeUpdateInfoFiles } = require('app-builder-lib/out/publish/updateInfoBuilder.js')
const { CancellationToken } = require('builder-util-runtime')
const configureUpdateFeed = require('../scripts/configure-update-feed.cjs')
const projectRoot = path.resolve(import.meta.dirname, '..')
const temporaryRoots = []

afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(temporaryRoots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

const feedCases = ['darwin', 'win32'].flatMap(platform =>
  [' https://updates.example.com/desktop ', undefined, '', '  '].map(value => ({ platform, value }))
)

it.each(feedCases)('embeds the build-time feed and enablement for $platform with URL $value', async ({ platform, value }) => {
  vi.stubEnv('DTT_UPDATE_URL', value)
  const config = await getConfig(projectRoot)
  const appInfo = { version: '1.2.3', updaterCacheDirName: 'desktop-updater' }
  const directory = await mkdtemp(path.join(tmpdir(), 'desktop-update-feed-'))
  temporaryRoots.push(directory)
  const packager = {
    config,
    platform: platform === 'darwin' ? Platform.MAC : Platform.WINDOWS,
    platformSpecificBuildOptions: platform === 'darwin' ? config.mac : config.win,
    appInfo,
    info: { config, appInfo },
    expandMacro: value => expandMacro(value, null, appInfo),
    isForceCodeSigningVerification: false,
    getResource: async () => null,
    getResourcesDir: () => directory
  }
  // Test the packager hook's policy without compiling native DMG artwork.
  configureUpdateFeed({ packager, electronPlatformName: platform })
  const transform = createTransformer(projectRoot, config, config.extraMetadata)
  const metadata = JSON.parse(await transform(path.join(projectRoot, 'package.json')))
  expect(metadata.dshDesktopUpdatesEnabled).toBe(true)
  expect(metadata.dshDesktopUpdateSource).toBe(value?.trim() ? 'packaged' : 'enterprise')
  expect(metadata.dshDesktopUpdates).toEqual(
    value?.trim() ? { updatesBaseUrl: 'https://updates.example.com/desktop/', strategy: 'feed' } : undefined
  )
  // A user's launch environment cannot change the URL already embedded by packaging.
  vi.stubEnv('DTT_UPDATE_URL', undefined)
  const handlers = []
  new PublishManager({
    cancellationToken: new CancellationToken(),
    onAfterPack: handler => handlers.push(handler),
    onArtifactCreated: vi.fn()
  }, { publish: 'never' })
  await handlers[0]({
    packager,
    electronPlatformName: platform,
    targets: [{ name: platform === 'darwin' ? 'dmg' : 'nsis' }],
    appOutDir: directory,
    arch: 1
  })
  expect(parse(await readFile(path.join(directory, 'app-update.yml'), 'utf8'))).toMatchObject({
    provider: 'generic',
    url: value?.trim() ? 'https://updates.example.com/desktop/' : '',
    updaterCacheDirName: 'desktop-updater'
  })
  const assetName = platform === 'darwin' ? 'luokui-ai-mac-x64.dmg' : 'luokui-ai-windows-x64-setup.exe'
  const content = Buffer.from('release-metadata-fixture')
  const file = path.join(directory, assetName)
  await writeFile(file, content)
  const sha512 = createHash('sha512').update(content).digest('base64')
  const feedConfig = await getAppUpdatePublishConfiguration(packager, null, 1, false)
  const tasks = await createUpdateInfoTasks({
    packager, file, arch: 1, target: { outDir: directory }, updateInfo: { size: content.length, sha512 }
  }, [feedConfig])
  await writeUpdateInfoFiles(tasks, { emitArtifactCreated: vi.fn() })
  const manifestName = platform === 'darwin' ? 'latest-mac.yml' : 'latest.yml'
  const manifest = parse(await readFile(path.join(directory, manifestName), 'utf8'))
  expect(manifest.version).toBe('1.2.3')
  expect(manifest.files).toContainEqual({
    url: assetName, size: content.length, sha512
  })
})

it.each(['not-a-url', '/updates/', 'file:///updates/',
  'ftp://updates.example.com/', 'https://user@updates.example.com/',
  'https://updates.example.com/?token=example', 'https://updates.example.com/#latest',
  'https://updates.example.com/latest-mac.yml'])('rejects an invalid nonempty feed: %s', value => {
  vi.stubEnv('DTT_UPDATE_URL', value)
  expect(() => configureUpdateFeed({ packager: { config: { publish: [{ provider: 'generic' }] } } }))
    .toThrow(/DTT_UPDATE_URL/)
})

it.each([
  ['win32', 'DTT_UPDATE_URL'],
  ['darwin', 'DTT_UPDATE_URL']
])('requires HTTPS for %s in-app updates for %s', (platform, feedVariable) => {
  vi.stubEnv(feedVariable, 'http://updates.example.com/desktop/')
  const config = { publish: [{ provider: 'generic' }] }
  const packager = { config }
  expect(() => configureUpdateFeed({ packager, electronPlatformName: platform })).toThrow(`${feedVariable} must use HTTPS`)
})

it.each([undefined, 'https://updates.example.com/desktop/'])('enables development packages with URL %s', async value => {
  vi.stubEnv('DTT_UPDATE_URL', value)
  const config = await getConfig(projectRoot, 'electron-builder.dev.cjs')
  configureUpdateFeed({ packager: { config } })
  const appInfo = { version: '1.2.3', updaterCacheDirName: 'desktop-updater' }
  const result = await getAppUpdatePublishConfiguration(
    {
      config,
      platformSpecificBuildOptions: config.win,
      appInfo,
      info: { config, appInfo },
      expandMacro: macro => macro
    },
    null,
    1,
    false
  )
  expect(result).not.toBeNull()
  expect(config.extraMetadata.dshDesktopUpdatesEnabled).toBe(true)
  expect(config.extraMetadata.dshDesktopUpdateSource).toBe(value ? 'packaged' : 'enterprise')
})

it.each([undefined, 'https://updates.example.com/dtt'])('uses the explicit DTT feed when configured with URL %s', value => {
  vi.stubEnv('DESKTOP_ARTIFACT_PREFIX', 'tantan-ai')
  vi.stubEnv('DTT_UPDATE_URL', value)
  const config = { publish: [{ provider: 'generic' }] }
  configureUpdateFeed({ packager: { config } })
  expect(config.publish).toEqual([{ provider: 'generic', url: value ? `${value}/` : '' }])
  expect(config.extraMetadata.dshDesktopUpdatesEnabled).toBe(true)
  expect(config.extraMetadata.dshDesktopUpdateSource).toBe(value ? 'packaged' : 'enterprise')
})

it.each(['dtt-release.yml', 'desktop-build.yml'])('passes the DTT update variable into %s', async workflowName => {
  const { env } = parse(await readFile(path.join(projectRoot, '.github/workflows', workflowName), 'utf8'))
  expect(env.DTT_UPDATE_URL).toBe('${{ vars.DTT_UPDATE_URL }}')
})
