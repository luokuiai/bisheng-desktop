import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it, vi } from 'vitest'
import { writeDesktopProductPatch } from '../packages/dtt-desktop-enterprise/desktop/product-overlay'
import { DesktopHostProcess } from '../src/main/shell/backend/host-process'
import { ensureHostBundle, hostBundle } from './host/host-bundle-helper'

const require = createRequire(import.meta.url)
const electron = require('electron') as string

it('defaults Work to the enterprise model after login and excludes local CLI routes', async () => {
  await ensureHostBundle()
  const root = resolve(import.meta.dirname, '..')
  const metadata: unknown = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  const home = await mkdtemp(join(tmpdir(), 'dsh-model-display-'))
  const profile = join(home, 'profiles', 'desktop')
  const cliProvider = 'local-claude-code'
  const cliFixture = join(profile, 'cli.mjs')
  vi.stubEnv('DEEPSEEK_API_KEY', '')
  vi.stubEnv('DSH_DESKTOP_ENTERPRISE_BROKER_URL', '')
  vi.stubEnv('DSH_DESKTOP_ENTERPRISE_BROKER_CAPABILITY', '')
  let revision = 1
  let connected = false
  let displayName = '阿里云百炼 / qwen-max'
  const requestedModels: string[] = []
  const broker = createServer((request, response) => {
    if (request.headers.authorization !== 'Bearer model-sync-test') {
      response.writeHead(401).end()
      return
    }
    if (request.url === '/v1/models/refresh' && request.method === 'POST') {
      revision += 1
      displayName = '阿里云百炼 / 1111'
    } else if (request.url === '/v1/chat' && request.method === 'POST') {
      request.setEncoding('utf8')
      let body = ''
      request.on('data', (chunk: string) => { body += chunk })
      request.on('end', () => {
        requestedModels.push(JSON.parse(body).request.model)
        response.writeHead(200, { 'content-type': 'text/event-stream' })
        response.end('data: {"choices":[{"index":0,"delta":{"content":"ok"},"finish_reason":null}]}\n\ndata: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
      })
      return
    } else if (request.url !== '/v1/state') {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({
      connected, phase: connected ? 'connected' : 'idle', revision, modelsAvailable: connected,
      connectionKey: 'model-sync-account', base: 'https://fixture.invalid',
      tenant: { id: 'tenant', name: 'Enterprise' }, user: { id: 'user' },
      models: [{ id: 'bisheng:2', display_name: displayName,
        capabilities: { streaming: true, tools: true, vision: false, reasoning_content: false } }]
    }))
  })
  await new Promise<void>(resolve => broker.listen(0, '127.0.0.1', resolve))
  const address = broker.address()
  if (!address || typeof address === 'string') throw new Error('Broker port required')

  let host: DesktopHostProcess | undefined
  try {
    await mkdir(profile, { recursive: true })
    await writeFile(join(profile, 'package.json'), JSON.stringify({
      name: 'model-display-test-profile', private: true, dependencies: {},
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } }
    }))
    await writeFile(cliFixture, `
export const inject = ['llm']
export function apply(ctx) {
  const handle = ctx.llm.registerAdapter(['${cliProvider}', 'configured-fixture'], {
    providerInfo: id => ({ id, name: 'Local Claude fixture' }),
    providerRetryPolicy: () => undefined,
    listModels: async provider => [{ provider, id: 'default', name: provider === '${cliProvider}' ? 'CLI default' : 'Configured model' }],
    resolveModel: async (provider, id) => ({ provider, id, name: 'Configured model', inputModalities: ['text'] })
  })
  ctx.effect(() => handle)
}
`)
    await writeFile(join(profile, 'cordis.yml'), '[]\n')
    await writeFile(join(profile, 'cordis.patch.yml'), `
- id: agent-default-model
  config:
    provider: ${cliProvider}
    model: default
- insert:
    - id: cli-fixture
      name: ${JSON.stringify(pathToFileURL(cliFixture).href)}
`)
    host = new DesktopHostProcess({
      node: electron,
      entry: hostBundle,
      runtimeDir: root,
      projectDir: profile,
      dshHome: home,
      profile: 'desktop',
      primaryRuntime: join(home, 'unused-runtime'),
      environment: {
        DSH_DESKTOP_PATCH_FILE: await writeDesktopProductPatch(home, 'desktop', metadata),
        DSH_DESKTOP_ENTERPRISE_BROKER_URL: `http://127.0.0.1:${address.port}`,
        DSH_DESKTOP_ENTERPRISE_BROKER_CAPABILITY: 'model-sync-test'
      }
    })
    const ready = await host.start()
    const cookie = await host.readyCookie()
    const url = ready.url
    let sequence = 0
    const invoke = async (method: string, args = {}, expectedError?: string) => {
      const response = await fetch(new URL(`/api/${method}`, url), {
        method: 'POST',
        headers: { Cookie: cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          type: 'client-request', rpcId: `catalog-${sequence++}`, method, payload: { args }
        })
      })
      expect(response.status).toBe(200)
      const envelope = await response.json()
      expect(envelope.error, JSON.stringify(envelope)).toBeUndefined()
      if (expectedError) {
        expect(envelope.result).toMatchObject({ ok: false, error: { code: expectedError } })
        return
      }
      expect(envelope.result?.ok, JSON.stringify(envelope)).toBe(true)
      return envelope.result.value
    }
    const model = async () => {
      const result = await invoke('session/modelCatalog')
      const groups = result.groups as Array<{ id: string; models: Array<{ id: string; name: string }> }>
      return groups.find(group => group.id === 'bisheng-enterprise')?.models[0]
    }
    const beforeLogin = await invoke('session/modelCatalog')
    expect(beforeLogin.routableProviders).toContain('configured-fixture')
    expect(beforeLogin.routableProviders).not.toContain(cliProvider)
    const { sessionId } = await invoke('session/create', { request: { agentPreset: 'standard' } })
    connected = true
    revision += 1
    await fetch(new URL('/api/enterprise.state', url), { headers: { Cookie: cookie } })
    const afterLogin = await invoke('session/modelCatalog')
    expect(afterLogin).toMatchObject({
      default: { provider: 'bisheng-enterprise', model: 'bisheng:2' },
      routableProviders: expect.arrayContaining(['bisheng-enterprise', 'configured-fixture'])
    })
    expect(afterLogin.routableProviders).not.toContain(cliProvider)
    expect(await model()).toMatchObject({ id: 'bisheng:2', name: '阿里云百炼 / qwen-max' })
    await invoke('session/selectModel', { request: { sessionId, provider: cliProvider, model: 'default' } }, 'session/model-unavailable')
    await invoke('session/prompt', { request: {
      sessionId, requestId: 'first-enterprise-prompt', mode: 'queue',
      content: [{ type: 'text', text: 'Check the default model.' }]
    } })
    await expect.poll(() => requestedModels[0], { timeout: 15_000 }).toBe('bisheng:2')
    const refresh = await fetch(new URL('/api/enterprise.models.refresh', url), {
      method: 'POST', headers: { Cookie: cookie, 'content-type': 'application/json' }, body: '{}'
    })
    expect(refresh.status).toBe(200)
    expect(await model()).toMatchObject({ id: 'bisheng:2', name: '阿里云百炼 / 1111' })
  } finally {
    await host?.stop()
    await new Promise<void>((resolve, reject) => broker.close(error => error ? reject(error) : resolve()))
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}, 90_000)
