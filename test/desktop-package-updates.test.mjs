import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'

const root = path.resolve(import.meta.dirname, '..')
let temporary
let hook
let scripts

beforeAll(async () => {
  temporary = await mkdtemp(path.join(tmpdir(), 'desktop-package-updates-'))
  hook = path.join(temporary, 'capture-build.cjs')
  scripts = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).scripts
  // Run the actual packaging entry and its feed hook without building installers
  // for another OS. Only expensive child commands are replaced at this boundary.
  await writeFile(hook, `
    const childProcess = require('node:child_process')
    const { syncBuiltinESMExports } = require('node:module')
    const path = require('node:path')
    childProcess.spawnSync = (_executable, args) => {
      if (args.includes('--mac') || args.includes('--win')) {
        const configFile = args.includes('--config') ? args[args.indexOf('--config') + 1] : 'electron-builder.release.cjs'
        const config = require(path.resolve(configFile))
        require(path.resolve('scripts/configure-update-feed.cjs'))({ packager: { config } })
        console.log(JSON.stringify({ prefix: process.env.DESKTOP_ARTIFACT_PREFIX, args, metadata: config.extraMetadata, publish: config.publish, artifactName: config.artifactName }))
      }
      if (args.includes('build')) console.log(JSON.stringify({ buildArgs: args }))
      return { status: 0 }
    }
    syncBuiltinESMExports()
  `)
})

afterAll(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

const entries = ['package:mac', 'package:mac:arm64', 'package:mac:x64', 'package:win']
const cases = entries.flatMap(entry => [
  { entry, prefix: undefined, feed: undefined },
  { entry, prefix: undefined, feed: 'https://updates.example.test/dtt' },
  { entry, prefix: 'luokui-ai', feed: undefined }
])

function packageEntry(entry, prefix, feed, extra = []) {
  const env = { ...process.env, npm_execpath: process.execPath }
  for (const name of ['DESKTOP_ARTIFACT_PREFIX', 'DTT_UPDATE_URL', 'BISHENG_UPDATE_URL', 'ENTERPRISE_PLATFORM_ORIGIN']) delete env[name]
  if (prefix) env.DESKTOP_ARTIFACT_PREFIX = prefix
  if (feed) env.DTT_UPDATE_URL = feed
  const command = scripts[entry].split('desktop-build.mjs ')[1]
  if (!command) throw new Error(`Missing packaging entry: ${entry}`)
  const result = spawnSync(process.execPath, ['--require', hook, 'scripts/desktop-build.mjs', ...command.split(' '), ...extra], { cwd: root, env, encoding: 'utf8' })
  expect(result.status, result.stderr).toBe(0)
  const events = result.stdout.trim().split('\n').map(line => JSON.parse(line))
  const buildArgs = events.find(event => event.buildArgs)?.buildArgs
  const policy = JSON.parse(buildArgs.at(-1).slice('--dsh-enterprise-build-input='.length))
  expect(policy).toEqual(extra.length ? { configuredBase: 'https://platform.example.test' } : {})
  return events.find(event => event.metadata)
}

it.each(cases)('$entry selects the correct update policy without an enterprise origin (prefix=$prefix, feed=$feed)', ({ entry, prefix, feed }) => {
  const result = packageEntry(entry, prefix, feed)
  expect(result.prefix).toBe(prefix ?? 'tantan-ai')
  expect(result.args).toContain('electron-builder.release.cjs')
  expect(result.metadata.dshDesktopUpdatesEnabled).toBe(true)
  expect(result.metadata.dshDesktopUpdateSource).toBe(feed ? 'packaged' : 'enterprise')
  expect(result.publish).toEqual([{ provider: 'generic', url: feed ? `${feed}/` : '' }])
  expect(result.artifactName.startsWith(`${prefix ?? 'tantan-ai'}-`)).toBe(true)
})

it.each(['package:test:mac:arm64', 'package:test:mac:x64', 'package:test:win'])('%s preserves the current delivery-test update policy', entry => {
  const result = packageEntry(entry, undefined, 'https://updates.example.test/dtt')
  expect(result.metadata.dshDesktopUpdatesEnabled).toBe(true)
  expect(result.metadata.dshDesktopUpdateSource).toBe('packaged')
  expect(result.publish).toEqual([{ provider: 'generic', url: 'https://updates.example.test/dtt/' }])
})

it.each(entries)('%s retains a locked enterprise origin without replacing the explicit update feed', entry => {
  const result = packageEntry(entry, undefined, 'https://updates.example.test/dtt', ['--ENTERPRISE_PLATFORM_ORIGIN=https://platform.example.test'])
  expect(result.metadata.dshDesktopUpdatesEnabled).toBe(true)
  expect(result.metadata.dshDesktopUpdateSource).toBe('packaged')
  expect(result.publish).toEqual([{ provider: 'generic', url: 'https://updates.example.test/dtt/' }])
})
