import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { afterEach, expect, it, vi } from 'vitest'
import { parse } from 'yaml'

const require = createRequire(import.meta.url)
const metadata = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const { build } = metadata
const { Platform } = require('app-builder-lib')
const { AppInfo } = require('app-builder-lib/out/appInfo.js')
const { WinPackager } = require('app-builder-lib/out/winPackager.js')
const { NsisTarget } = require('app-builder-lib/out/targets/nsis/NsisTarget.js')
const { getAppUpdatePublishConfiguration } = require('app-builder-lib/out/publish/PublishManager.js')
const configureUpdateFeed = require('../scripts/configure-update-feed.cjs')
const { getWindowsSigningConfig } = require('../scripts/windows-signing.cjs')
const { buildSsignArgs, signWindowsFile } = await import('../scripts/ssign-windows-hook.mjs')

afterEach(() => vi.unstubAllEnvs())

it.each([
  ['release', require('../electron-builder.release.cjs')],
  ['development', require('../electron-builder.dev.cjs')]
])('generates branded Windows installer properties for the %s build', (_mode, config) => {
  const appInfo = new AppInfo({ config, metadata: { ...metadata, author: { name: metadata.author } } })
  const properties = NsisTarget.prototype.computeVersionKey.call({
    options: config.nsis,
    packager: { appInfo, platformSpecificBuildOptions: config.win }
  })
  expect(appInfo.companyName).toBe('LuoKuiAI')
  expect(properties).toContain('/LANG=1033 FileDescription "An AI workspace for everyday tasks, documents, and team workflows."')
  expect(properties).toContain('/LANG=1033 LegalCopyright "Copyright © 2026 TanTan-AI"')
})

it('signs every macOS workflow build and skips fork pull requests', async () => {
  const workflow = parse(await readFile(new URL('../.github/workflows/desktop-build.yml', import.meta.url), 'utf8'))
  const steps = workflow.jobs.build.steps
  const signed = steps.find(step => step.name === 'Build signed macOS package')
  expect(signed.if).toBe("runner.os == 'macOS'")
  expect(signed.env).toEqual({
    CSC_FOR_PULL_REQUEST: 'true',
    CSC_LINK: '${{ secrets.DTT_MAC_CSC_LINK }}',
    CSC_KEY_PASSWORD: '${{ secrets.DTT_MAC_CSC_KEY_PASSWORD }}',
    APPLE_ID: '${{ secrets.DTT_APPLE_ID }}',
    APPLE_APP_SPECIFIC_PASSWORD: '${{ secrets.DTT_APPLE_APP_SPECIFIC_PASSWORD }}',
    APPLE_TEAM_ID: '${{ secrets.DTT_APPLE_TEAM_ID }}'
  })
  expect(build.mac.identity).toBe('-')
})

it('skips Authenticode signing for the executable and installer while preserving resource editing', async () => {
  const sign = vi.fn()
  const packager = {
    platformSpecificBuildOptions: build.win,
    shouldSignFile: WinPackager.prototype.shouldSignFile,
    signingQueue: Promise.resolve(),
    _sign: sign
  }
  for (const file of ['TanTan-AI.exe', 'luokui-ai-windows-x64-setup.exe', 'uninstaller.exe']) {
    expect(await WinPackager.prototype.signIf.call(packager, file)).toBe(false)
  }
  expect(sign).not.toHaveBeenCalled()
  expect(build.win.signAndEditExecutable).not.toBe(false)
})

it('generates updater configuration without a certificate publisher requirement', async () => {
  vi.stubEnv('DTT_UPDATE_URL', 'https://updates.example.com/desktop/')
  const configBuild = structuredClone(build)
  configureUpdateFeed({ packager: { config: configBuild } })
  const verification = Object.getOwnPropertyDescriptor(WinPackager.prototype, 'isForceCodeSigningVerification').get
  const appInfo = { updaterCacheDirName: 'desktop-updater' }
  const packager = {
    config: configBuild,
    platformSpecificBuildOptions: build.win,
    platform: Platform.WINDOWS,
    appInfo,
    info: { config: configBuild, appInfo },
    expandMacro: value => value,
    get isForceCodeSigningVerification() { return verification.call(this) },
    get signingManager() { throw new Error('Unsigned builds must not inspect signing credentials') }
  }
  const config = await getAppUpdatePublishConfiguration(packager, null, 1, true)
  expect(config).toMatchObject({ ...configBuild.publish[0], updaterCacheDirName: 'desktop-updater' })
  expect(config.publisherName).toBeUndefined()
})

it('enables Certum ssign signing only for an explicitly configured build', () => {
  expect(getWindowsSigningConfig({})).toEqual({})
  expect(() => getWindowsSigningConfig({ DESKTOP_WINDOWS_SIGNING: 'certum' }))
    .toThrow(/Missing Windows signing environment/)

  expect(getWindowsSigningConfig({
    DESKTOP_WINDOWS_SIGNING: 'certum',
    CERTUM_EMAIL: 'signer@example.com',
    CERTUM_OTP: 'BASE32SEED',
    WINDOWS_PUBLISHER_NAME: 'CN=Example, O=Example Corp, C=US'
  })).toEqual({
    signExecutable: true,
    verifyUpdateCodeSignature: true,
    forceCodeSigning: true,
    signExts: ['TanTan-AI.exe', '-setup.exe', '__uninstaller.exe', '!.exe'],
    signtoolOptions: {
      sign: './scripts/ssign-windows-hook.mjs',
      signingHashAlgorithms: ['sha256'],
      publisherName: 'CN=Example, O=Example Corp, C=US'
    }
  })
})

it('signs shipped Windows artifacts and skips bundled third-party executables', () => {
  const config = getWindowsSigningConfig({
    DESKTOP_WINDOWS_SIGNING: 'certum',
    CERTUM_EMAIL: 'signer@example.com',
    CERTUM_OTP: 'BASE32SEED',
    WINDOWS_PUBLISHER_NAME: 'CN=Example, O=Example Corp, C=US'
  })
  const shouldSignFile = WinPackager.prototype.shouldSignFile
  const packager = { platformSpecificBuildOptions: config }
  for (const file of [
    'D:\\dist\\win-unpacked\\TanTan-AI.exe',
    'D:\\dist-dev\\win-unpacked\\TanTan-AI.exe',
    'D:\\dist\\tantan-ai-windows-x64-setup.__uninstaller.exe',
    'D:\\dist\\luokui-ai-windows-x64-setup.exe',
    'D:\\dist\\tantan-ai-windows-x64-setup.exe'
  ]) {
    expect(shouldSignFile.call(packager, file), file).toBe(true)
  }
  for (const file of [
    'D:\\dist\\win-unpacked\\resources\\app.asar.unpacked\\node_modules\\node-pty\\third_party\\conpty\\1.25.260303002\\win10-x64\\OpenConsole.exe',
    'D:\\dist\\win-unpacked\\resources\\office-runtime\\primary-runtime\\dependencies\\python\\python.exe',
    'D:\\dist\\win-unpacked\\resources\\app.asar.unpacked\\node_modules\\pnpm\\dist\\vendor\\fastlist-0.3.0-x64.exe'
  ]) {
    expect(shouldSignFile.call(packager, file), file).toBe(false)
  }
})

it('applies the Certum signing configuration to development builds', () => {
  const devPath = require.resolve('../electron-builder.dev.cjs')
  const releasePath = require.resolve('../electron-builder.release.cjs')
  const cached = [require.cache[devPath], require.cache[releasePath]]
  delete require.cache[devPath]
  delete require.cache[releasePath]
  vi.stubEnv('DESKTOP_WINDOWS_SIGNING', 'certum')
  vi.stubEnv('CERTUM_EMAIL', 'signer@example.com')
  vi.stubEnv('CERTUM_OTP', 'BASE32SEED')
  vi.stubEnv('WINDOWS_PUBLISHER_NAME', 'CN=Example, O=Example Corp, C=US')
  try {
    const config = require('../electron-builder.dev.cjs')
    const appInfo = new AppInfo({ config, metadata }, undefined, config.win)
    expect(appInfo.productFilename).toBe('TanTan-AI')
    expect(config.win).toMatchObject({
      signExecutable: true,
      verifyUpdateCodeSignature: true,
      forceCodeSigning: true,
      signtoolOptions: { sign: './scripts/ssign-windows-hook.mjs' }
    })
    expect(config.directories.output).toBe('dist-dev')
  } finally {
    delete require.cache[devPath]
    delete require.cache[releasePath]
    if (cached[0]) require.cache[devPath] = cached[0]
    if (cached[1]) require.cache[releasePath] = cached[1]
  }
})

it('builds ssign arguments without putting the TOTP seed on the command line', () => {
  expect(buildSsignArgs({
    target: 'C:\\dist\\TanTan-AI.exe',
    name: 'TanTan-AI',
    url: 'https://www.dshdesktop.com',
    timestampUrl: 'http://time.certum.pl/'
  })).toEqual([
    '--name', 'TanTan-AI',
    '--url', 'https://www.dshdesktop.com',
    '--timestamp-url', 'http://time.certum.pl/',
    'C:\\dist\\TanTan-AI.exe'
  ])
})

it('requires the TOTP seed before invoking ssign', async () => {
  vi.stubEnv('CERTUM_EMAIL', 'signer@example.com')
  vi.stubEnv('CERTUM_OTP', '')
  await expect(signWindowsFile('TanTan-AI.exe'))
    .rejects.toThrow(/Missing CERTUM_EMAIL or CERTUM_OTP/)
})

it('signs and verifies every Windows build in both workflows', async () => {
  const release = parse(await readFile(new URL('../.github/workflows/dtt-release.yml', import.meta.url), 'utf8'))
  const windows = release.jobs['windows-x64'].steps
  const install = windows.find(step => step.name === 'Install ssign for Windows signing')
  expect(install.if).toBeUndefined()
  expect(install.run).toContain('ssign-windows-x86_64.zip')
  for (const name of ['Build Windows release package', 'Build Windows branch package']) {
    expect(windows.find(step => step.name === name).env).toEqual({
      DESKTOP_WINDOWS_SIGNING: 'certum',
      CERTUM_EMAIL: '${{ secrets.CERTUM_EMAIL }}',
      CERTUM_OTP: '${{ secrets.CERTUM_OTP }}',
      WINDOWS_PUBLISHER_NAME: '${{ vars.WINDOWS_PUBLISHER_NAME }}'
    })
  }
  const verify = windows.find(step => step.name === 'Verify Windows Authenticode signatures')
  expect(verify.if).toBeUndefined()
  expect(verify.run).toContain('Get-AuthenticodeSignature')
  expect(verify.env.SIGNED_APP).toContain('dist-dev\\win-unpacked\\TanTan-AI.exe')
  const smoke = windows.find(step => step.name === 'Smoke test packaged Windows Harness')
  expect(smoke.env.SMOKE_EXE).toBe(verify.env.SIGNED_APP)

  const development = parse(await readFile(new URL('../.github/workflows/desktop-build.yml', import.meta.url), 'utf8'))
  const steps = development.jobs.build.steps
  expect(steps.find(step => step.name === 'Install ssign for Windows signing').if).toBe("runner.os == 'Windows' && github.event_name != 'pull_request'")
  expect(steps.find(step => step.name === 'Verify Windows Authenticode signatures').if).toBe("runner.os == 'Windows' && github.event_name != 'pull_request'")
  expect(steps.find(step => step.name === 'Verify Windows Authenticode signatures').run).toContain('dist-dev')
})
