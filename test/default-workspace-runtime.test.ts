import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { HarnessRuntime } from '../src/main/runtime/harness-runtime'
import { resolveTestNodeExecutable } from './node-executable'

it.each(['fresh', 'existing'] as const)('initializes the default workspace for a %s profile', async scenario => {
  const home = await mkdtemp(join(tmpdir(), 'dsh-default-workspace-'))
  const profile = join(home, 'profiles', 'web')
  const launchRoot = join(home, 'launch-root')
  const runtime = new HarnessRuntime({
    dshEntryPath: resolve('node_modules/@deepseek-ai/dsh/lib/bin.js'),
    nodeEntryPath: resolve('build/harness-node-entry.mjs'),
    nodeExecutablePath: resolveTestNodeExecutable(),
    dshPatchPath: resolve('build/dsh-desktop.patch.yml'),
    dshSafePatchPath: resolve('build/dsh-desktop-safe.patch.yml'),
    dshHome: home, logPath: join(home, 'runtime.log'), startupTimeoutMs: 30_000, preferredPort: 0,
    launchProcess: (executable, args, options) => spawn(executable, args, options), onChanged() {}
  })
  try {
    await mkdir(profile, { recursive: true })
    await mkdir(launchRoot)
    const documents = join(await realpath(home), 'Documents')
    const previous = join(documents, 'deepseek-harness', 'default-workspace')
    const destination = join(documents, 'luokuiai-eai', 'default-workspace')
    await writeFile(join(profile, 'package.json'), JSON.stringify({
      name: 'default-workspace-fixture', private: true,
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } }
    }))
    await writeFile(join(profile, 'cordis.patch.yml'), `
- id: workspace-controller
  config:
    documentsDirectory: ${JSON.stringify(documents)}
`)

    await runtime.start(launchRoot)
    const { phase, url, authToken, logs } = runtime.snapshot()
    expect(phase, logs.join('\n')).toBe('ready')
    if (!url || !authToken) throw new Error('Harness did not announce its endpoint')
    const login = await fetch(`${url}/?token=${encodeURIComponent(authToken)}`, { redirect: 'manual' })
    const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    let sequence = 0
    const invoke = async (method: string, args: object = {}): Promise<unknown> => {
      const response = await fetch(new URL(`/api/${method}`, url), {
        method: 'POST', headers: { Cookie: cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', rpcId: `workspace-${sequence++}`, method, payload: { args } })
      })
      expect(response.status).toBe(200)
      const envelope = await response.json()
      expect(envelope.result?.ok, JSON.stringify(envelope)).toBe(true)
      return envelope.result.value
    }
    if (scenario === 'existing') {
      await mkdir(previous, { recursive: true })
      expect(await invoke('workspace/create', { request: { path: previous } })).toMatchObject({
        workspace: { path: previous }
      })
      expect(await invoke('workspace/initializeDefault')).toBeUndefined()
      await expect(stat(destination)).rejects.toMatchObject({ code: 'ENOENT' })
      expect((await stat(previous)).isDirectory()).toBe(true)
    } else {
      const initialized = await invoke('workspace/initializeDefault')
      expect(initialized).toMatchObject({ workspace: { path: destination, title: 'default-workspace' } })
      expect(await invoke('workspace/initializeDefault')).toEqual(initialized)
      expect((await stat(destination)).isDirectory()).toBe(true)
      await expect(stat(previous)).rejects.toMatchObject({ code: 'ENOENT' })
    }
  } finally {
    await runtime.stop()
    await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}, 45_000)
