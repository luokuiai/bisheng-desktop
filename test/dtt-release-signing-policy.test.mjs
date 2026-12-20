import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { expect, it } from 'vitest'
import { parse } from 'yaml'

const require = createRequire(import.meta.url)
const manifest = require('../package.json')
const development = require('../electron-builder.dev.cjs')

it('keeps the DTT installed identity and the ad-hoc macOS / unsigned Windows release contract', () => {
  expect(manifest.build).toMatchObject({
    appId: 'com.tantanai.eai', productName: 'TanTan-AI',
    protocols: [{ schemes: ['tantanai'] }],
    mac: { identity: '-', forceCodeSigning: true, notarize: false },
    win: { executableName: 'TanTan-AI', signExecutable: false, verifyUpdateCodeSignature: false }
  })
  expect(manifest.build.mac.extraResources).toContainEqual({ from: 'build/mac-update-installer.sh', to: 'mac-update-installer.sh' })
  expect(manifest.build.afterSign).toBeUndefined()
  expect(manifest.build.win.signtoolOptions?.publisherName).toBeUndefined()
  expect(development).toMatchObject({
    appId: 'com.tantanai.eai', productName: 'TanTan-AI',
    protocols: [{ schemes: ['tantanai'] }], publish: [{ provider: 'generic', url: '' }],
    extraMetadata: { dshDesktopUpdatesEnabled: true, dshDesktopUpdateSource: 'enterprise' }
  })
  expect(development.extraMetadata.productName).toBe('TanTan-AI')
  expect(development.extraMetadata.name).toBeUndefined()
  expect(development.extraMetadata.dshDesktopChannel).toBeUndefined()
})

it('keeps formal tags and legacy dispatches separate from the isolated artifact workflow', async () => {
  const read = async name => parse(await readFile(new URL(`../.github/workflows/${name}.yml`, import.meta.url), 'utf8'))
  const [release, isolated] = await Promise.all([read('dtt-release'), read('desktop-build')])
  expect(release.on.push.tags).toContain('dtt-v*')
  expect(release.on).not.toHaveProperty('pull_request')
  expect(release.on.workflow_dispatch.inputs.mode.options).toEqual(['development', 'signed', 'prerelease'])
  expect(release.jobs.publish.steps.some(step => step.run?.includes('verify-release-assets.mjs --legacy-dtt'))).toBe(true)
  expect(JSON.stringify(release)).not.toMatch(/prepare-macos-signing-keychain|APPLE_NOTARY|prepare-jsign/)
  expect(isolated.permissions).toEqual({ contents: 'read' })
  expect(isolated.jobs.build.strategy.matrix.include.map(({ target }) => target)).toEqual(['mac-arm64', 'windows-x64'])
  expect(isolated.jobs['build-mac-x64'].strategy.matrix.include.map(({ target }) => target)).toEqual(['mac-x64'])
  expect(isolated.jobs.build.steps.some(step => step.run?.includes('gh release'))).toBe(false)
})
