import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterEach, expect, it } from 'vitest'
import YAML from 'yaml'
import { findFile, parseUpdateInfo, resolveFiles } from 'electron-updater/out/providers/Provider.js'
import { developmentAssets } from '../scripts/stage-development-assets.mjs'
import { prepareDevelopmentUpdateAssets } from '../scripts/prepare-development-update-assets.mjs'

const temporaryDirectories = []
async function temporaryDirectory() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'development-release-'))
  temporaryDirectories.push(directory)
  return directory
}
afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true })))
})

it.each([
  ['arm64', ['luokui-ai-mac-arm64.dmg', 'luokui-ai-mac-arm64.zip']],
  ['x64', ['luokui-ai-mac-x64.dmg', 'luokui-ai-mac-x64.zip']],
  ['windows', ['luokui-ai-windows-x64-setup.exe']]
])('requires the %s installers while allowing absent updater metadata', async (platform, names) => {
  const directory = await temporaryDirectory()
  await expect(developmentAssets(directory, platform)).rejects.toThrow()
  for (const name of names) await writeFile(path.join(directory, name), 'installer')
  expect(await developmentAssets(directory, platform)).toEqual(names.map(name => path.join(directory, name)))
  const metadata = platform === 'windows' ? 'latest.yml' : `luokui-ai-mac-${platform}.zip.blockmap`
  await writeFile(path.join(directory, metadata), 'metadata')
  expect(await developmentAssets(directory, platform)).toContain(path.join(directory, metadata))
  await writeFile(path.join(directory, names[0]), '')
  await expect(developmentAssets(directory, platform)).rejects.toThrow('empty development installer')
})

it('stages release packages in draft Releases and uploads only Windows smoke evidence from the build jobs', async () => {
  const source = await readFile(path.resolve(import.meta.dirname, '../.github/workflows/dtt-release.yml'), 'utf8')
  expect(source).not.toMatch(/actions\/download-artifact@|gh\s+run\s+download|\/actions\/artifacts/)
  const { jobs } = YAML.parse(source)
  const uploads = job => jobs[job].steps.filter(step => step.uses?.startsWith('actions/upload-artifact@'))
  expect(uploads('macos')).toEqual([])
  expect(uploads('windows-x64')).toEqual([expect.objectContaining({
    if: "always() && github.event_name == 'workflow_dispatch'",
    with: expect.objectContaining({
      name: 'windows-workbench-installation',
      path: 'artifacts/workbench-install/*.png\nartifacts/workbench-install/results.json\n'
    })
  })])
  for (const name of ['macos', 'windows-x64']) {
    expect(jobs[name].steps.some(step => step.run?.includes('gh release upload'))).toBe(true)
  }
})

it.each([
  ['mac-arm64', ['luokui-ai-mac-arm64.dmg', 'luokui-ai-mac-arm64.zip'], 'latest-mac-arm64.yml', 'zip'],
  ['mac-x64', ['luokui-ai-mac-x64.dmg', 'luokui-ai-mac-x64.zip'], 'latest-mac-x64.yml', 'zip'],
  ['windows-x64', ['luokui-ai-windows-x64-setup.exe'], 'latest.yml', 'exe'],
  ['mac-arm64', ['tantan-ai-mac-arm64.dmg', 'tantan-ai-mac-arm64.zip'], 'latest-mac-arm64.yml', 'zip'],
  ['mac-x64', ['tantan-ai-mac-x64.dmg', 'tantan-ai-mac-x64.zip'], 'latest-mac-x64.yml', 'zip'],
  ['windows-x64', ['tantan-ai-windows-x64-setup.exe'], 'latest.yml', 'exe']
])('exports %s metadata matching the actual updater package', async (target, names, metadataName, extension) => {
  const directory = await temporaryDirectory()
  for (const name of names) await writeFile(path.join(directory, name), `package bytes for ${name}`)
  const prefix = names[0].startsWith('tantan-ai-') ? 'tantan-ai' : 'luokui-ai'
  const assets = await prepareDevelopmentUpdateAssets(directory, target, '1.2.3-dev.7', prefix)
  const updatePackage = names.at(-1)
  const bytes = await readFile(path.join(directory, updatePackage))
  const digest = createHash('sha512').update(bytes).digest('base64')
  expect(assets).toEqual({ metadata: path.join(directory, metadataName), updatePackage: path.join(directory, updatePackage) })
  const contents = await readFile(assets.metadata, 'utf8')
  const baseUrl = new URL('https://updates.example.test/development/')
  const info = parseUpdateInfo(contents, metadataName, baseUrl)
  expect(info).toMatchObject({
    version: '1.2.3-dev.7',
    files: [{ url: updatePackage, sha512: digest, size: bytes.length }],
    path: updatePackage,
    sha512: digest
  })
  expect(Number.isNaN(Date.parse(info.releaseDate))).toBe(false)
  expect(findFile(resolveFiles(info, baseUrl), extension).url.href).toBe(new URL(updatePackage, baseUrl).href)
  await prepareDevelopmentUpdateAssets(directory, target, '1.2.3-dev.7', prefix)
  expect(await readFile(assets.metadata, 'utf8')).toBe(contents)
})

it('rejects missing or empty update packages and unsupported targets', async () => {
  const directory = await temporaryDirectory()
  await writeFile(path.join(directory, 'luokui-ai-mac-arm64.dmg'), 'installer')
  await expect(prepareDevelopmentUpdateAssets(directory, 'mac-arm64', '1.2.3')).rejects.toMatchObject({ code: 'ENOENT' })
  await writeFile(path.join(directory, 'luokui-ai-mac-arm64.zip'), '')
  await expect(prepareDevelopmentUpdateAssets(directory, 'mac-arm64', '1.2.3')).rejects.toThrow('empty development installer')
  await expect(prepareDevelopmentUpdateAssets(directory, 'linux-x64', '1.2.3')).rejects.toThrow('Unknown development target')
  await expect(readFile(path.join(directory, 'latest-mac-arm64.yml'))).rejects.toMatchObject({ code: 'ENOENT' })
})

it('exports artifact step outputs and reads the application version in the CLI', async () => {
  const directory = await temporaryDirectory()
  await writeFile(path.join(directory, 'luokui-ai-windows-x64-setup.exe'), 'installer')
  const output = path.join(directory, 'step-output')
  execFileSync(process.execPath, [
    path.resolve(import.meta.dirname, '../scripts/prepare-development-update-assets.mjs'), 'windows-x64', directory
  ], { env: { ...process.env, GITHUB_OUTPUT: output } })
  expect(await readFile(output, 'utf8')).toBe('metadata=latest.yml\n')
  const metadata = YAML.parse(await readFile(path.join(directory, 'latest.yml'), 'utf8'))
  const application = JSON.parse(await readFile(path.resolve(import.meta.dirname, '../package.json'), 'utf8'))
  expect(metadata.version).toBe(application.version)
})

it.each([undefined, '', '  ', 'test-cert.p12'])('uses ad-hoc macOS signing regardless of CSC_LINK=%j', certificate => {
  const configPath = path.resolve(import.meta.dirname, '../electron-builder.dev.cjs')
  const source = readFileSync(configPath, 'utf8')
  const require = createRequire(configPath)
  const module = { exports: {} }
  runInNewContext(source, { require, module, process: { platform: 'darwin', env: { CSC_LINK: certificate } } })
  expect(module.exports.mac).toMatchObject({ identity: '-', forceCodeSigning: true, notarize: false })
  expect(module.exports.afterSign).toBeUndefined()
})

it('packages PRs and pushes on the standard and DTT branches', async () => {
  const source = await readFile(path.resolve(import.meta.dirname, '../.github/workflows/desktop-build.yml'), 'utf8')
  const workflow = YAML.parse(source)
  expect(workflow.on.pull_request).toEqual({ branches: ['develop', 'dtt**'] })
  expect(workflow.on.push).toEqual({ branches: ['develop', 'dtt**'] })
  expect(workflow.env.ENTERPRISE_PLATFORM_ORIGIN).toBe('${{ vars.ENTERPRISE_PLATFORM_ORIGIN }}')
  expect(workflow.on.workflow_dispatch.inputs.build_mac_x64).toMatchObject({
    required: false,
    default: false,
    type: 'boolean'
  })
  const resolvePrefix = new Function('github', 'startsWith', `return (${workflow.env.DESKTOP_ARTIFACT_PREFIX.slice(3, -2)})`)
  for (const [ref, baseRef, expected] of [
    ['refs/heads/develop', '', 'luokui-ai'],
    ['refs/heads/dtt', '', 'tantan-ai'],
    ['refs/heads/dtt-develop', '', 'tantan-ai'],
    ['refs/heads/dtt/feature', '', 'tantan-ai'],
    ['refs/pull/42/merge', 'dtt', 'tantan-ai'],
    ['refs/pull/42/merge', 'dtt-develop', 'tantan-ai'],
    ['refs/pull/42/merge', 'develop', 'luokui-ai']
  ]) {
    expect(resolvePrefix({ ref, base_ref: baseRef }, (value, prefix) => value.startsWith(prefix))).toBe(expected)
  }
  const build = workflow.jobs.build
  expect(build.strategy.matrix.include.map(({ target, installer }) => [target, installer])).toEqual([
    ['mac-arm64', 'mac-arm64.dmg'],
    ['windows-x64', 'windows-x64-setup.exe']
  ])
  const windowsBuild = build.steps.find(step => step.name === 'Build Windows application')
  const packageStep = build.steps.findIndex(step => step.name === 'Build Windows package')
  const artifactStep = build.steps.findIndex(step => step.uses?.startsWith('actions/upload-artifact@'))
  expect(windowsBuild.run).toBe('node scripts/verify/verify-target.mjs win32 x64 && npm run build -- --mode development --ENTERPRISE_PLATFORM_ORIGIN="$env:ENTERPRISE_PLATFORM_ORIGIN"')
  expect(packageStep).toBeGreaterThanOrEqual(0)
  expect(build.steps[packageStep].if).toBe("runner.os == 'Windows'")
  expect(build.steps[packageStep].env).toEqual({
    DESKTOP_WINDOWS_SIGNING: "${{ github.event_name != 'pull_request' && 'certum' || '' }}",
    CERTUM_EMAIL: "${{ github.event_name != 'pull_request' && secrets.CERTUM_EMAIL || '' }}",
    CERTUM_OTP: "${{ github.event_name != 'pull_request' && secrets.CERTUM_OTP || '' }}",
    WINDOWS_PUBLISHER_NAME: "${{ github.event_name != 'pull_request' && vars.WINDOWS_PUBLISHER_NAME || '' }}"
  })
  expect(build.steps[packageStep].run).toBe('node scripts/release/electron-builder-windows.mjs --win --x64 --publish never --config electron-builder.dev.cjs')
  expect(source).not.toMatch(/codesign\s+--(?:verify|display)|Signature=adhoc/)
  expect(artifactStep).toBeGreaterThan(packageStep)
  const shouldBuild = new Function('github', 'startsWith', `return (${build.if})`)
  const startsWith = (value, prefix) => value.startsWith(prefix)
  expect(shouldBuild({ event_name: 'workflow_dispatch', ref: 'refs/heads/dtt-v142-integration' }, startsWith)).toBe(true)
  expect(shouldBuild({ event_name: 'workflow_dispatch', ref: 'refs/heads/develop' }, startsWith)).toBe(false)
  const pullRequest = { event_name: 'pull_request', repository: 'org/desktop' }
  for (const origin of ['org/desktop', 'someone/fork']) {
    expect(shouldBuild({
      ...pullRequest, event: { pull_request: { head: { repo: { full_name: origin } } } }
    }, startsWith)).toBe(origin === pullRequest.repository)
  }
  const upload = build.steps[artifactStep]
  expect(upload.uses).toBe('actions/upload-artifact@v7')
  expect(upload.with).toMatchObject({
    name: '${{ env.DESKTOP_ARTIFACT_PREFIX }}-${{ matrix.installer }}',
    path: 'dist-dev/${{ env.DESKTOP_ARTIFACT_PREFIX }}-${{ matrix.installer }}',
    archive: false,
    overwrite: true,
    'retention-days': 1,
    'if-no-files-found': 'error'
  })
  const shouldUpload = new Function('github', `return (${upload.if})`)
  expect(shouldUpload({ event_name: 'pull_request', ref: 'refs/pull/1/merge' })).toBe(false)
  expect(shouldUpload({ event_name: 'push', ref: 'refs/heads/develop' })).toBe(true)
  expect(shouldUpload({ event_name: 'push', ref: 'refs/heads/dtt' })).toBe(true)
  expect(shouldUpload({ event_name: 'workflow_dispatch', ref: 'refs/heads/dtt-v142-integration' })).toBe(true)
})

it('skips Intel macOS by default and builds it only when explicitly enabled', async () => {
  const { jobs } = YAML.parse(await readFile(path.resolve(import.meta.dirname, '../.github/workflows/desktop-build.yml'), 'utf8'))
  const build = jobs.build
  const intel = jobs['build-mac-x64']
  expect(build.strategy.matrix.include).toContainEqual({
    target: 'mac-arm64',
    runner: 'nomac',
    arch: 'arm64',
    installer: 'mac-arm64.dmg'
  })
  expect(intel.steps).toEqual(build.steps)
  expect(intel.strategy.matrix.include).toEqual([{
    target: 'mac-x64',
    runner: 'macos-15-intel',
    arch: 'x64',
    installer: 'mac-x64.dmg'
  }])

  const evaluate = new Function('github', 'inputs', 'vars', 'startsWith', `return (${intel.if})`)
  const shouldBuild = (github, inputs, vars) => evaluate(github, inputs, vars, (value, prefix) => value.startsWith(prefix))
  const push = { event_name: 'push' }
  const dispatch = { event_name: 'workflow_dispatch', ref: 'refs/heads/dtt-develop' }

  expect(shouldBuild(push, {}, {})).toBe(false)
  expect(shouldBuild({
    event_name: 'pull_request',
    event: { pull_request: { head: { repo: { full_name: 'someone/fork' } } } }
  }, {}, { DESKTOP_BUILD_MAC_X64: 'true' })).toBe(false)
  expect(shouldBuild({ ...dispatch, ref: 'refs/heads/develop' }, { build_mac_x64: true }, {})).toBe(false)
  expect(shouldBuild(dispatch, { build_mac_x64: true }, {})).toBe(true)
  expect(shouldBuild(dispatch, { build_mac_x64: false }, {})).toBe(false)
  expect(shouldBuild(push, {}, { DESKTOP_BUILD_MAC_X64: 'true' })).toBe(true)
  expect(shouldBuild(push, {}, { DESKTOP_BUILD_MAC_X64: 'false' })).toBe(false)
})

it('only adds update YAML artifacts with the installer retention rules', async () => {
  const { steps } = YAML.parse(await readFile(path.resolve(import.meta.dirname, '../.github/workflows/desktop-build.yml'), 'utf8')).jobs.build
  const prepare = steps.find(step => step.id === 'updates')
  expect(prepare.run).toBe('node scripts/prepare-development-update-assets.mjs ${{ matrix.target }}')
  const shouldPrepare = new Function('github', `return (${prepare.if})`)
  expect(shouldPrepare({ event_name: 'pull_request', ref: 'refs/pull/1/merge' })).toBe(false)
  expect(shouldPrepare({ event_name: 'push', ref: 'refs/heads/develop' })).toBe(true)
  expect(shouldPrepare({ event_name: 'push', ref: 'refs/heads/dtt' })).toBe(true)
  expect(steps.indexOf(prepare)).toBeGreaterThan(steps.findIndex(step => step.run === 'npm run ${{ matrix.script }}'))
  const uploads = steps.filter(step => step.uses === 'actions/upload-artifact@v7')
  expect(uploads).toHaveLength(2)
  for (const upload of uploads) {
    expect(steps.indexOf(upload)).toBeGreaterThan(steps.indexOf(prepare))
    expect(upload.with).toMatchObject({ archive: false, overwrite: true, 'retention-days': 1 })
    const shouldUpload = new Function('github', `return (${upload.if})`)
    expect(shouldUpload({ event_name: 'pull_request', ref: 'refs/pull/1/merge' })).toBe(false)
    expect(shouldUpload({ event_name: 'push', ref: 'refs/heads/develop' })).toBe(true)
    expect(shouldUpload({ event_name: 'push', ref: 'refs/heads/dtt-develop' })).toBe(true)
    expect(shouldUpload({ event_name: 'workflow_dispatch', ref: 'refs/heads/dtt-v142-integration' })).toBe(upload.name === 'Upload development installer')
  }
  const metadata = steps.find(step => step.name === 'Upload development update metadata')
  expect(metadata.with).toMatchObject({ name: '${{ steps.updates.outputs.metadata }}', path: 'dist-dev/${{ steps.updates.outputs.metadata }}', 'if-no-files-found': 'error' })
  expect(uploads.map(step => step.with.path)).toEqual([
    'dist-dev/${{ env.DESKTOP_ARTIFACT_PREFIX }}-${{ matrix.installer }}',
    'dist-dev/${{ steps.updates.outputs.metadata }}'
  ])
})

it('signs every macOS package and skips fork pull requests', async () => {
  const source = await readFile(path.resolve(import.meta.dirname, '../.github/workflows/desktop-build.yml'), 'utf8')
  const { jobs } = YAML.parse(source)
  const { steps } = jobs.build
  const build = steps.find(step => step.name === 'Build macOS application')
  const signedPackage = steps.find(step => step.name === 'Build signed macOS package')
  expect(build.if).toBe("runner.os == 'macOS'")
  expect(build.run).toBe('npm run build -- --mode development --ENTERPRISE_PLATFORM_ORIGIN="$ENTERPRISE_PLATFORM_ORIGIN"')
  expect(signedPackage.if).toBe("runner.os == 'macOS'")
  expect(signedPackage.run).toBe('bash scripts/package-signed-macos.sh "${{ matrix.arch }}" electron-builder.dev.cjs dist-dev')
  expect(signedPackage.env).toEqual({
    CSC_FOR_PULL_REQUEST: 'true',
    CSC_LINK: '${{ secrets.DTT_MAC_CSC_LINK }}',
    CSC_KEY_PASSWORD: '${{ secrets.DTT_MAC_CSC_KEY_PASSWORD }}',
    APPLE_ID: '${{ secrets.DTT_APPLE_ID }}',
    APPLE_APP_SPECIFIC_PASSWORD: '${{ secrets.DTT_APPLE_APP_SPECIFIC_PASSWORD }}',
    APPLE_TEAM_ID: '${{ secrets.DTT_APPLE_TEAM_ID }}'
  })
  expect(steps.filter(step => Object.values(step.env ?? {}).some(value => /secrets\.DTT_(?:MAC|APPLE)_/.test(value))))
    .toEqual([signedPackage])
  expect(steps.indexOf(signedPackage)).toBeGreaterThan(steps.indexOf(build))
  expect(steps.indexOf(signedPackage)).toBeLessThan(steps.findIndex(step => step.id === 'updates'))

  const evaluate = new Function('github', 'startsWith', `return (${jobs.build.if})`)
  const shouldBuild = github => evaluate(github, (value, prefix) => value.startsWith(prefix))
  expect(shouldBuild({ event_name: 'push' })).toBe(true)
  expect(shouldBuild({ event_name: 'workflow_dispatch', ref: 'refs/heads/dtt-develop' })).toBe(true)
  expect(shouldBuild({ event_name: 'workflow_dispatch', ref: 'refs/heads/develop' })).toBe(false)
  expect(shouldBuild({
    event_name: 'pull_request',
    repository: 'owner/repo',
    event: { pull_request: { head: { repo: { full_name: 'someone/fork' } } } }
  })).toBe(false)
  expect(shouldBuild({
    event_name: 'pull_request',
    repository: 'owner/repo',
    event: { pull_request: { head: { repo: { full_name: 'owner/repo' } } } }
  })).toBe(true)
  expect(signedPackage.env.CSC_FOR_PULL_REQUEST).toBe('true')
})

it.skipIf(process.platform === 'win32').each([
  ['development', 'refs/heads/main', 'dev-123-2'],
  ['signed', 'refs/heads/main', '1.0.3-test.1'],
  ['prerelease', 'refs/heads/main', '1.0.3-rc.1'],
  ['prerelease', 'refs/tags/v1.0.3', 'v1.0.3'],
  ['', 'refs/tags/dtt-v1.0.3', 'dtt-v1.0.3'],
  ['signed', 'refs/heads/dtt', 'dtt-1.0.3-test.1'],
  ['prerelease', 'refs/heads/dtt-develop', 'dtt-1.0.3-rc.1']
])('prepares the correct draft for %s at %s and rejects published releases', async (mode, ref, expectedTag) => {
  const directory = await temporaryDirectory()
  const workflow = YAML.parse(await readFile(path.resolve(import.meta.dirname, '../.github/workflows/dtt-release.yml'), 'utf8'))
  const prepare = workflow.jobs['validate-dispatch'].steps.find(step => step.name === 'Prepare draft release for verified publication')
  const script = path.join(directory, 'prepare.sh')
  const calls = path.join(directory, 'calls.jsonl')
  await writeFile(script, prepare.run)
  await writeFile(path.join(directory, 'gh'), `#!/usr/bin/env node
const fs = require('node:fs')
const args = process.argv.slice(2)
fs.appendFileSync(process.env.CALLS, JSON.stringify(args) + '\\n')
if (args[1] === 'view') {
  if (args.includes('url')) {
    process.stdout.write('https://github.com/example/desktop/releases/tag/untagged-test\\n')
    process.exit(0)
  }
  if (process.env.PUBLISHED === 'true') process.stdout.write('false\\n')
  else process.exitCode = 1
}
`, { mode: 0o755 })
  const env = {
    ...process.env, PATH: `${directory}${path.delimiter}${process.env.PATH}`, CALLS: calls,
    MODE: mode, GITHUB_REF: ref, GITHUB_REF_NAME: ref.split('/').at(-1),
    DESKTOP_ARTIFACT_PREFIX: ref.startsWith('refs/tags/dtt-') || ref.startsWith('refs/heads/dtt') ? 'tantan-ai' : 'luokui-ai',
    DTT_DRAFT_TAG_PREFIX: ref.startsWith('refs/heads/dtt') ? 'dtt-' : '',
    SIGNED_VERSION: '1.0.3-test.1', PRERELEASE_TAG: '1.0.3-rc.1', DEV_RELEASE_TAG: 'dev-123-2',
    GITHUB_REPOSITORY: 'example/desktop', GITHUB_SHA: 'example-sha', GITHUB_RUN_ID: '123',
    GITHUB_SERVER_URL: 'https://github.com', GITHUB_STEP_SUMMARY: path.join(directory, 'summary'), PUBLISHED: 'false'
  }
  execFileSync('bash', [script], { env, stdio: 'pipe' })
  const invocations = (await readFile(calls, 'utf8')).trim().split('\n').map(line => JSON.parse(line))
  const create = invocations.find(args => args[1] === 'create')
  expect(create.slice(0, 3)).toEqual(['release', 'create', expectedTag])
  expect(create).toContain('--draft')
  const productName = env.DESKTOP_ARTIFACT_PREFIX === 'tantan-ai' ? 'TanTan-AI' : 'LUOKUI-AI'
  expect(create).toContain(`${productName} ${expectedTag}`)
  expect(await readFile(env.GITHUB_STEP_SUMMARY, 'utf8')).toContain(`[${expectedTag}](https://github.com/example/desktop/releases/tag/untagged-test)`)
  expect(() => execFileSync('bash', [script], { env: { ...env, PUBLISHED: 'true' }, stdio: 'pipe' }))
    .toThrow()
})

it('stages every signed and prerelease target for the requested platforms', async () => {
  const workflow = YAML.parse(await readFile(path.resolve(import.meta.dirname, '../.github/workflows/dtt-release.yml'), 'utf8'))
  const jobs = workflow.jobs
  const evaluate = (expression, mode, target) => new Function('github', 'inputs', 'startsWith', `return (${expression})`)(
    { event_name: 'workflow_dispatch', ref: 'refs/heads/main' }, { mode, target }, (value, prefix) => value.startsWith(prefix)
  )
  for (const target of ['all', 'macos', 'windows']) {
    for (const mode of ['signed', 'prerelease', 'development']) {
      const prepare = jobs['validate-dispatch'].steps.find(step => step.name === 'Prepare draft release for verified publication')
      expect(evaluate(prepare.if, mode, target)).toBe(true)
      for (const [job, name] of [
        ['windows-x64', 'Stage Windows assets in draft release'],
        ['macos', 'Stage ${{ matrix.label }} assets in draft release']
      ]) {
        expect(evaluate(jobs[job].steps.find(step => step.name === name).if, mode, target)).toBe(mode !== 'development')
      }
    }
  }
})

it.skipIf(process.platform === 'win32')('uploads validated development files and propagates upload failures', async () => {
  const directory = await temporaryDirectory()
  const installer = path.join(directory, 'luokui-ai-windows-x64-setup.exe')
  await writeFile(installer, 'installer')
  await writeFile(path.join(directory, 'gh'), `#!/usr/bin/env node
require('node:fs').writeFileSync(process.env.CALLS, JSON.stringify(process.argv.slice(2)))
process.exitCode = Number(process.env.UPLOAD_EXIT)
`, { mode: 0o755 })
  const env = {
    ...process.env, PATH: `${directory}${path.delimiter}${process.env.PATH}`,
    CALLS: path.join(directory, 'calls.json'), DEV_RELEASE_TAG: 'dev-123-2', GITHUB_REPOSITORY: 'example/desktop', UPLOAD_EXIT: '0'
  }
  const script = path.resolve(import.meta.dirname, '../scripts/stage-development-assets.mjs')
  execFileSync(process.execPath, [script, 'windows', directory], { env, stdio: 'pipe' })
  expect(JSON.parse(await readFile(env.CALLS, 'utf8'))).toEqual([
    'release', 'upload', 'dev-123-2', installer, '--clobber', '--repo', 'example/desktop'
  ])
  expect(() => execFileSync(process.execPath, [script, 'windows', directory], {
    env: { ...env, UPLOAD_EXIT: '1' }, stdio: 'pipe'
  })).toThrow()
})
