import { constants } from 'node:fs'
import { access, copyFile, mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { systemProxyEnvironment } from './system-proxy.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
const entry = path.join(root, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
const home = path.join(root, 'data')
const profile = path.join(home, 'profiles', 'web')
const templates = ['package.json', 'cordis.yml', 'cordis.patch.yml']

// Harness stops parsing launcher flags at the first app argument. Keep the
// policy after explicit overlays but before flags such as --host or --no-open.
function webPatchIndex(args) {
  let web = args[0] === 'web'
  let index = web ? 1 : 0
  while (index < args.length) {
    const flag = args[index]
    if (flag === '--profile') {
      index++
      web = args[index] === 'web'
    } else if (flag.startsWith('--profile=')) {
      web = flag === '--profile=web'
    } else if (flag === '--patch' || flag === '--from-default-profile') {
      index++
    } else if (flag === '--dump-default-config') {
      return -1
    } else if (!flag.startsWith('--patch=') && !flag.startsWith('--from-default-profile=') &&
               flag !== '--dump-config' && flag !== '--dump-config-schema') {
      break
    }
    index++
  }
  return web ? index : -1
}

// Only replay security overrides from the shipped template. Replaying insert
// would mount plugins twice, and rewriting an existing profile loses edits.
async function readWebPolicy() {
  const { loadOverlayPatches } = await import('@deepseek-ai/dsh-app-boot')
  const patches = loadOverlayPatches('bisheng-offline', path.join(root, 'profile', 'cordis.patch.yml'))
  const required = [
    'session-telemetry-otel', 'session-log-deepseek', 'ui-settings-session-log',
    'plugin-package-inventory-deepseek', 'desktop-product-telemetry', 'product-analytics',
    'llm-deepseek', 'llm-deepseek-account'
  ]
  return required.map(id => {
    const row = patches.find(patch => patch.id === id)
    if (row?.disabled !== true) throw new Error(`Web policy must disable ${id}`)
    return { id, disabled: true }
  })
}

async function launch(args, env, index, policy) {
  let directory
  try {
    if (policy) {
      directory = await mkdtemp(path.join(tmpdir(), 'bisheng-web-'))
      const overlay = path.join(directory, 'policy.yml')
      await writeFile(overlay, JSON.stringify(policy), { flag: 'wx', mode: 0o600 })
      args.splice(index, 0, '--patch', overlay)
    }
    const child = spawn(process.execPath, [entry, ...args], { cwd: root, env, stdio: 'inherit' })
    const [code, signal] = await once(child, 'exit')
    if (signal) console.error('[bisheng-offline] Runtime terminated by signal:', signal)
    process.exitCode = code ?? 1
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true })
  }
}

async function main() {
  await access(entry, constants.R_OK)
  for (const name of templates) {
    await access(path.join(root, 'profile', name), constants.R_OK)
  }
  const args = process.argv.slice(2)
  const index = webPatchIndex(args)
  const policy = index === -1 ? undefined : await readWebPolicy()
  // Never initialize over an existing profile.
  await mkdir(path.dirname(profile), { recursive: true })
  let created = false
  try {
    await mkdir(profile)
    created = true
  } catch (error) {
    if (error.code !== 'EEXIST' || !(await stat(profile)).isDirectory()) throw error
  }
  if (created) {
    for (const name of templates) {
      await copyFile(path.join(root, 'profile', name), path.join(profile, name), constants.COPYFILE_EXCL)
    }
  }
  // Never let Harness silently initialize over a partial existing profile.
  for (const name of templates) {
    try {
      await access(path.join(profile, name), constants.R_OK)
    } catch (error) {
      throw new Error(`Web profile is incomplete: ${name}; restore it before starting`, { cause: error })
    }
  }
  const { adoptLegacyCloudState } = await import('dsh-desktop-enterprise/legacy-cloud-state')
  adoptLegacyCloudState(path.join(home, 'desktop-workbenches'))
  await launch(args, {
    ...systemProxyEnvironment(),
    PATH: path.join(root, 'node') + path.delimiter + (process.env.PATH ?? ''),
    DSH_HOME: home,
    DSH_WEB_RUNTIME: '1',
    DSH_TELEMETRY_DISABLED: '1',
    NODE_TLS_REJECT_UNAUTHORIZED: '1'
  }, index, policy)
}

main().catch(error => {
  console.error('[bisheng-offline] Initialization failed:', error.message)
  process.exitCode = 1
})
