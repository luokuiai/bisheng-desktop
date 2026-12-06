/** Source-built manager in the complete Desktop application, using an isolated development Profile. */
import { execFileSync, spawn } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse, stringify } from 'yaml'

const root = resolve(import.meta.dirname, '..')
const source = process.argv[2] && resolve(process.argv[2])
if (!source) throw new Error('Usage: node scripts/run-owned-plugin-manager.mjs <dsh-client-ui> [tooling-desktop]')
const tools = resolve(process.argv[3] ?? root)
const userData = process.env.BISHENG_DEV_USER_DATA
if (!userData || !userData.includes('ui-migration')) throw new Error('Set BISHENG_DEV_USER_DATA to an isolated ui-migration development directory')
const output = join(root, '.build/owned-ui/plugin-manager')
execFileSync(process.execPath, [join(source, 'scripts/build-plugin-manager.mjs'), tools, output], { stdio: 'inherit' })
const profile = join(userData, 'harness/profiles/web')
await mkdir(profile, { recursive: true })
const patch = join(profile, 'cordis.patch.yml')
let rows = []
try { rows = parse(await readFile(patch, 'utf8')) ?? [] }
catch (error) { if (error.code !== 'ENOENT') throw error }
if (!Array.isArray(rows)) throw new Error('Profile patch must be an entry list')
if (rows.some(row => row?.id === 'ui-plugin-manager' && row.disabled !== true)) {
  throw new Error('Existing manager customization needs review before applying the owned manager')
}
rows = rows.flatMap(row => {
  if (!Array.isArray(row?.insert)) return [row]
  const insert = row.insert.filter(entry => entry.id !== 'ui-plugin-manager-owned')
  if (insert.length === row.insert.length) return [row]
  if (insert.length === 0 && Object.keys(row).length === 1) return []
  return [{ ...row, insert }]
})
if (!rows.some(row => row?.id === 'ui-plugin-manager')) rows.push({ id: 'ui-plugin-manager', disabled: true })
rows.push({ insert: [{
  id: 'ui-plugin-manager-owned', name: pathToFileURL(join(output, 'lib/index.js')).href,
}] })
const temporaryPatch = `${patch}.owned-ui-${process.pid}.tmp`
await writeFile(temporaryPatch, stringify(rows))
await rename(temporaryPatch, patch)
const child = spawn(process.execPath, [join(root, 'scripts/run-desktop-development.mjs'), 'dev',
  ...(process.env.OWNED_UI_DEBUG_PORT ? ['--remoteDebuggingPort', process.env.OWNED_UI_DEBUG_PORT] : [])], {
  cwd: root, env: process.env, stdio: 'inherit',
})
child.once('error', error => { console.error(error); process.exitCode = 1 })
child.once('exit', code => { process.exitCode = code ?? 1 })
