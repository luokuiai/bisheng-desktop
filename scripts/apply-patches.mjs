import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const patchPackageBin = require.resolve('patch-package/index.js')
const dttPatchDir = path.join(root, 'patches-dtt')
const markerFile = path.join(root, 'node_modules', '.cache', 'dtt-patches-applied.json')

function computeDttDigest() {
  if (!existsSync(dttPatchDir)) return ''
  const hash = createHash('sha256')
  const files = readdirSync(dttPatchDir).filter(name => name.endsWith('.patch')).sort()
  for (const name of files) {
    hash.update(name)
    hash.update('\0')
    hash.update(readFileSync(path.join(dttPatchDir, name)))
  }
  return hash.digest('hex')
}

function runPatchPackage(args, { capture = false } = {}) {
  return spawnSync(process.execPath, [patchPackageBin, ...args], {
    cwd: root,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit'
  })
}

function reverseDttLayer() {
  if (!existsSync(dttPatchDir)) return { ok: true, stdout: '', stderr: '' }
  const files = readdirSync(dttPatchDir).filter(name => name.endsWith('.patch'))
  if (files.length === 0) return { ok: true, stdout: '', stderr: '' }
  const result = runPatchPackage(['--patch-dir', 'patches-dtt', '--reverse', '--error-on-fail'], { capture: true })
  return {
    ok: result.status === 0,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? ''
  }
}

function main() {
  const passthrough = process.argv.slice(2)
  const hasDttPatches = existsSync(dttPatchDir) && readdirSync(dttPatchDir).some(name => name.endsWith('.patch'))

  // Reverse any previously applied DTT overlay before running Pass 1 (patches/),
  // so idempotent re-runs of Pass 1 do not collide on overlapping minified lines.
  if (hasDttPatches && existsSync(markerFile)) {
    const reversed = reverseDttLayer()
    if (!reversed.ok) {
      if (reversed.stdout) process.stdout.write(reversed.stdout)
      if (reversed.stderr) process.stderr.write(reversed.stderr)
      process.exitCode = 1
      return
    }
    rmSync(markerFile, { force: true })
  }

  let pass1 = runPatchPackage(passthrough, { capture: hasDttPatches })
  if (pass1.status !== 0 && hasDttPatches) {
    // Handle existing node_modules where DTT overlays were present without a marker.
    if (reverseDttLayer().ok) {
      rmSync(markerFile, { force: true })
      pass1 = runPatchPackage(passthrough)
    } else {
      if (pass1.stdout) process.stdout.write(pass1.stdout)
      if (pass1.stderr) process.stderr.write(pass1.stderr)
      process.exitCode = pass1.status ?? 1
      return
    }
  } else if (hasDttPatches) {
    if (pass1.stdout) process.stdout.write(pass1.stdout)
    if (pass1.stderr) process.stderr.write(pass1.stderr)
  }

  if (pass1.status !== 0) {
    process.exitCode = pass1.status ?? 1
    return
  }

  if (!hasDttPatches) return

  const pass2 = runPatchPackage(['--patch-dir', 'patches-dtt', ...passthrough])
  if (pass2.status !== 0) {
    process.exitCode = pass2.status ?? 1
    return
  }

  mkdirSync(path.dirname(markerFile), { recursive: true })
  writeFileSync(markerFile, `${JSON.stringify({ sha256: computeDttDigest() }, null, 2)}\n`)
}

main()
