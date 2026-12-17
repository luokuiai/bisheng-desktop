import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { Loader } from '@deepseek-ai/cordis-plugin-loader'
import { composeEntries, loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import { test, vi } from 'vitest'

const template = fileURLToPath(new URL('../build/web-runtime/cordis.patch.yml', import.meta.url))

async function registrations(entry, home) {
  const ctx = new Context()
  const endpoints = []
  const prefixes = []
  try {
    ctx.provide('connection', { fetch: { register(route) { endpoints.push(route.path) } } })
    ctx.provide('llm', {})
    ctx.provide('webServer', { register(route) {
      prefixes.push(route.path)
      return () => {}
    } })
    await ctx.plugin(Loader, { baseUrl: pathToFileURL(home + '/').href })
    const name = pathToFileURL(createRequire(import.meta.url).resolve(entry.name)).href
    const id = await ctx.loader.create({ ...entry, name })
    await ctx.loader.await()
    await ctx.loader.store[id].fiber.await()
    return { endpoints, prefixes }
  } finally {
    await ctx.fiber.dispose()
  }
}

test('Web registers all enterprise proxy routes alongside the enterprise connection API', async () => {
  const home = await mkdtemp(join(tmpdir(), 'web-enterprise-'))
  try {
    vi.stubEnv('DSH_HOME', home)
    vi.stubEnv('DSH_WEB_RUNTIME', '1')
    vi.stubEnv('DSH_DESKTOP_ENTERPRISE_BROKER_URL', undefined)
    vi.stubEnv('DSH_DESKTOP_ENTERPRISE_BROKER_CAPABILITY', undefined)
    vi.stubEnv('DSH_ENTERPRISE_SESSION_PATH', undefined)
    vi.stubEnv('DSH_ENTERPRISE_LEGACY_CLOUD_PROJECTS', undefined)
    vi.stubEnv('BISHENG_SERVER_URL', undefined)
    const entries = composeEntries([loadOverlayPatches('web-test', template)])
    const enterprise = entries.find(row => row.id === 'dsh-desktop-enterprise')
    const { prefixes, endpoints } = await registrations(enterprise, home)
    assert.deepEqual(prefixes.sort(), [
      '/workspace', '/api/v1', '/api/auth', '/api/user', '/api/files',
      '/api/share', '/api/keys', '/api/agents', '/api/assistants', '/api/messages'
    ].sort())
    assert.ok(endpoints.includes('/api/enterprise.state'))
    assert.ok(endpoints.includes('/api/enterprise.login.start'))
  } finally {
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  }
})
