import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { detectPluginRecovery } from '../src/main/plugin-recovery-detection'
import { parsePluginStartupFailures, PLUGIN_FAILURE_PREFIX } from '../src/shared/plugin-startup-failure'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('plugin startup failure contract', () => {
  it('does not replace unknown/protected owners with unrelated text suspects', async () => {
    const home = await mkdtemp(join(tmpdir(), 'dsh-startup-failure-'))
    roots.push(home)
    const profile = join(home, 'profiles', 'web')
    const pluginDir = join(profile, 'node_modules', 'fixture-plugin-0')
    await mkdir(pluginDir, { recursive: true })
    await writeFile(join(pluginDir, 'package.json'), JSON.stringify({ name: 'fixture-plugin-0', version: '1.2.3' }))
    await writeFile(join(profile, 'package.json'), JSON.stringify({
      dependencies: { 'fixture-plugin-0': '1.2.3' },
      dsh: { profile: { bundles: ['fixture-plugin-0'] } }
    }))

    for (const owner of [undefined, { packageName: '@deepseek-ai/dsh-base' }, { packageName: 'not-installed' }]) {
      const detection = await detectPluginRecovery({
        dshHome: home,
        initialLogs: [`[stderr] failed to apply loader entry x (fixture-plugin-0): misleading text`],
        startupFailures: [{ stage: 'apply', packageName: 'leaf', message: 'failure', chain: [], owner }]
      })
      expect(detection.plugins).toEqual([])
    }
  })

  it('rejects malformed and unsupported wire reports', () => {
    for (const value of ['{', '{"version":2,"failures":[]}', '{"version":1,"failures":[{}]}']) {
      expect(parsePluginStartupFailures(PLUGIN_FAILURE_PREFIX + value)).toBeUndefined()
    }
  })
})
