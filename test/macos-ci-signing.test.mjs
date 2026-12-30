import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, it } from 'vitest'

const script = fileURLToPath(new URL('../scripts/package-signed-macos.sh', import.meta.url))
const directories = []
const teamId = 'AB12CD34EF'
const stub = `#!/bin/bash
command_name=\${0##*/}
printf '%s\\n' "$command_name" "$@" >> "$CALLS"
if [[ "$command_name" == "$FAIL_COMMAND" ]]; then exit 17; fi
if [[ "$command_name" == node && "$1" == scripts/release/prepare-macos-signing-keychain.mjs ]]; then
  [[ -n "$CSC_LINK" && -n "$CSC_KEY_PASSWORD" ]] || exit 18
  printf '%s\\n' "$RUNNER_TEMP" > "$SIGNING_DIR"
  touch "$RUNNER_TEMP/signing.keychain-db" "$RUNNER_TEMP/certificate.p12"
  printf '%s\\n' '/original/Login Keychain' '/original/other' > "$RUNNER_TEMP/list"
  printf 'keychain=%s/signing.keychain-db\\ncertificate=%s/certificate.p12\\nkeychain_list=%s/list\\n' \
    "$RUNNER_TEMP" "$RUNNER_TEMP" "$RUNNER_TEMP" > "$GITHUB_OUTPUT"
  if [[ "$FAIL_COMMAND" == prepare ]]; then exit 17; fi
fi
if [[ "$command_name" == npx ]]; then
  [[ -z "\${CSC_LINK+x}" && -z "\${CSC_KEY_PASSWORD+x}" ]] || exit 19
  [[ "$CSC_KEYCHAIN" == "$(cat "$SIGNING_DIR")/signing.keychain-db" && -f "$CSC_KEYCHAIN" ]] || exit 20
fi
if [[ "$command_name" == codesign && "$1" == --display ]]; then
  printf '%s\\n' "$SIGNATURE" >&2
fi
`

afterEach(async () => {
  await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })))
})

async function fixture(arch, config, createApp = true) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'macos-ci-signing-'))
  directories.push(directory)
  const output = path.join(directory, 'package output')
  const app = path.join(output, `mac-${arch}`, 'Example Desktop.app')
  const calls = path.join(directory, 'calls')
  const signingDir = path.join(directory, 'signing-dir')
  await writeFile(calls, '')
  if (createApp) await mkdir(app, { recursive: true })
  await Promise.all(['node', 'npx', 'codesign', 'xcrun', 'security'].map(command =>
    writeFile(path.join(directory, command), stub, { mode: 0o755 })
  ))
  const run = (overrides = {}) => spawnSync('bash', [script, arch, config, output], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${directory}${path.delimiter}${process.env.PATH}`,
      CALLS: calls,
      RUNNER_TEMP: directory,
      SIGNING_DIR: signingDir,
      FAIL_COMMAND: '',
      SIGNATURE: `Authority=Developer ID Application: Example (${teamId})\nTeamIdentifier=${teamId}`,
      CSC_LINK: 'certificate-fixture',
      CSC_KEY_PASSWORD: 'export-fixture',
      APPLE_ID: 'notarization@example.test',
      APPLE_APP_SPECIFIC_PASSWORD: 'notarization-fixture',
      APPLE_TEAM_ID: teamId,
      ...overrides
    }
  })
  const cleanedSigningDir = async () => {
    const temporary = (await readFile(signingDir, 'utf8')).trim()
    await expect(stat(temporary)).rejects.toMatchObject({ code: 'ENOENT' })
    return temporary
  }
  return { run, output, app, cleanedSigningDir, calls: async () => (await readFile(calls, 'utf8')).split('\n').filter(Boolean) }
}

function cleanupCalls(directory) {
  return [
    'security', 'list-keychains', '-d', 'user', '-s', '/original/Login Keychain', '/original/other',
    'security', 'delete-keychain', path.join(directory, 'signing.keychain-db')
  ]
}

it.skipIf(process.platform === 'win32').each([
  ['arm64', 'electron-builder.dev.cjs'],
  ['x64', 'electron-builder.release.cjs']
])('packages %s with distribution signing and validates the app ticket before returning', async (arch, config) => {
  const { run, output, app, calls, cleanedSigningDir } = await fixture(arch, config)
  expect(run().status).toBe(0)
  expect(await calls()).toEqual([
    'node', 'scripts/verify/verify-target.mjs', 'darwin', arch,
    'node', 'scripts/release/prepare-macos-signing-keychain.mjs',
    'npx', '--no-install', 'electron-builder', '--mac', `--${arch}`, '--publish', 'never',
    '--config', config, `--config.directories.output=${output}`,
    `--config.mac.identity=${teamId}`, '--config.mac.type=distribution', '--config.mac.notarize=true',
    'codesign', '--verify', '--deep', '--strict', '--verbose=2', app,
    'codesign', '--display', '--verbose=4', app,
    'xcrun', 'stapler', 'validate', app,
    ...cleanupCalls(await cleanedSigningDir())
  ])
})

it.skipIf(process.platform === 'win32').each([
  [{ CSC_LINK: '' }, 'Missing macOS signing credential: CSC_LINK'],
  [{ APPLE_APP_SPECIFIC_PASSWORD: '' }, 'Missing macOS signing credential: APPLE_APP_SPECIFIC_PASSWORD'],
  [{ APPLE_TEAM_ID: '-' }, 'APPLE_TEAM_ID must be a 10-character Apple Developer Team ID']
])('rejects missing or invalid credentials before invoking packaging tools', async (env, error) => {
  const { run, calls } = await fixture('arm64', 'electron-builder.dev.cjs')
  const result = run(env)
  expect(result.status).toBe(1)
  expect(result.stderr).toContain(error)
  expect(await calls()).toEqual([])
})

it.skipIf(process.platform === 'win32').each([
  'Signature=adhoc',
  'Authority=Developer ID Application: Other\nTeamIdentifier=ZZ99XX88YY',
  `Authority=Apple Development: Example\nTeamIdentifier=${teamId}`
])('rejects an app without the requested Developer ID signature', async signature => {
  const { run, calls } = await fixture('arm64', 'electron-builder.release.cjs')
  const result = run({ SIGNATURE: signature })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('not signed by the configured Developer ID Application team')
  expect(await calls()).not.toContain('xcrun')
})

it.skipIf(process.platform === 'win32').each(['node', 'prepare', 'npx', 'codesign', 'xcrun'])(
  'propagates failure from %s instead of allowing upload',
  async command => {
    const { run, calls, cleanedSigningDir } = await fixture('arm64', 'electron-builder.dev.cjs')
    expect(run({ FAIL_COMMAND: command }).status).toBe(17)
    if (command === 'node') return
    const directory = await cleanedSigningDir()
    if (command === 'prepare') {
      expect(await calls()).not.toContain('npx')
      return
    }
    const cleanup = cleanupCalls(directory)
    expect((await calls()).slice(-cleanup.length)).toEqual(cleanup)
  }
)

it.skipIf(process.platform === 'win32')('fails when the builder returns without producing an app', async () => {
  const { run, calls } = await fixture('arm64', 'electron-builder.dev.cjs', false)
  const result = run()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Expected exactly one packaged macOS app')
  expect(await calls()).not.toContain('codesign')
})
