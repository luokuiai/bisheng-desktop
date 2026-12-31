import { lstat, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { apply as applyPresetTransfer } from 'dsh-desktop-preset-transfer'

const reserved = new Set(['standard', 'minimal', 'ptc', 'cordis', 'desktop-repair'])

async function readPresetFile(folder, file) {
  const path = join(folder, file)
  const stat = await lstat(path)
  if (!stat.isFile() || stat.size > 12 * 1024 * 1024) throw new Error('Invalid preset document')
  return parseEntryYaml(await readFile(path, 'utf8'))
}

async function registerInstalledPresets(ctx, root) {
  let entries
  try {
    if (!(await lstat(root)).isDirectory()) throw new Error('Invalid desktop preset directory')
    entries = await readdir(root, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT') return
    throw error
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const id = entry.name
    if (!entry.isDirectory() || !/^[a-z0-9][a-z0-9-]*$/u.test(id) || reserved.has(id)) continue
    try {
      const folder = join(root, id)
      const plugins = await readPresetFile(folder, 'agent.cordis.yml')
      if (!Array.isArray(plugins)) throw new Error('Invalid preset composition')
      const metadata = await readPresetFile(folder, 'preset.yml').catch(error => {
        if (error?.code !== 'ENOENT') throw error
      })
      const dispose = await ctx.agentPresets.register({
        id,
        name: typeof metadata?.name === 'string' ? metadata.name : id,
        description: typeof metadata?.description === 'string' ? metadata.description : '',
        plugins
      })
      ctx.effect(() => dispose)
    } catch (error) {
      // A malformed or duplicate preset must not block startup of the other presets.
      ctx.logger.warn('Cannot load desktop preset %s (%s)', id, error?.code ?? error?.name)
    }
  }
}

export async function registerPresetTransfer(ctx) {
  const registry = ctx.agentPresets
  // Only load packages installed through Desktop. The old shared directory
  // may contain unrelated Web presets that were never approved for Desktop.
  const root = process.env.DSH_HOME && join(process.env.DSH_HOME, 'desktop-presets')
  if (root) await registerInstalledPresets(ctx, root)
  const presets = root ? {
    roots: [{ path: root, trust: 'user' }],
    resolve: id => registry.resolve(id),
    readDocument: id => registry.readDocument(id)
  } : registry
  const register = route => ctx.connection.fetch.register({
    ...route,
    // Streaming builds a Request with a body, which GET/HEAD cannot accept.
    // The importer checks the declared upload size before reading the stream.
    requestBody: route.requestBody ?? (route.methods.includes('POST') ? 'streaming' : 'buffered')
  })
  applyPresetTransfer({
    get: name => name === 'agentPresets' ? presets : ctx.get(name),
    connection: { fetch: { register } }
  })
}
