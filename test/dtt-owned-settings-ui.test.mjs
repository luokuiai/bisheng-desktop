import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { onTestFinished, test } from 'vitest'
import { projectClient } from '../scripts/prepare-owned-settings-ui.mjs'

const entry = 'lib/client.js'
const chunk = 'lib/client.lazy.js'
const inputs = {
  [entry]: 'entry-A',
  [chunk]: 'chunk-A',
  'package.json': '{}',
  'lib/index.js': 'host-A',
  'lib/types/index.d.ts': 'export {}',
  'lib/styles/font.bin': Buffer.from([0, 255, 1]),
  'locale/en.json': '{}'
}

function tempRoot() {
  const root = mkdtempSync(path.join(tmpdir(), 'dtt-ui-projection-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  return root
}

async function fixture() {
  const root = tempRoot()
  const target = path.join(root, 'generated')
  const installed = path.join(root, 'installed')
  mkdirSync(installed)
  const source = file => path.join(target, file)
  const live = file => path.join(installed, file)
  const compatibility = {
    chunks: { 'client.lazy.js': 'lazy.ts' }, hostEntry: 'index.ts', assets: ['styles']
  }
  const publish = () => projectClient(target, installed, compatibility)
  for (const [file, bytes] of Object.entries(inputs)) {
    mkdirSync(path.dirname(source(file)), { recursive: true })
    writeFileSync(source(file), bytes)
  }
  await publish()
  const stamp = file => {
    const { ino, size, mtimeNs, ctimeNs } = statSync(live(file), { bigint: true })
    return { ino, size, mtimeNs, ctimeNs }
  }
  for (const file of Object.keys(inputs)) {
    assert.deepEqual(readFileSync(live(file)), readFileSync(source(file)))
    // Backdate the live files so replacement is observable on coarse filesystems.
    utimesSync(live(file), 1_700_000_000, 1_700_000_000)
  }
  return { source, live, publish, stamp, compatibility }
}

test('identical rebuilt files preserve the running client and its HMR revision', async () => {
  const { source, publish, stamp } = await fixture()
  const snapshot = () => Object.keys(inputs).map(stamp)
  const before = snapshot()
  for (const [file, bytes] of Object.entries(inputs)) writeFileSync(source(file), bytes)
  await publish()
  assert.deepEqual(snapshot(), before)
})

test('same-size changes and missing files are repaired without republishing unrelated modules', async () => {
  const { source, live, publish, stamp } = await fixture()
  const original = stamp(entry)
  const lazy = stamp(chunk)
  writeFileSync(source('lib/index.js'), 'host-B')
  rmSync(live('locale/en.json'))
  await publish()
  assert.equal(readFileSync(live('lib/index.js'), 'utf8'), 'host-B')
  assert.equal(readFileSync(live('locale/en.json'), 'utf8'), '{}')
  assert.deepEqual(stamp(entry), original)
  writeFileSync(source(entry), 'entry-B')
  await publish()
  assert.equal(readFileSync(live(entry), 'utf8'), 'entry-B')
  assert.notDeepEqual(stamp(entry), original)
  assert.deepEqual(stamp(chunk), lazy)
})

test('changing only a lazy chunk refreshes the watched entry exactly once', async () => {
  const { source, live, publish, stamp } = await fixture()
  const before = stamp(entry)
  writeFileSync(source(chunk), 'chunk-B')
  await publish()
  assert.equal(readFileSync(live(chunk), 'utf8'), 'chunk-B')
  assert.equal(readFileSync(live(entry), 'utf8'), inputs[entry])
  const updated = stamp(entry)
  assert.notEqual(updated.mtimeNs, before.mtimeNs)
  await publish()
  assert.deepEqual(stamp(entry), updated)
})

test('interrupted publication refreshes the entry on retry even when the chunk already matches', async () => {
  const { source, live, publish, stamp, compatibility } = await fixture()
  const before = stamp(entry)
  writeFileSync(source(chunk), 'chunk-B')
  // Kill only the child after a real chunk rename, bypassing all JS cleanup.
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import fs from 'node:fs/promises'
    import { syncBuiltinESMExports } from 'node:module'
    const rename = fs.rename
    fs.rename = async (from, to) => {
      await rename(from, to)
      if (to === process.argv[4]) process.exit(37)
    }
    syncBuiltinESMExports()
    const { projectClient } = await import(process.argv[1])
    await projectClient(process.argv[2], process.argv[3], JSON.parse(process.argv[5]))
  `, new URL('../scripts/prepare-owned-settings-ui.mjs', import.meta.url).href,
  source(''), live(''), live(chunk), JSON.stringify(compatibility)], { encoding: 'utf8' })
  assert.equal(child.status, 37, child.stderr)
  assert.equal(readFileSync(live(chunk), 'utf8'), 'chunk-B')
  assert.deepEqual(stamp(entry), before)
  const lazy = stamp(chunk)
  await publish()
  const updated = stamp(entry)
  assert.notEqual(updated.mtimeNs, before.mtimeNs)
  assert.deepEqual(stamp(chunk), lazy)
  assert.equal(readFileSync(live(entry), 'utf8'), inputs[entry])
  assert.deepEqual(readdirSync(live(''), { recursive: true }).filter(file => file.includes('.desktop-next')), [])
  await publish()
  assert.deepEqual(stamp(entry), updated)
})

test('the CLI still publishes from a symlinked checkout', () => {
  const root = tempRoot()
  const scripts = path.join(root, 'scripts')
  const packages = path.join(root, 'packages', 'dsh-client-ui-source')
  const source = path.join(packages, 'fixture')
  const installed = path.join(root, 'node_modules', 'fixture')
  const alias = path.join(root, 'alias')
  mkdirSync(scripts)
  mkdirSync(path.join(source, 'src', 'client'), { recursive: true })
  mkdirSync(installed, { recursive: true })
  for (const file of ['prepare-owned-settings-ui.mjs', 'owned-document-preview-assets.mjs', 'publish-workspace-assets.mjs']) {
    copyFileSync(new URL(`../scripts/${file}`, import.meta.url), path.join(scripts, file))
  }
  const kind = process.platform === 'win32' ? 'junction' : 'dir'
  for (const dep of ['esbuild', 'lightningcss', 'proper-lockfile']) {
    symlinkSync(fileURLToPath(new URL(`../node_modules/${dep}`, import.meta.url)), path.join(root, 'node_modules', dep), kind)
  }
  symlinkSync(scripts, alias, kind)
  writeFileSync(path.join(root, 'package.json'), '{"version":"1","build":{"productName":"fixture"}}')
  writeFileSync(path.join(packages, 'desktop-modules.json'), '{"clients":["fixture"]}')
  writeFileSync(path.join(packages, 'LICENSE'), 'test')
  writeFileSync(path.join(installed, 'package.json'), '{"name":"fixture","version":"1"}')
  writeFileSync(path.join(source, 'package.json'), '{"name":"fixture","version":"1","dsh":{"client":"lib/client.js"}}')
  writeFileSync(path.join(source, 'desktop-build.json'), '{"chunks":{"client.lazy.js":"client/lazy.ts"}}')
  writeFileSync(path.join(source, 'src/client/index.ts'), 'export const main = 1')
  writeFileSync(path.join(source, 'src/client/lazy.ts'), 'export const lazy = 2')
  writeFileSync(path.join(scripts, 'check-owned-settings-ui.mjs'), `
    import { mkdirSync } from 'node:fs'
    import path from 'node:path'
    mkdirSync(path.join(process.argv[3].slice('--output='.length), 'fixture', 'src'), { recursive: true })
  `)
  const child = spawnSync(process.execPath, [path.join(alias, 'prepare-owned-settings-ui.mjs')], { cwd: root, encoding: 'utf8' })
  assert.equal(child.status, 0, child.stderr)
  for (const file of [entry, chunk, 'package.json']) {
    assert.deepEqual(readFileSync(path.join(installed, file)), readFileSync(path.join(root, '.build', 'owned-settings-ui', 'fixture', file)))
  }
  assert.equal(JSON.parse(readFileSync(path.join(installed, 'package.json'))).dsh.client, entry)
})

test('incomplete builds and invalid destinations fail before replacing live files', async () => {
  const { source, live, publish, stamp } = await fixture()
  const before = stamp(entry)
  writeFileSync(source('package.json'), '{"version":"2"}')
  rmSync(source(chunk))
  await assert.rejects(publish(), { code: 'ENOENT' })
  writeFileSync(source(chunk), 'chunk-B')
  rmSync(live(chunk))
  mkdirSync(live(chunk))
  await assert.rejects(publish(), /Expected a regular UI file/)
  assert.equal(readFileSync(live('package.json'), 'utf8'), '{}')
  assert.deepEqual(stamp(entry), before)
  assert.deepEqual(readdirSync(live('')).filter(name => name.startsWith('.desktop-next-')), [])
})
