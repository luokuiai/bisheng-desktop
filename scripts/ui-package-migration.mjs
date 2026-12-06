import { readdir, readFile, access } from 'node:fs/promises'
import { resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const UI_PREFIX = '@deepseek-ai/dsh-client-ui-'
const root = fileURLToPath(new URL('../', import.meta.url))

async function exists(path) {
  try {
    await access(path)
    return true
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

async function json(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

// Scan package manifests, including extensions/ui-cordis rather than assuming
// that every UI package lives beneath packages/client.
async function packagesAt(directory) {
  const packages = new Map()
  async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes: true })
    if (entries.some(entry => entry.name === 'package.json' && entry.isFile())) {
      const manifest = await json(resolve(directory, 'package.json'))
      if (typeof manifest.name === 'string' && manifest.name.startsWith(UI_PREFIX)) {
        if (packages.has(manifest.name)) throw new Error(`Duplicate UI package: ${manifest.name}`)
        packages.set(manifest.name, { manifest, directory })
      }
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || ['node_modules', 'lib', 'dist'].includes(entry.name)) continue
      await visit(resolve(directory, entry.name))
    }
  }
  await visit(directory)
  return packages
}

function exportTargets(value) {
  if (typeof value === 'string') return [value]
  if (!value || typeof value !== 'object') return []
  return Object.values(value).flatMap(exportTargets)
}

export async function inspectUiMigration({ desktopRoot, sourceRoot }) {
  const desktop = await json(resolve(desktopRoot, 'package.json'))
  const packages = await packagesAt(sourceRoot)
  const direct = Object.entries(desktop.dependencies ?? {}).filter(([name]) => name.startsWith(UI_PREFIX))
  const required = new Set(direct.map(([name]) => name))
  const queue = [...required]
  // Include module graph edges and package dependencies. devDependencies are
  // build inputs, not evidence that a UI plugin is active in the module graph.
  for (const name of queue) {
    const entry = packages.get(name)
    if (!entry) continue
    const { manifest } = entry
    const edges = [
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.peerDependencies ?? {}),
      ...(manifest.dsh?.client?.inject ?? []),
      ...(manifest.dsh?.client?.external ?? []),
      ...(manifest.dsh?.client?.inline ?? []),
    ]
    for (const edge of edges) {
      const dependency = edge.startsWith('@') ? edge.split('/').slice(0, 2).join('/') : edge.split('/')[0]
      if (!dependency.startsWith(UI_PREFIX) || required.has(dependency)) continue
      required.add(dependency)
      queue.push(dependency)
    }
  }
  const patchDirectory = resolve(desktopRoot, 'patches')
  const patches = await exists(patchDirectory) ? (await readdir(patchDirectory)).filter(name => name.startsWith('@deepseek-ai+dsh-client-ui-') && name.endsWith('.patch')).sort() : []
  const items = []
  for (const name of [...required].sort()) {
    const entry = packages.get(name)
    if (!entry) {
      items.push({ name, source: null, blockers: ['missing-source'] })
      continue
    }
    const { manifest, directory } = entry
    const blockers = []
    if (!await exists(resolve(directory, 'src'))) blockers.push('missing-src-directory')
    const targets = new Set([
      ...exportTargets(manifest.exports?.['.']),
      ...exportTargets(manifest.exports?.['./client']),
      ...(manifest.main ? [manifest.main] : []),
    ])
    for (const target of targets) {
      if (!await exists(resolve(directory, target))) blockers.push(`missing-export:${target}`)
    }
    const workspaceDependencies = []
    for (const section of ['dependencies', 'peerDependencies', 'optionalDependencies', 'devDependencies']) {
      for (const [dependency, version] of Object.entries(manifest[section] ?? {})) {
        if (typeof version === 'string' && version.startsWith('workspace:') && !packages.has(dependency)) {
          workspaceDependencies.push(`${section}:${dependency}`)
        }
      }
    }
    items.push({ name, source: relative(sourceRoot, directory), version: manifest.version, blockers, externalWorkspaceDependencies: workspaceDependencies.sort() })
  }
  return {
    sourcePackageCount: packages.size,
    directDependencyCount: direct.length,
    requiredPackageCount: required.size,
    ready: items.every(item => item.blockers.length === 0),
    // Patches and static shell assembly require separate behavioral validation.
    dependencySwitchVerified: false,
    patches,
    items,
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sourceRoot = process.argv[2]
  if (!sourceRoot) {
    console.error('Usage: npm run ui:migration:check -- <dsh-client-ui checkout>')
    process.exitCode = 2
  } else {
    const report = await inspectUiMigration({ desktopRoot: root, sourceRoot: resolve(sourceRoot) })
    console.log(JSON.stringify(report, null, 2))
    if (!report.ready) process.exitCode = 1
  }
}
