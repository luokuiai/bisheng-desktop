import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import YAML from 'yaml'

const root = path.resolve(import.meta.dirname, '..')
const { jobs } = YAML.parse(await readFile(path.join(root, '.github/workflows/dtt-release.yml'), 'utf8'))
const step = (job, name) => jobs[job].steps.find(item => item.name === name)

it('gates Windows builds on shared checks while retaining native coverage', async () => {
  expect(jobs['windows-preflight'].needs).toBe('validate-dispatch')
  expect(jobs['windows-x64'].needs).toBe('windows-preflight')
  expect(jobs['windows-preflight'].if).toBe(jobs['windows-x64'].if)
  expect(jobs['windows-preflight']['runs-on']).toBe('ubuntu-24.04')
  expect(jobs['windows-x64']['runs-on']).toBe('windows-2022')
  expect(jobs['windows-preflight'].steps.some(item => item.run === 'npm run typecheck')).toBe(true)
  expect(jobs['windows-x64'].steps.some(item => item.run === 'npm run typecheck')).toBe(false)
  const checks = step('windows-preflight', 'Check Windows release tooling').run
  const config = await readFile(path.join(root, 'vitest.windows.config.ts'), 'utf8')
  for (const name of ['release.test.ts', 'formal-release-handoff.test.mjs', 'sign-windows-unpacked.test.ts', 'finalize-windows-release.test.ts']) {
    expect(checks).toContain(`test/${name}`)
    expect(config).not.toContain(`'test/${name}'`)
  }
  expect(step('windows-x64', 'Run focused Windows regressions').run).toBe('npx --no-install vitest run --config vitest.windows.config.ts')
  expect(step('windows-x64', 'Run complete Windows test suite').run).toBe('npx --no-install vitest run')
  expect(step('windows-x64', 'Smoke test packaged Windows Harness').run).toContain('GetCurrentProcessId')
})

it('prepares application inputs once before CI tests and reuses the build for packaging', () => {
  for (const job of ['macos', 'macos-x64', 'windows-x64']) {
    const steps = jobs[job].steps
    const builds = steps.filter(item => item.run?.includes('npm run build'))
    expect(builds).toHaveLength(1)
    const buildIndex = steps.indexOf(builds[0])
    expect(JSON.stringify(steps)).not.toMatch(/BISHENG_ENTERPRISE_(LOGIN_CONFIG|PLATFORM_ORIGIN)|enterprise-login\.config\.json/)
    expect(builds[0].run).toContain('--ENTERPRISE_PLATFORM_ORIGIN=')
    expect(builds[0].env.DESKTOP_BUILD_MODE).toContain("&& 'production' || 'development'")
    const tests = steps.filter(item => item.run?.startsWith('npx --no-install vitest run'))
    expect(tests.length).toBeGreaterThan(0)
    for (const test of tests) expect(steps.indexOf(test)).toBeGreaterThan(buildIndex)
    const packages = steps.filter(item =>
      item.run?.includes('--publish never') || item.run?.includes('scripts/package-signed-macos.sh')
    )
    expect(packages.length).toBeGreaterThan(0)
    for (const pack of packages) {
      expect(steps.indexOf(pack)).toBeGreaterThan(buildIndex)
      for (const test of tests) expect(steps.indexOf(pack)).toBeGreaterThan(steps.indexOf(test))
      expect(pack.run).not.toContain('npm run build')
    }
    // These commands would trigger npm pretest hooks and prepare Office again.
    expect(steps.some(item => /^npm (test|run test:windows)$/.test(item.run ?? ''))).toBe(false)
  }
})

it('reuses checkout history and installs formal release note tooling once', () => {
  const steps = jobs.publish.steps
  expect(steps.find(item => item.uses === 'actions/checkout@v4').with['fetch-depth']).toBe(0)
  const installs = steps.filter(item => item.run?.includes('npm install -g @github/copilot'))
  expect(installs).toHaveLength(1)
  const notes = steps.filter(item => item.name?.startsWith('Generate '))
  expect(notes).toHaveLength(1)
  expect(steps.indexOf(notes[0])).toBeGreaterThanOrEqual(steps.indexOf(installs[0]))
  expect(notes[0].run).toContain('github_release_notes.py validate --tag')
  expect(notes[0].run).toContain('github_release_notes.py generate-fallback')
  expect(steps.some(item => item.run?.includes('git fetch --force --tags'))).toBe(false)
})

it('builds, signs and stages Windows installers directly and preserves development installers', () => {
  const build = step('windows-x64', 'Build Windows application once').run
  expect(build).toBe('node scripts/verify/verify-target.mjs win32 x64 && npm run build -- --mode "$env:DESKTOP_BUILD_MODE" --ENTERPRISE_PLATFORM_ORIGIN="$env:ENTERPRISE_PLATFORM_ORIGIN"')
  const signingEnv = {
    DESKTOP_WINDOWS_SIGNING: 'certum',
    CERTUM_EMAIL: '${{ secrets.CERTUM_EMAIL }}',
    CERTUM_OTP: '${{ secrets.CERTUM_OTP }}',
    WINDOWS_PUBLISHER_NAME: '${{ vars.WINDOWS_PUBLISHER_NAME }}'
  }
  const release = step('windows-x64', 'Build Windows release package')
  expect(release.run)
    .toBe('node scripts/release/electron-builder-windows.mjs --win --x64 --publish never --config electron-builder.release.cjs')
  expect(release.env).toEqual(signingEnv)
  const development = step('windows-x64', 'Build Windows branch package')
  expect(development.run).toBe('node scripts/release/electron-builder-windows.mjs --win --x64 --publish never --config electron-builder.dev.cjs')
  expect(development.env).toEqual(signingEnv)
  const install = step('windows-x64', 'Install ssign for Windows signing')
  expect(install.if).toBeUndefined()
  expect(install.run).toContain('ssign-windows-x86_64.zip')
  const verify = step('windows-x64', 'Verify Windows Authenticode signatures')
  expect(verify.if).toBeUndefined()
  expect(verify.run).toContain('Get-AuthenticodeSignature')
  expect(verify.env.SIGNED_APP).toContain('dist-dev\\win-unpacked\\TanTan-AI.exe')
  expect(verify.env.SIGNED_APP).toContain('dist\\win-unpacked\\TanTan-AI.exe')
  const upload = step('windows-x64', 'Stage Windows assets in draft release').run
  for (const asset of ['$env:DESKTOP_ARTIFACT_PREFIX-windows-x64-setup.exe', '$env:DESKTOP_ARTIFACT_PREFIX-windows-x64-setup.exe.blockmap', 'latest.yml']) {
    expect(upload).toContain(`dist/${asset}`)
  }
  expect(upload).not.toContain('win-unpacked.tar.gz')
  expect(jobs['windows-x64'].steps.some(item => item.run?.includes('archive-windows-unpacked.mjs'))).toBe(false)
  expect(jobs['sign-windows']).toBeUndefined()
  for (const name of ['publish', 'publish-prerelease', 'publish-signed']) {
    expect(jobs[name].needs).toEqual(['macos', 'macos-x64', 'windows-x64'])
    expect(jobs[name].if).toContain("needs.macos.result == 'success'")
    expect(jobs[name].if).toContain("needs.windows-x64.result == 'success'")
    expect(jobs[name].if).toContain("needs.macos-x64.result == 'skipped'")
  }
})

it.skipIf(process.platform === 'win32').each([
  ['luokui-ai', 'v1.0.4'],
  ['tantan-ai', 'dtt-v1.0.4']
])('verifies downloaded %s assets and rejects corruption before publication', async (prefix, tag) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'release-publish-handoff-'))
  try {
    await mkdir(path.join(directory, 'scripts'))
    await copyFile(path.join(root, 'scripts/verify-release-staging.mjs'), path.join(directory, 'scripts/verify-release-staging.mjs'))
    const bytes = Buffer.from('release platform payload')
    const digest = createHash('sha256').update(bytes).digest('hex')
    const names = [
      'luokui-ai-mac-arm64.dmg', 'luokui-ai-mac-arm64.zip',
      'luokui-ai-mac-arm64.zip.blockmap', 'latest-mac-arm64.yml',
      'luokui-ai-mac-x64.dmg', 'luokui-ai-mac-x64.zip',
      'luokui-ai-mac-x64.zip.blockmap', 'latest-mac-x64.yml',
      'luokui-ai-windows-x64-setup.exe',
      'luokui-ai-windows-x64-setup.exe.blockmap', 'latest.yml'
    ].map(name => name.replace(/^luokui-ai-/, `${prefix}-`))
    const assets = names.map(name => ({ name, size: bytes.length, digest: `sha256:${digest}` }))
    await writeFile(path.join(directory, 'payload'), bytes)
    await writeFile(path.join(directory, 'gh'), `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path')
const args = process.argv.slice(2)
const assets = ${JSON.stringify(assets)}
if (args[1] === 'download') {
  const patterns = args.flatMap((arg, i) => arg === '--pattern' ? [args[i + 1]] : [])
  if (JSON.stringify(patterns) !== JSON.stringify([process.env.DESKTOP_ARTIFACT_PREFIX + '-*', 'latest*.yml'])) process.exit(2)
  const directory = args[args.indexOf('--dir') + 1]
  fs.mkdirSync(directory, { recursive: true })
  for (const { name } of assets) fs.copyFileSync('payload', path.join(directory, name))
} else if (args[1] === 'view') {
  process.stdout.write(JSON.stringify({isDraft:true,assets}))
} else process.exit(3)
`, { mode: 0o755 })
    const env = {
      ...process.env,
      PATH: `${directory}${path.delimiter}${process.env.PATH}`,
      GITHUB_REF_NAME: tag, GITHUB_REPOSITORY: 'example/desktop', DESKTOP_ARTIFACT_PREFIX: prefix,
      MAC_X64_ENABLED: 'true'
    }
    const download = step('publish', 'Download verified platform assets from draft release')
    for (const name of ['Upload macOS ARM64 update ZIP', 'Publish verified GitHub release']) {
      const publishIndex = jobs.publish.steps.findIndex(item => item.name === name)
      expect(publishIndex).toBeGreaterThan(jobs.publish.steps.indexOf(download))
    }
    const script = download.run
    expect(execFileSync('bash', ['-c', script], { cwd: directory, env, encoding: 'utf8', stdio: 'pipe' }))
      .toContain(`Verified ${names.length} draft release assets for ${tag}`)
    await writeFile(path.join(directory, 'payload'), Buffer.alloc(bytes.length, 'x'))
    expect(() => execFileSync('bash', ['-c', script], { cwd: directory, env, stdio: 'pipe' })).toThrow(/SHA-256 mismatch/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
