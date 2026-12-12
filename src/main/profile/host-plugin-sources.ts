import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isMap, isScalar, isSeq, parseDocument } from 'yaml'
import { readDisabledHostPlugins } from './host-plugin-state'

const PACKAGE_SPECIFIER = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9._-]+)*$/i

interface HostPluginName {
  name: string
  start: number
  end: number
}

/** Only insertion names are host-owned sources. Config values and Profile
 * bundles must retain their own resolution base. Keep source offsets so the
 * generated patch preserves comments and !!js expressions verbatim.
 */
function hostPluginNames(source: string): HostPluginName[] {
  const document = parseDocument(source, { logLevel: 'silent' })
  if (document.errors.length > 0) throw document.errors[0]
  if (!isSeq(document.contents)) return []
  const names: HostPluginName[] = []
  for (const row of document.contents.items) {
    if (!isMap(row)) continue
    const inserted = row.get('insert', true)
    if (!isSeq(inserted)) continue
    for (const entry of inserted.items) {
      if (!isMap(entry)) continue
      const name = entry.get('name', true)
      if (!isScalar(name) || typeof name.value !== 'string' || !PACKAGE_SPECIFIER.test(name.value)) continue
      if (!name.range) throw new Error(`Missing source range for Desktop plugin ${name.value}`)
      names.push({ name: name.value, start: name.range[0], end: name.range[1] })
    }
  }
  return names
}

export function hostInsertedPluginNames(source: string, disabled: readonly string[] = []): string[] {
  const omitted = new Set(disabled)
  return hostPluginNames(source).map(({ name }) => name).filter((name) => !omitted.has(name))
}

function withoutDisabledInsertions(source: string, disabled: readonly string[]): string {
  if (disabled.length === 0) return source
  const document = parseDocument(source, { logLevel: 'silent' })
  if (document.errors.length > 0) throw document.errors[0]
  if (!isSeq(document.contents)) return source
  const omitted = new Set(disabled)
  let changed = false
  document.contents.items = document.contents.items.filter((row) => {
    if (!isMap(row)) return true
    const inserted = row.get('insert', true)
    if (!isSeq(inserted)) return true
    const kept = inserted.items.filter((entry) => {
      if (!isMap(entry)) return true
      const name = entry.get('name')
      return typeof name !== 'string' || !omitted.has(name)
    })
    if (kept.length === inserted.items.length) return true
    changed = true
    inserted.items = kept
    return kept.length > 0
  })
  return changed ? String(document) : source
}

/**
 * A development checkout may share `node_modules` with another checkout (for
 * example a junction to the primary clone). Resolve from this checkout's own
 * `packages/` first so edited host plugins run instead of the linked copy.
 * Packaged installations have no `packages/` directory beside app.asar, so
 * they keep resolving from the installation anchor.
 */
async function localPackageEntry(root: string, name: string): Promise<string | undefined> {
  const directory = join(root, 'packages', name)
  let manifestText: string
  try {
    manifestText = await readFile(join(directory, 'package.json'), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  let manifest: unknown
  try {
    manifest = JSON.parse(manifestText)
  } catch (cause) {
    throw new Error(`Desktop host plugin manifest is not valid JSON: ${join(directory, 'package.json')}`, { cause })
  }
  if (typeof manifest !== 'object' || manifest === null) return undefined
  const record = manifest as Record<string, unknown>
  if (record.name !== name) return undefined
  let entry = 'index.js'
  const exported = record.exports
  if (typeof exported === 'string') {
    entry = exported
  } else if (typeof exported === 'object' && exported !== null) {
    const rootExport = (exported as Record<string, unknown>)['.']
    if (typeof rootExport === 'string') {
      entry = rootExport
    } else if (typeof rootExport === 'object' && rootExport !== null) {
      const defaultExport = (rootExport as Record<string, unknown>).default
      if (typeof defaultExport === 'string') entry = defaultExport
    }
  } else if (typeof record.main === 'string') {
    entry = record.main
  }
  return pathToFileURL(join(directory, entry)).href
}

/** Resolve Desktop insertions from this installation, even when a Profile
 * contains a market package with the same name. Loader overrides cannot
 * change a row's source after insertion; the client graph uses this URL too.
 */
export async function prepareHostPluginSourcesPatch(
  dshHome: string,
  desktopPatchPath: string,
  hostModuleAnchor: string,
  localPackageRoot?: string
): Promise<string> {
  const original = await readFile(desktopPatchPath, 'utf8')
  const source = withoutDisabledInsertions(
    original,
    await readDisabledHostPlugins(dshHome)
  )
  const names = hostPluginNames(source)
  if (names.length === 0 && source === original) return desktopPatchPath
  // Packaged patches live in resources, while dependencies live in app.asar.
  // Use the same installation anchor as Harness itself.
  const resolveHost = createRequire(hostModuleAnchor).resolve
  let text = source
  for (const { name, start, end } of names.reverse()) {
    let sourceUrl: string
    try {
      sourceUrl = (localPackageRoot ? await localPackageEntry(localPackageRoot, name) : undefined) ??
        pathToFileURL(resolveHost(name)).href
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause)
      throw new Error(`Desktop host plugin source resolution failed for ${name} from ${hostModuleAnchor}: ${detail}`, { cause })
    }
    text = text.slice(0, start) + JSON.stringify(sourceUrl) + text.slice(end)
  }
  const outputPath = join(dshHome, 'desktop-host-sources.patch.yml')
  try {
    if (await readFile(outputPath, 'utf8') === text) return outputPath
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const temporary = `${outputPath}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, text, 'utf8')
    await rename(temporary, outputPath)
  } finally {
    await rm(temporary, { force: true })
  }
  return outputPath
}
