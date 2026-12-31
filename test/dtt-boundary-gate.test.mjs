import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { onTestFinished, test } from 'vitest'
import { checkDttBoundary, checkDttPaths, getDttUpstreamBase } from '../scripts/verify-dtt-boundary.mjs'

const script = fileURLToPath(new URL('../scripts/verify-dtt-boundary.mjs', import.meta.url))
const overrides = fileURLToPath(new URL('../scripts/dtt-upstream-overrides.mjs', import.meta.url))

function fixture({ createTag = true } = {}) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'dtt-boundary-gate-'))
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim()
  const put = (file, text = 'content\n') => {
    mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true })
    writeFileSync(path.join(cwd, file), text)
  }
  git('init', '-b', 'main')
  git('config', 'user.name', 'DTT Boundary Fixture')
  git('config', 'user.email', 'dtt-boundary@example.invalid')
  git('config', 'core.filemode', 'true')
  git('config', 'core.autocrlf', 'false')
  put('.gitignore', 'node_modules/\ntmp/\n.tmp/\n')
  put('patches/upstream.patch', 'upstream\n')
  put('packages/dsh-desktop-client-ui/client.js', 'upstream\n')
  put('src/host/entry.ts', 'upstream\n')
  put('src/main/shell/app.ts', 'upstream\n')
  put('packages/dsh-desktop-office/client.js', 'upstream\n')
  git('add', '.')
  git('commit', '-m', 'upstream baseline v1.4.2')
  if (createTag) git('tag', 'v1.4.2')
  const check = (upstreamBase = 'v1.4.2') => checkDttBoundary({ cwd, upstreamBase })
  return { cwd, git, put, check }
}

test('default baseline resolves v1.4.2 tag and fails closed on missing or shell-bearing refs', () => {
  const missing = fixture({ createTag: false })
  assert.throws(() => getDttUpstreamBase(missing.cwd), /无法验证上游 Tag 基准/)

  const valid = fixture({ createTag: true })
  assert.equal(getDttUpstreamBase(valid.cwd).ref, 'v1.4.2')

  const marker = path.join(valid.cwd, 'injected')
  for (const ref of ['HEAD; touch ' + marker, '$(touch ' + marker + ')', '--help', '', 'HEAD\n']) {
    const result = spawnSync(process.execPath, [script], {
      cwd: valid.cwd,
      env: { ...process.env, DTT_UPSTREAM_BASE: ref },
      encoding: 'utf8'
    })
    assert.equal(result.status, 1)
    assert.equal(existsSync(marker), false)
  }
})

test('allows DTT-owned packages, overlay patches, release workflow, and tests', () => {
  const f = fixture()
  f.put('packages/dtt-desktop-ui/client.js', 'dtt ui\n')
  f.put('packages/dtt-desktop-enterprise/package.json', '{}\n')
  f.put('patches-dtt/dtt.patch', 'overlay\n')
  f.put('.github/workflows/dtt-release.yml', 'on:\n  push:\n    tags: ["dtt-v*"]\n')
  f.put('.github/workflows/dtt-verify-boundary.yml', 'on:\n  pull_request:\n    branches: ["dtt**"]\n')
  f.put('CLAUDE.md', '@AGENTS.md\n')
  f.put('docs/dtt-fork-sync-standards.md', '# standards\n')
  f.put('.agents/skills/upstream-tag-sync/SKILL.md', '# skill\n')
  f.put('test/dtt-feature.test.ts', 'test\n')
  const result = f.check()
  assert.deepEqual(result.illegalFiles, [])
  assert.deepEqual(result.zeroDriftViolations, [])
})

test('allows desktop source trees, brand animations and the pinned UI dependency only at their owned paths', () => {
  const f = fixture()
  for (const file of [
    'packages/dsh-client-ui-source/ui-action-cards/locale/en.json',
    'packages/dsh-web-frontend-source/src/main.ts',
    'packages/vendor/README.md',
    'packages/vendor/luokui-ui-1.2.0-9f3637f2646b.tgz',
    'build/dsh-loader.gif',
    'build/dsh-loader-dark.gif',
    'build/startup-whale.gif'
  ]) f.put(file)
  f.git('add', '.')
  f.git('commit', '-m', 'Import desktop UI and brand assets')
  assert.deepEqual(f.check().illegalFiles, [])

  const rejected = [
    'build/dsh-loader-extra.gif',
    'build/startup-whale.gif.js',
    'packages/dsh-client-ui-source-other/client.js',
    'packages/dsh-desktop-client-ui/client.js',
    'packages/dsh-web-frontend-source.bak/src/main.ts',
    'packages/vendor/luokui-ui-1.2.0-000000000000.tgz',
    'packages/vendor/other.tgz'
  ]
  for (const file of rejected) f.put(file)
  assert.deepEqual(f.check().illegalFiles, rejected)
})

test('rejects committed, staged, working, and untracked edits in zero-drift zones', () => {
  const f = fixture()
  for (const [file, stagedText, restoredText] of [
    ['patches/upstream.patch', 'dirty patch\n', 'upstream\n'],
    ['packages/dsh-desktop-client-ui/client.js', 'dirty client\n', 'upstream\n'],
    ['src/host/entry.ts', 'dirty host\n', 'upstream\n']
  ]) {
    f.put(file, stagedText)
    assert.deepEqual(f.check().zeroDriftViolations, [file])
    f.git('add', file)
    f.put(file, restoredText)
    assert.deepEqual(f.check().zeroDriftViolations, [file])
    f.put(file, stagedText)
    f.git('add', file)
    f.git('commit', '-m', 'touch ' + file)
    assert.deepEqual(f.check().zeroDriftViolations, [file])
    f.git('reset', '--hard', 'v1.4.2')
  }

  f.put('patches/untracked-extra.patch', 'extra\n')
  assert.deepEqual(f.check().zeroDriftViolations, ['patches/untracked-extra.patch'])
})

test('rejects unapproved upstream core edits and hidden staged drift even with restored worktree bytes', () => {
  const f = fixture()
  f.put('packages/dsh-desktop-office/client.js', 'local change\n')
  assert.deepEqual(f.check().illegalFiles, ['packages/dsh-desktop-office/client.js'])

  f.git('add', 'packages/dsh-desktop-office/client.js')
  f.put('packages/dsh-desktop-office/client.js', 'upstream\n')
  assert.deepEqual(f.check().illegalFiles, ['packages/dsh-desktop-office/client.js'])
})

test('accepts reviewed override OID and rejects even when zero-drift pattern matches checkDttPaths', async () => {
  assert.deepEqual(
    checkDttPaths(['patches/upstream.patch'], { approvedOverrides: new Set(['patches/upstream.patch']) }),
    ['patches/upstream.patch']
  )

  const f = fixture()
  const reviewedText = readFileSync(new URL('../src/main/shell/app.ts', import.meta.url), 'utf8')
  f.put('src/main/shell/app.ts', reviewedText)
  f.put('scripts/verify-dtt-boundary.mjs', readFileSync(script, 'utf8'))
  f.put('scripts/dtt-upstream-overrides.mjs', readFileSync(overrides, 'utf8'))
  f.git('add', '.')
  f.git('commit', '-m', 'apply reviewed app.ts and boundary gate')

  const pass = spawnSync(process.execPath, [path.join(f.cwd, 'scripts/verify-dtt-boundary.mjs')], {
    cwd: f.cwd,
    env: { ...process.env, DTT_UPSTREAM_BASE: 'v1.4.2' },
    encoding: 'utf8'
  })
  assert.equal(pass.status, 0, pass.stderr)
  assert.match(pass.stdout, /DTT 二级定制边界检查通过/)

  f.put('src/main/shell/app.ts', reviewedText + '// unreviewed drift\n')
  const fail = spawnSync(process.execPath, [path.join(f.cwd, 'scripts/verify-dtt-boundary.mjs')], {
    cwd: f.cwd,
    env: { ...process.env, DTT_UPSTREAM_BASE: 'v1.4.2' },
    encoding: 'utf8'
  })
  assert.equal(fail.status, 1)
  assert.match(fail.stderr, /src\/main\/shell\/app\.ts/)
})
