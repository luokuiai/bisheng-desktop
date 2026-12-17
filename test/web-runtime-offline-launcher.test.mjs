import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, realpathSync, rmSync, symlinkSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import os from 'node:os'
import path from 'node:path'
import { test, onTestFinished } from 'vitest'
import { fileURLToPath } from 'node:url'
import { emptyState } from '../packages/dsh-desktop-enterprise/cloud-workbench-state.js'

const source = fileURLToPath(new URL('../build/web-runtime/dsh-offline.mjs', import.meta.url))
const cmd = fileURLToPath(new URL('../build/web-runtime/dsh-offline.cmd', import.meta.url))
const names = ['package.json', 'cordis.yml', 'cordis.patch.yml']
const require = createRequire(import.meta.url)

function fixture({ harness = false } = {}) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'offline runtime (test) ')))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  copyFileSync(source, path.join(root, 'dsh-offline.mjs'))
  copyFileSync(fileURLToPath(new URL('../build/web-runtime/system-proxy.mjs', import.meta.url)), path.join(root, 'system-proxy.mjs'))
  mkdirSync(path.join(root, 'profile'))
  copyFileSync(path.join(path.dirname(source), 'profile-package.json'), path.join(root, 'profile/package.json'))
  copyFileSync(path.join(path.dirname(source), 'cordis.patch.yml'), path.join(root, 'profile/cordis.patch.yml'))
  writeFileSync(path.join(root, 'profile/cordis.yml'), '[]')
  const scope = path.join(root, 'node_modules', '@deepseek-ai')
  mkdirSync(scope, { recursive: true })
  for (const name of harness ? ['dsh-app-boot', 'dsh'] : ['dsh-app-boot']) {
    const directory = path.dirname(require.resolve('@deepseek-ai/' + name + '/package.json'))
    symlinkSync(directory, path.join(scope, name), process.platform === 'win32' ? 'junction' : 'dir')
  }
  const entry = path.join(root, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
  if (!harness) {
    mkdirSync(path.dirname(entry), { recursive: true })
    writeFileSync(entry, `
      const { DSH_HOME, DSH_WEB_RUNTIME, DSH_TELEMETRY_DISABLED, NODE_TLS_REJECT_UNAUTHORIZED } = process.env
      console.log(JSON.stringify({
        args: process.argv.slice(2), home: DSH_HOME, flag: DSH_WEB_RUNTIME, cwd: process.cwd(),
        telemetry: DSH_TELEMETRY_DISABLED, tls: NODE_TLS_REJECT_UNAUTHORIZED
      }))
      process.exitCode = 23
    `)
  }
  const enterprise = path.join(root, 'node_modules', 'dsh-desktop-enterprise')
  mkdirSync(enterprise)
  writeFileSync(path.join(enterprise, 'package.json'), JSON.stringify({ type: 'module', exports: { './legacy-cloud-state': './legacy-cloud-state.js' } }))
  for (const name of ['legacy-cloud-state.js', 'cloud-workbench-state.js', 'cloud-record.js']) {
    copyFileSync(fileURLToPath(new URL('../packages/dsh-desktop-enterprise/' + name, import.meta.url)), path.join(enterprise, name))
  }
  return root
}

function run(root, ...args) {
  return spawnSync(process.execPath, [path.join(root, 'dsh-offline.mjs'), ...args], {
    encoding: 'utf8', cwd: root, timeout: 15000,
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: root, USERPROFILE: root,
      TMPDIR: root, TEMP: root, TMP: root, ALL_PROXY: 'http://127.0.0.1:1',
      DSH_TELEMETRY_DISABLED: '', NODE_TLS_REJECT_UNAUTHORIZED: '0'
    }
  })
}

test('initializes once and forwards arguments, environment and exit code', () => {
  const root = fixture()
  const result = run(root, 'web', '--name', 'hello world')
  assert.equal(result.status, 23, result.stderr)
  const { args, ...env } = JSON.parse(result.stdout)
  assert.deepEqual(env, { home: path.join(root, 'data'), flag: '1', cwd: root, telemetry: '1', tls: '1' })
  assert.deepEqual(args, ['web', '--patch', args[2], '--name', 'hello world'])
  assert.equal(path.basename(args[2]), 'policy.yml')
  assert.equal(existsSync(args[2]), false)
  const profile = path.join(root, 'data', 'profiles', 'web')
  for (const name of names) assert.deepEqual(readFileSync(path.join(profile, name)), readFileSync(path.join(root, 'profile', name)))
  writeFileSync(path.join(profile, 'cordis.yml'), 'user data')
  assert.deepEqual(JSON.parse(run(root, '--version').stdout).args, ['--version'])
  assert.equal(readFileSync(path.join(profile, 'cordis.yml'), 'utf8'), 'user data')
})

test('real Harness applies Web policy after legacy profile, home and CLI overrides without rewriting them', () => {
  const root = fixture({ harness: true })
  const profile = path.join(root, 'data/profiles/web/cordis.patch.yml')
  const home = path.join(root, 'data/cordis.patch.yml')
  const extra = path.join(root, 'custom.yml')
  const disabled = [
    'session-telemetry-otel', 'session-log-deepseek', 'ui-settings-session-log',
    'plugin-package-inventory-deepseek', 'desktop-product-telemetry', 'product-analytics',
    'llm-deepseek', 'llm-deepseek-account'
  ]
  function check(...args) {
    const result = run(root, ...args, '--dump-config')
    assert.equal(result.status, 0, result.stderr)
    const rows = parseEntryYaml(result.stdout)
    const row = id => {
      const matches = rows.filter(entry => entry.id === id)
      assert.equal(matches.length, 1, id)
      return matches[0]
    }
    for (const id of disabled) assert.equal(row(id).disabled, true, id)
    for (const id of ['webserver', 'session-log-download', 'llm-pi-ai', 'ui-settings-models', 'dsh-desktop-enterprise']) {
      assert.notEqual(row(id).disabled, true, id)
    }
    return row('ui-settings-models').config
  }
  assert.equal(check('web').credentialOnboarding, false)
  const legacy = '- insert:\n    - id: dsh-desktop-enterprise\n      name: dsh-desktop-enterprise\n'
  const overrides = JSON.stringify(disabled.map(id => ({ id, disabled: false })))
  const cli = '- id: llm-deepseek\n  disabled: false\n- id: ui-settings-models\n  config:\n    credentialOnboarding: true\n'
  writeFileSync(profile, legacy)
  writeFileSync(home, overrides)
  writeFileSync(extra, cli)
  assert.equal(check('--profile', 'web', '--patch', extra).credentialOnboarding, true)
  for (const [file, original] of [[profile, legacy], [home, overrides], [extra, cli]]) {
    assert.equal(readFileSync(file, 'utf8'), original)
  }
})

test('missing runtime or template fails before creating data', () => {
  const root = fixture()
  rmSync(path.join(root, 'profile', 'cordis.yml'))
  const result = run(root, 'web')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Initialization failed/)
  assert.throws(() => readFileSync(path.join(root, 'data', 'profiles', 'web', 'package.json')))
})

test('incomplete Web policy fails before profile initialization', () => {
  const root = fixture()
  const file = path.join(root, 'profile/cordis.patch.yml')
  const policy = parseEntryYaml(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify(policy.filter(row => row.id !== 'session-log-deepseek')))
  const result = run(root, '--profile=web', '--no-open')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /must disable session-log-deepseek/)
  assert.equal(existsSync(path.join(root, 'data')), false)
})

test('preserves incomplete existing profile and fails clearly', () => {
  const root = fixture()
  const profile = path.join(root, 'data', 'profiles', 'web')
  mkdirSync(profile, { recursive: true })
  writeFileSync(path.join(profile, 'package.json'), 'user data')
  const result = run(root, 'web')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Web profile is incomplete: cordis.yml/)
  assert.equal(readFileSync(path.join(profile, 'package.json'), 'utf8'), 'user data')
})

test('projects legacy cloud state before launching Harness and preserves its original bytes', () => {
  const root = fixture()
  const directory = path.join(root, 'data', 'desktop-workbenches')
  mkdirSync(directory, { recursive: true })
  const original = JSON.stringify({ revision: 4, state: { ...emptyState(), cloudWorkbenches: {}, cloudDevelopmentSessions: {} } })
  writeFileSync(path.join(directory, 'state.json'), original)
  const entry = path.join(root, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
  writeFileSync(entry, "const fs = require('node:fs'); const path = require('node:path'); const saved = JSON.parse(fs.readFileSync(path.join(process.env.DSH_HOME, 'desktop-workbenches/state.json'))); if ('cloudWorkbenches' in saved.state || saved.revision !== 5) process.exit(1)")
  const result = run(root, 'web')
  assert.equal(result.status, 0, result.stderr)
  assert.equal(readFileSync(path.join(directory, 'enterprise-cloud-v131.json'), 'utf8'), original)
})

test('Windows command shim delegates without blocks or package installation', () => {
  const text = readFileSync(cmd, 'utf8')
  assert.match(text, /"%~dp0node\\node.exe" "%~dp0dsh-offline.mjs" %\*/i)
  assert.match(text, /exit \/b %errorlevel%/i)
  assert.doesNotMatch(text, /npm|\n\s*if.*\(/i)
})
