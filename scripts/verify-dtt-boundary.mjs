import { execFileSync } from 'node:child_process'
import { lstatSync, readlinkSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DTT_LEGACY_DELETIONS, DTT_UPSTREAM_OVERRIDE_BY_FILE } from './dtt-upstream-overrides.mjs'

// Zones that must remain 100% identical to the upstream release tag; no overrides allowed.
export const ZERO_DRIFT_PATTERNS = [
  /^patches\//,
  /^packages\/dsh-desktop-client-ui\//,
  /^src\/host\//
]

// Paths owned by the DTT secondary fork (isolation packages, overlay patches, release/CI workflows, tests, docs).
export const DTT_ALLOWED_PATTERNS = [
  /^packages\/(?:dsh-client-ui-source|dsh-web-frontend-source)\//,
  /^packages\/vendor\/(?:README\.md|luokui-ui-1\.2\.0-9f3637f2646b\.tgz)$/,
  /^build\/(?:dsh-loader(?:-dark)?|startup-whale)\.gif$/,
  /^packages\/dtt-desktop-ui\//,
  /^packages\/dtt-desktop-enterprise\//,
  /^packages\/dsh-desktop-enterprise\//,
  /^patches-dtt\//,
  /^\.github\/workflows\/(?:dtt-release|dtt-verify-boundary|desktop-build|bisheng-ci|verify-boundary)\.yml$/,
  /^\.github\/scripts\//,
  /^build\/(?:bisheng-|app-icon|brand-mark|icon\.|logo-|dsh-desktop(?:-safe)?\.patch\.yml|installer\.nsh|mac-update-installer\.sh|plugin-recovery\.html|safe-mode\.html|web-import\.html|web-runtime\/)/,
  /^(?:openspec|\.agents|docs|scripts|test)\//,
  /^(?:CLAUDE\.md|package\.json|package-lock\.json|tsconfig\.node\.json|vitest\.config\.ts|electron\.vite\.config\.ts|electron-builder(?:\.[^/]+)?\.cjs|\.npmrc)$/
]

function git(cwd, args, input) {
  return execFileSync('git', args, { cwd, input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] })
}

const splitPaths = text => text.split('\0').filter(Boolean)

export function getDttUpstreamBase(cwd, upstreamBase = process.env.DTT_UPSTREAM_BASE) {
  const ref = upstreamBase === undefined ? 'v1.4.2' : upstreamBase
  if (!ref || ref.startsWith('-') || /[\0\r\n]/.test(ref)) throw new Error('无效 DTT_UPSTREAM_BASE')
  try {
    const commit = git(cwd, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}']).trim()
    return { ref, commit }
  } catch {
    throw new Error('无法验证上游 Tag 基准 ' + JSON.stringify(ref) + '；请确保 v1.4.2 tag 存在或显式设置 DTT_UPSTREAM_BASE。')
  }
}

export function collectChanges({ cwd = process.cwd(), upstreamBase = process.env.DTT_UPSTREAM_BASE } = {}) {
  cwd = git(cwd, ['rev-parse', '--show-toplevel']).trim()
  const base = getDttUpstreamBase(cwd, upstreamBase)
  try {
    git(cwd, ['merge-base', base.commit, 'HEAD'])
  } catch {
    throw new Error('上游基准与 HEAD 无法计算 merge-base；请检查 fetch 深度与基准 ref。')
  }
  const diff = (...args) => splitPaths(git(cwd, ['diff', '--no-ext-diff', '--no-renames', '--name-only', '-z', ...args, '--']))
  const committed = diff(base.commit, 'HEAD')
  const staged = diff('--cached', 'HEAD')
  const working = diff()
  const untracked = splitPaths(git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']))
    .filter(file => !file.startsWith('.tmp/'))
  const files = [...new Set([...committed, ...staged, ...working, ...untracked])].sort()
  return { cwd, base, files, staged, working, untracked }
}

function treeEntries(cwd, commit) {
  return new Map(splitPaths(git(cwd, ['ls-tree', '-r', '-z', commit])).map(record => {
    const tab = record.indexOf('\t')
    const [mode, type, oid] = record.slice(0, tab).split(' ')
    return [record.slice(tab + 1), { mode, type, oid }]
  }))
}

function indexEntries(cwd) {
  const entries = new Map()
  for (const record of splitPaths(git(cwd, ['ls-files', '--stage', '-z']))) {
    const tab = record.indexOf('\t')
    const [mode, oid, stage] = record.slice(0, tab).split(' ')
    const file = record.slice(tab + 1)
    entries.set(file, stage === '0' ? { mode, oid, type: mode === '160000' ? 'commit' : 'blob' } : { type: 'unmerged' })
  }
  return entries
}

function worktreeEntry(cwd, file) {
  const absolute = path.join(cwd, file)
  let stat
  try {
    stat = lstatSync(absolute)
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined
    throw error
  }
  if (!stat.isFile() && !stat.isSymbolicLink()) return { type: 'unsupported' }
  const mode = stat.isSymbolicLink() ? '120000' : stat.mode & 0o111 ? '100755' : '100644'
  const oid = (stat.isSymbolicLink()
    ? git(cwd, ['hash-object', '--no-filters', '--stdin'], readlinkSync(absolute, { encoding: 'buffer' }))
    : git(cwd, ['hash-object', '--no-filters', '--', absolute])).trim()
  return { mode, type: 'blob', oid }
}

function sameEntry(left, right) {
  if (!left || !right) return left === right
  return left.type === right.type && left.mode === right.mode && left.oid === right.oid
}

export function checkDttPaths(files, { upstreamMatches = new Set(), legacyDeletions = new Set(), approvedOverrides = new Set() } = {}) {
  return files.filter(file => {
    if (file === '.tmp' || file.startsWith('.tmp/')) return true
    if (ZERO_DRIFT_PATTERNS.some(pattern => pattern.test(file))) return !upstreamMatches.has(file)
    return !DTT_ALLOWED_PATTERNS.some(pattern => pattern.test(file)) && !legacyDeletions.has(file) && !upstreamMatches.has(file) && !approvedOverrides.has(file)
  })
}

function isExactOverride(actual, indexEntry, expected, isStaged) {
  const expectedEntry = { type: 'blob', mode: expected.mode ?? '100644', oid: expected.oid }
  return sameEntry(actual, expectedEntry) && (!isStaged || sameEntry(indexEntry, expectedEntry))
}

export function checkDttBoundary(options = {}) {
  const changes = collectChanges(options)
  const baseline = treeEntries(changes.cwd, changes.base.commit)
  const index = indexEntries(changes.cwd)
  const staged = new Set(changes.staged)
  const untracked = new Set(changes.untracked)
  const upstreamMatches = new Set()
  const approvedOverrides = new Set()
  const legacyDeletions = new Set()
  const zeroDriftViolations = []

  for (const file of changes.files) {
    const actual = worktreeEntry(changes.cwd, file)
    const isZeroDrift = ZERO_DRIFT_PATTERNS.some(pattern => pattern.test(file))
    if (!isZeroDrift && DTT_ALLOWED_PATTERNS.some(pattern => pattern.test(file))) continue

    const matchesBaseline = !untracked.has(file) && sameEntry(actual, baseline.get(file)) && (!staged.has(file) || sameEntry(index.get(file), baseline.get(file)))
    if (matchesBaseline) {
      upstreamMatches.add(file)
      continue
    }

    if (isZeroDrift) {
      zeroDriftViolations.push(file)
      continue
    }

    if (DTT_LEGACY_DELETIONS.has(file) && !actual && (!staged.has(file) || !index.has(file))) {
      legacyDeletions.add(file)
      continue
    }

    const expected = DTT_UPSTREAM_OVERRIDE_BY_FILE.get(file)
    if (expected && isExactOverride(actual, index.get(file), expected, staged.has(file))) {
      approvedOverrides.add(file)
    }
  }

  return {
    ...changes,
    approvedOverrides,
    zeroDriftViolations,
    illegalFiles: checkDttPaths(changes.files, { upstreamMatches, legacyDeletions, approvedOverrides })
  }
}

export function run() {
  try {
    const result = checkDttBoundary()
    console.log('🔍 [DTT Boundary Gatekeeper] 已验证上游基准 ' + result.base.ref + ' (' + result.base.commit + ')')
    if (result.illegalFiles.length) {
      if (result.zeroDriftViolations.length) {
        console.error('❌ 零漂移核心目录发生改动（请改用 packages/dtt-* 或 patches-dtt/）：')
        for (const file of result.zeroDriftViolations) console.error('  🚫 ' + JSON.stringify(file))
      }
      const otherIllegal = result.illegalFiles.filter(file => !result.zeroDriftViolations.includes(file))
      if (otherIllegal.length) {
        console.error('❌ 未登记的非 DTT 专属目录改动或 OID 不匹配：')
        for (const file of otherIllegal) console.error('  ⛔ ' + JSON.stringify(file))
      }
      return 1
    }
    console.log('✅ DTT 二级定制边界检查通过，共检查 ' + result.files.length + ' 个变更文件（已登记覆盖 ' + result.approvedOverrides.size + ' 个）。')
    return 0
  } catch (error) {
    console.error('❌ [DTT Boundary Gatekeeper] ' + error.message)
    return 1
  }
}

function isMainEntry() {
  if (!process.argv[1]) return false
  try {
    return realpathSync(path.resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  }
}

if (isMainEntry()) process.exitCode = run()
