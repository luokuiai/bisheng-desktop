import { request as httpRequest } from 'node:http'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  assertPublicBrokerPayload,
  ENTERPRISE_BROKER_CAPABILITY_ENV,
  ENTERPRISE_BROKER_URL_ENV,
  ENTERPRISE_BROKER_WORK_DELIVERABLE_LIMIT,
  startEnterpriseCredentialBroker
} from '../packages/dsh-desktop-enterprise/desktop/credential-broker'
import { createEnterpriseFetch } from '../packages/dsh-desktop-enterprise/desktop/platform-fetch'
import { EnterpriseService } from '../packages/dsh-desktop-enterprise/desktop/enterprise-service'
import {
  ENTERPRISE_VAULT_FILENAME,
  type SafeStorageCryptoAdapter,
  SecureEnterpriseCredentialVault
} from '../packages/dsh-desktop-enterprise/desktop/secure-credential-vault'
import { createMockEnterpriseServer } from '../scripts/mock-bisheng-enterprise.mjs'
import {
  WorkDeliverableError,
  type SurfaceLeaseView
} from '../packages/dsh-desktop-enterprise/desktop/shared/work-deliverables'

const cleanups: Array<() => Promise<void>> = []

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
})

function memorySafeStorage(): SafeStorageCryptoAdapter {
  return {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'keychain',
    encryptString: (plainText) => Buffer.from(plainText, 'utf8'),
    decryptString: (encrypted) => Buffer.from(encrypted as Buffer).toString('utf8')
  }
}

async function createRuntime() {
  const directory = await mkdtemp(join(tmpdir(), 'enterprise-broker-'))
  const vault = new SecureEnterpriseCredentialVault(join(directory, ENTERPRISE_VAULT_FILENAME), memorySafeStorage())
  const notes: string[] = []
  const service = new EnterpriseService({
    vault,
    fetchImpl: createEnterpriseFetch(globalThis.fetch),
    allowInsecureLoopback: true,
    note: (entry) => notes.push(entry.event)
  })
  const broker = await startEnterpriseCredentialBroker(service, { allowInsecureLoopback: true })
  cleanups.push(async () => {
    await broker.stop()
    await service.stop()
  })
  return { service, broker, notes }
}

async function brokerFetch(
  broker: { url: string, capability: string },
  path: string,
  init: RequestInit = {}
) {
  return fetch(new URL(path, `${broker.url}/`), {
    ...init,
    headers: {
      authorization: `Bearer ${broker.capability}`,
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers
    }
  })
}

describe('restricted enterprise credential broker', () => {
  it('serializes a coded chat rejection as status and errorCode', async () => {
    const { service, broker } = await createRuntime()
    vi.spyOn(service, 'proxyChat').mockRejectedValue(Object.assign(
      new Error('Enterprise model response timed out.'),
      { status: 504, code: 'upstream_timeout' }
    ))
    const response = await brokerFetch(broker, '/v1/chat', {
      method: 'POST',
      body: JSON.stringify({
        request: {
          model: 'bisheng:42',
          messages: [{ role: 'user', content: 'hello' }],
          stream: true,
          stream_options: { include_usage: true },
          n: 1
        }
      })
    })
    expect(response.status).toBe(504)
    expect(await response.json()).toEqual({
      error: 'Enterprise model response timed out.',
      errorCode: 'upstream_timeout'
    })
  })

  it('AC-T07/AC-T09: title route retains loopback security, cancellation and its own body limit', async () => {
    const { service, broker } = await createRuntime()
    const title = vi.spyOn(service, 'reportAuditTitle').mockResolvedValue({ status: 'UPDATED', title_event_seq: 12 })
    const body = { connectionKey: 'test', auditTitleEpoch: 1, update: { conversation_id: 'e2e-title', title: 'e2e-title', title_event_seq: 12 } }
    const path = '/v1/audit/conversations/title'
    const response = await brokerFetch(broker, path, { method: 'POST', body: JSON.stringify(body) })
    expect(await response.json()).toEqual({ status: 'UPDATED', title_event_seq: 12 })
    expect(title).toHaveBeenCalledWith(body, expect.any(AbortSignal))
    expect((await brokerFetch(broker, path, { method: 'POST', body: JSON.stringify(body), headers: { origin: 'https://evil.example' } })).status).toBe(403)
    expect((await brokerFetch(broker, path, { method: 'POST', body: JSON.stringify({ padding: 'x'.repeat(8192) }) })).status).toBe(413)
    expect(title).toHaveBeenCalledTimes(1)
  })
  it('rejects browser, host, and non-JSON requests and never returns CORS or tokens', async () => {
    const { broker } = await createRuntime()
    const withOrigin = await brokerFetch(broker, '/v1/state', {
      headers: { origin: 'https://evil.example' }
    })
    expect(withOrigin.status).toBe(403)
    expect(withOrigin.headers.get('access-control-allow-origin')).toBeNull()

    const withSecFetch = await brokerFetch(broker, '/v1/state', {
      headers: { 'sec-fetch-site': 'cross-site' }
    })
    expect(withSecFetch.status).toBe(403)

    const wrongHost = await new Promise<{ status: number }>((resolve, reject) => {
      const request = httpRequest({
        host: '127.0.0.1',
        port: new URL(broker.url).port,
        path: '/v1/state',
        setHost: false,
        headers: {
          host: `example.com:${new URL(broker.url).port}`,
          authorization: `Bearer ${broker.capability}`
        }
      }, (response) => {
        response.resume()
        resolve({ status: response.statusCode ?? 0 })
      })
      request.on('error', reject)
      request.end()
    })
    expect(wrongHost.status).toBe(403)

    const form = await fetch(new URL('/v1/refresh', `${broker.url}/`), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${broker.capability}`,
        'content-type': 'application/x-www-form-urlencoded'
      },
      body: 'base=https://evil.example'
    })
    expect(form.status).toBe(415)

    const unauthorized = await fetch(new URL('/v1/state', `${broker.url}/`))
    expect(unauthorized.status).toBe(401)

    const state = await brokerFetch(broker, '/v1/state')
    expect(state.status).toBe(200)
    const payload = await state.json()
    assertPublicBrokerPayload(payload)
    expect(payload).toMatchObject({
      connected: false,
      phase: 'idle',
      models: [],
      modelsAvailable: false
    })
    expect(JSON.stringify(payload)).not.toMatch(/access_token|refresh_token|session_id/u)
    expect(state.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('authorizes metadata refresh through the narrow broker route', async () => {
    const { broker, service } = await createRuntime()
    const refresh = vi.spyOn(service, 'refreshModels')
    const path = '/v1/models/refresh'
    expect((await fetch(new URL(path, broker.url), { method: 'POST', body: '{}' })).status).toBe(401)
    expect((await brokerFetch(broker, path, { method: 'POST', body: '{}', headers: { origin: 'https://example.com' } })).status).toBe(403)
    expect((await brokerFetch(broker, path, { method: 'POST', body: JSON.stringify({ base: 'https://example.com' }) })).status).toBe(400)
    expect(refresh).toHaveBeenCalledTimes(0)
    const response = await brokerFetch(broker, path, { method: 'POST', body: '{}' })
    expect(response.status).toBe(200)
    assertPublicBrokerPayload(await response.json())
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('logs in through the fixed routes without exporting credentials', async () => {
    const platform = createMockEnterpriseServer({ port: 0 })
    const origin = await platform.listen()
    cleanups.push(async () => platform.close())
    const { broker, service } = await createRuntime()

    const started = await brokerFetch(broker, '/v1/login/start', {
      method: 'POST',
      body: JSON.stringify({ base: origin })
    })
    expect(started.status).toBe(200)
    const login = await started.json()
    assertPublicBrokerPayload(login)
    expect(typeof login.authorizationUrl).toBe('string')
    const authorizationUrl = String(login.authorizationUrl)
    expect(authorizationUrl).toContain('/desktop-login')
    expect(login.base).toBe(origin)

    const injected = await brokerFetch(broker, '/v1/login/start', {
      method: 'POST',
      body: JSON.stringify({
        base: origin,
        authorization: 'Bearer stolen',
        redirect_uri: 'http://127.0.0.1:1/dsh/callback'
      })
    })
    expect(injected.status).toBe(400)

    const authId = new URL(authorizationUrl).searchParams.get('auth_id')
    const browserResponse = await fetch(`${origin}/__mock/authorize`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        auth_id: authId ?? '',
        email: 'alice@demo.bisheng.local',
        password: 'WorkBuddy123!',
        decision: 'allow'
      })
    })
    const html = await browserResponse.text()
    const callbackLiteral = /location\.replace\((".*?")\)/u.exec(html)?.[1]
    expect(callbackLiteral).toBeTruthy()
    const callback = new URL(JSON.parse(callbackLiteral!))
    expect(await fetch(callback).then((response) => response.status)).toBe(200)

    await viWaitFor(() => {
      const snapshot = service.snapshot()
      return snapshot.phase === 'connected' && snapshot.modelsAvailable === true
    })
    const state = await (await brokerFetch(broker, '/v1/state')).json()
    assertPublicBrokerPayload(state)
    expect(state).toMatchObject({
      connected: true,
      phase: 'connected',
      modelsAvailable: true
    })
    const models = Array.isArray(state.models) ? state.models : []
    expect(models.some((model) => (
      typeof model === 'object' && model !== null && 'id' in model && model.id === 'bisheng:42'
    ))).toBe(true)
    expect(JSON.stringify(state)).not.toMatch(/access_token|refresh_token|identity_ticket|code_verifier/u)
    expect(state.sessionId).toBeUndefined()
    expect(state.session_id).toBeUndefined()

    const stolen = await brokerFetch(broker, '/v1/chat', {
      method: 'POST',
      body: JSON.stringify({
        request: {
          model: 'bisheng:42',
          messages: [{ role: 'user', content: 'hello' }],
          stream: true,
          stream_options: { include_usage: true },
          n: 1
        },
        attribution: { authorization: 'Bearer stolen' }
      })
    })
    expect(stolen.status).toBe(400)
    assertPublicBrokerPayload(await stolen.json())

    const chat = await brokerFetch(broker, '/v1/chat', {
      method: 'POST',
      body: JSON.stringify({
        request: {
          model: 'bisheng:42',
          messages: [{ role: 'user', content: 'hello' }],
          stream: true,
          stream_options: { include_usage: true },
          n: 1
        }
      })
    })
    expect(chat.status).toBe(200)
    expect(chat.headers.get('content-type')).toContain('text/event-stream')
    const stream = await chat.text()
    expect(stream).toContain('Mock 联调成功')
    expect(stream).not.toMatch(/access_token|refresh_token/u)
    expect([...chat.headers.keys()].join(',')).not.toMatch(/authorization/iu)

    const loggedOut = await (await brokerFetch(broker, '/v1/logout', {
      method: 'POST',
      body: '{}'
    })).json()
    assertPublicBrokerPayload(loggedOut)
    expect(loggedOut.connected).toBe(false)
    expect(loggedOut.phase).toBe('idle')
  })

  it('completes login through the manual code route without exporting the ticket', async () => {
    const platform = createMockEnterpriseServer({ port: 0 })
    const origin = await platform.listen()
    cleanups.push(async () => platform.close())
    const { broker, service } = await createRuntime()

    const started = await brokerFetch(broker, '/v1/login/start', {
      method: 'POST',
      body: JSON.stringify({ base: origin })
    })
    expect(started.status).toBe(200)
    const authorizationUrl = String((await started.json()).authorizationUrl)
    const authId = new URL(authorizationUrl).searchParams.get('auth_id')
    const browserResponse = await fetch(`${origin}/__mock/authorize`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        auth_id: authId ?? '',
        email: 'alice@demo.bisheng.local',
        password: 'WorkBuddy123!',
        decision: 'allow'
      })
    })
    const html = await browserResponse.text()
    const callbackLiteral = /location\.replace\((".*?")\)/u.exec(html)?.[1]
    const ticket = new URL(JSON.parse(callbackLiteral!)).searchParams.get('identity_ticket')

    const extra = await brokerFetch(broker, '/v1/login/manual', {
      method: 'POST',
      body: JSON.stringify({ identityTicket: ticket, redirect_uri: 'http://127.0.0.1/steal' })
    })
    expect(extra.status).toBe(400)

    const finished = await brokerFetch(broker, '/v1/login/manual', {
      method: 'POST',
      body: JSON.stringify({ identityTicket: ticket })
    })
    expect(finished.status).toBe(200)
    const state = await finished.json()
    assertPublicBrokerPayload(state)
    expect(state.connected).toBe(true)
    expect(service.snapshot().phase).toBe('connected')
    expect(JSON.stringify(state)).not.toMatch(/access_token|refresh_token|identity_ticket|ticket_/u)
  })

  it('rate-limits login attempts', async () => {
    const { broker } = await createRuntime()
    let lastStatus = 0
    for (let index = 0; index < 11; index += 1) {
      lastStatus = (await brokerFetch(broker, '/v1/login/start', {
        method: 'POST',
        body: '{}'
      })).status
    }
    expect(lastStatus).toBe(429)
  })

  it('invalidates the previous capability after rotation and stop', async () => {
    const { broker } = await createRuntime()
    const previous = broker.capability
    broker.rotateCapability()
    expect(broker.capability).not.toBe(previous)
    const replay = await brokerFetch({ url: broker.url, capability: previous }, '/v1/state')
    expect(replay.status).toBe(401)
    const current = await brokerFetch(broker, '/v1/state')
    expect(current.status).toBe(200)
  })

  it('invalidates the previous capability after stop', async () => {
    const { broker } = await createRuntime()
    const environment = broker.environment()
    expect(environment[ENTERPRISE_BROKER_URL_ENV]).toBe(broker.url)
    expect(environment[ENTERPRISE_BROKER_CAPABILITY_ENV]).toBe(broker.capability)
    const previous = broker.capability
    await broker.stop()
    const replay = await fetch(new URL('/v1/state', `${broker.url}/`), {
      headers: { authorization: `Bearer ${previous}` }
    }).catch((error: unknown) => error)
    expect(replay instanceof Error || (replay instanceof Response && replay.status !== 200)).toBe(true)
  })
})

async function createWorkDeliverableRuntime() {
  const directory = await mkdtemp(join(tmpdir(), 'enterprise-work-broker-'))
  const vault = new SecureEnterpriseCredentialVault(
    join(directory, ENTERPRISE_VAULT_FILENAME),
    memorySafeStorage()
  )
  const service = new EnterpriseService({
    vault,
    fetchImpl: createEnterpriseFetch(globalThis.fetch),
    allowInsecureLoopback: true
  })
  const lease: SurfaceLeaseView = {
    leaseId: 'lease-1',
    sessionId: 'session-1',
    connectionKey: 'connection-key',
    expiresAt: new Date(Date.now() + 60_000).toISOString()
  }
  const gate = {
    verify: vi.fn(async (_request: { token: string, sessionId: string }) => lease),
    status: vi.fn(async (_request: { sessionId: string }) => ({
      active: true,
      expiresAt: lease.expiresAt
    }))
  }
  const broker = await startEnterpriseCredentialBroker(service, {
    allowInsecureLoopback: true,
    workDeliverableSurface: gate
  })
  cleanups.push(async () => {
    await broker.stop()
    await service.stop()
  })
  return { service, broker, gate, lease }
}

const WORK_SURFACE_TOKEN = 'b'.repeat(43)

function workDeliverableUploadPath(
  overrides: Partial<Record<'connectionKey' | 'spaceId' | 'fileName' | 'sessionId', string>> = {}
): string {
  const params = new URLSearchParams({
    connectionKey: overrides.connectionKey ?? 'connection-key',
    spaceId: overrides.spaceId ?? '7',
    fileName: overrides.fileName ?? 'report.pdf',
    sessionId: overrides.sessionId ?? 'session-1'
  })
  return `/v1/work-deliverables/upload?${params.toString()}`
}

function binaryUploadFetch(
  broker: { url: string, capability: string },
  body: Buffer,
  options: { token?: string | null, path?: string, headers?: Record<string, string> } = {}
) {
  return fetch(new URL(options.path ?? workDeliverableUploadPath(), `${broker.url}/`), {
    method: 'POST',
    headers: {
      authorization: `Bearer ${broker.capability}`,
      'content-type': 'application/octet-stream',
      'content-length': String(body.length),
      ...(options.token === null
        ? {}
        : { 'x-dsh-work-deliverable-surface': options.token ?? WORK_SURFACE_TOKEN }),
      ...options.headers
    },
    body: new Uint8Array(body)
  })
}

function rawBrokerRequest(
  url: string,
  path: string,
  headers: Record<string, string>,
  body?: Buffer
): Promise<{ status: number, body: string }> {
  return new Promise((resolve, reject) => {
    const target = new URL(path, url)
    const request = httpRequest({
      host: target.hostname,
      port: target.port,
      path: target.pathname + target.search,
      method: 'POST',
      headers
    }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
      response.on('end', () => {
        request.destroy()
        resolve({
          status: response.statusCode ?? 0,
          body: Buffer.concat(chunks).toString('utf8')
        })
      })
    })
    request.on('error', reject)
    request.end(body)
  })
}

describe('Work deliverable broker routes', () => {
  it('fails closed before any Work control operation', async () => {
    const { broker } = await createWorkDeliverableRuntime()
    const noCapability = await fetch(new URL('/v1/work-deliverables/spaces', broker.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    })
    expect(noCapability.status).toBe(401)
    expect((await brokerFetch(broker, '/v1/work-deliverables/spaces', { method: 'GET' })).status).toBe(405)
    expect((await brokerFetch(broker, '/v1/work-deliverables/spaces', {
      method: 'POST',
      body: '{}',
      headers: { origin: 'https://evil.example' }
    })).status).toBe(403)
    const form = await fetch(new URL('/v1/work-deliverables/spaces', `${broker.url}/`), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${broker.capability}`,
        'content-type': 'application/x-www-form-urlencoded'
      },
      body: 'connectionKey=connection-key'
    })
    expect(form.status).toBe(415)
    const tooLarge = await brokerFetch(broker, '/v1/work-deliverables/spaces', {
      method: 'POST',
      body: JSON.stringify({ connectionKey: 'connection-key', padding: 'x'.repeat(256 * 1024) })
    })
    expect(tooLarge.status).toBe(413)
  })

  it('verifies and reports Work surface leases', async () => {
    const { broker, gate, lease } = await createWorkDeliverableRuntime()
    const body = { token: 'a'.repeat(43), sessionId: 'session-1' }
    const verified = await brokerFetch(broker, '/v1/work-deliverables/surface/verify', {
      method: 'POST',
      body: JSON.stringify(body)
    })
    expect(verified.status).toBe(200)
    expect(await verified.json()).toEqual(lease)
    expect(gate.verify).toHaveBeenCalledWith(body)

    const status = await brokerFetch(broker, '/v1/work-deliverables/surface/status', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'session-1' })
    })
    expect(status.status).toBe(200)
    expect(await status.json()).toEqual({ active: true, expiresAt: lease.expiresAt })
    expect(gate.status).toHaveBeenCalledWith({ sessionId: 'session-1' })

    const malformed = await brokerFetch(broker, '/v1/work-deliverables/surface/verify', {
      method: 'POST',
      body: JSON.stringify({ token: 'short', sessionId: 'session-1' })
    })
    expect(malformed.status).toBe(403)
    expect(await malformed.json()).toMatchObject({ errorCode: 'SURFACE_REQUIRED' })

    gate.verify.mockRejectedValueOnce(new WorkDeliverableError('SURFACE_EXPIRED', 'Expired.', 403))
    const expired = await brokerFetch(broker, '/v1/work-deliverables/surface/verify', {
      method: 'POST',
      body: JSON.stringify(body)
    })
    expect(expired.status).toBe(403)
    expect(await expired.json()).toMatchObject({ errorCode: 'SURFACE_EXPIRED' })
  })

  it('forwards parsed control requests and sanitizes service failures', async () => {
    const { broker, service } = await createWorkDeliverableRuntime()
    const spaces = vi.spyOn(service, 'workDeliverableSpaces').mockResolvedValue({
      spaces: [{ id: 7, name: 'Policies' }]
    })
    const probe = vi.spyOn(service, 'workDeliverableProbe').mockResolvedValue({ exists: true })
    const register = vi.spyOn(service, 'workDeliverableRegister').mockResolvedValue({ records: [] })

    const spacesResponse = await brokerFetch(broker, '/v1/work-deliverables/spaces', {
      method: 'POST',
      body: JSON.stringify({ connectionKey: 'connection-key', keyword: ' pol ' })
    })
    expect(await spacesResponse.json()).toEqual({ spaces: [{ id: 7, name: 'Policies' }] })
    expect(spaces).toHaveBeenCalledWith(
      { connectionKey: 'connection-key', keyword: 'pol' },
      expect.any(AbortSignal)
    )

    const probeResponse = await brokerFetch(broker, '/v1/work-deliverables/probe', {
      method: 'POST',
      body: JSON.stringify({ connectionKey: 'connection-key', spaceId: 7, name: 'report.pdf' })
    })
    expect(await probeResponse.json()).toEqual({ exists: true })
    expect(probe).toHaveBeenCalledWith(
      { connectionKey: 'connection-key', spaceId: 7, name: 'report.pdf' },
      expect.any(AbortSignal)
    )

    const registerResponse = await brokerFetch(broker, '/v1/work-deliverables/register', {
      method: 'POST',
      body: JSON.stringify({
        connectionKey: 'connection-key',
        spaceId: 7,
        filePath: '/tmp/uploaded/report.pdf'
      })
    })
    expect(await registerResponse.json()).toEqual({ records: [] })
    expect(register).toHaveBeenCalledWith(
      { connectionKey: 'connection-key', spaceId: 7, filePath: '/tmp/uploaded/report.pdf' },
      expect.any(AbortSignal)
    )

    const extra = await brokerFetch(broker, '/v1/work-deliverables/spaces', {
      method: 'POST',
      body: JSON.stringify({ connectionKey: 'connection-key', destination: 'https://other.test' })
    })
    expect(extra.status).toBe(400)
    expect(spaces).toHaveBeenCalledTimes(1)

    spaces.mockRejectedValueOnce(new WorkDeliverableError('ACCOUNT_CHANGED', 'Account changed.', 409))
    const changed = await brokerFetch(broker, '/v1/work-deliverables/spaces', {
      method: 'POST',
      body: JSON.stringify({ connectionKey: 'connection-key' })
    })
    expect(changed.status).toBe(409)
    expect(await changed.json()).toMatchObject({ errorCode: 'ACCOUNT_CHANGED' })

    spaces.mockRejectedValueOnce(new Error('local=/home/user/private token=secret'))
    const hidden = await brokerFetch(broker, '/v1/work-deliverables/spaces', {
      method: 'POST',
      body: JSON.stringify({ connectionKey: 'connection-key' })
    })
    expect(hidden.status).toBe(500)
    const hiddenBody = JSON.stringify(await hidden.json())
    expect(hiddenBody).not.toContain('/home/user')
    expect(hiddenBody).not.toContain('secret')
  })

  it('streams a binary upload after the lease matches the query', async () => {
    const { broker, service, gate } = await createWorkDeliverableRuntime()
    const upload = vi.spyOn(service, 'workDeliverableUpload').mockImplementation(async (input, body) => {
      const chunks: Buffer[] = []
      for await (const chunk of body) chunks.push(Buffer.from(chunk))
      expect(input).toEqual({
        connectionKey: 'connection-key',
        spaceId: 7,
        fileName: 'report.pdf',
        sizeBytes: 5
      })
      expect(Buffer.concat(chunks).toString('utf8')).toBe('hello')
      return {
        upload: { filePath: '/tmp/uploaded/report.pdf', fileName: 'report.pdf', repeat: false }
      }
    })

    const response = await binaryUploadFetch(broker, Buffer.from('hello'))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      upload: { filePath: '/tmp/uploaded/report.pdf', fileName: 'report.pdf', repeat: false }
    })
    expect(upload).toHaveBeenCalledWith(
      {
        connectionKey: 'connection-key',
        spaceId: 7,
        fileName: 'report.pdf',
        sizeBytes: 5
      },
      expect.anything(),
      expect.any(AbortSignal)
    )
    expect(gate.verify).toHaveBeenCalledWith({
      token: WORK_SURFACE_TOKEN,
      sessionId: 'session-1'
    })
  })

  it('rejects missing capability, headers, tokens, and mismatched accounts', async () => {
    const { broker, service, gate, lease } = await createWorkDeliverableRuntime()
    const upload = vi.spyOn(service, 'workDeliverableUpload')
    const noCapability = await fetch(new URL(workDeliverableUploadPath(), broker.url), {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        'content-length': '1',
        'x-dsh-work-deliverable-surface': WORK_SURFACE_TOKEN
      },
      body: Buffer.from('x')
    })
    expect(noCapability.status).toBe(401)

    const wrongMethod = await fetch(new URL(workDeliverableUploadPath(), broker.url), {
      method: 'GET',
      headers: { authorization: `Bearer ${broker.capability}` }
    })
    expect(wrongMethod.status).toBe(405)

    const wrongType = await fetch(new URL(workDeliverableUploadPath(), broker.url), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${broker.capability}`,
        'content-type': 'text/plain',
        'content-length': '1',
        'x-dsh-work-deliverable-surface': WORK_SURFACE_TOKEN
      },
      body: 'x'
    })
    expect(wrongType.status).toBe(415)

    expect((await binaryUploadFetch(broker, Buffer.from('x'), { token: null })).status).toBe(403)
    expect((await binaryUploadFetch(broker, Buffer.from('x'), {
      path: workDeliverableUploadPath({ connectionKey: 'other-account' })
    })).status).toBe(403)
    expect((await binaryUploadFetch(broker, Buffer.from('x'), {
      path: workDeliverableUploadPath({ sessionId: 'other-session' })
    })).status).toBe(403)
    expect((await binaryUploadFetch(broker, Buffer.from('x'), {
      path: workDeliverableUploadPath({ spaceId: '0' })
    })).status).toBe(400)
    expect((await binaryUploadFetch(broker, Buffer.from('x'), {
      path: workDeliverableUploadPath({ fileName: '../escape.pdf' })
    })).status).toBe(400)
    gate.verify.mockResolvedValueOnce({
      ...lease,
      expiresAt: new Date(Date.now() - 1_000).toISOString()
    })
    expect((await binaryUploadFetch(broker, Buffer.from('x'))).status).toBe(403)
    gate.verify.mockRejectedValueOnce(new WorkDeliverableError('SURFACE_EXPIRED', 'Expired.', 403))
    expect((await binaryUploadFetch(broker, Buffer.from('x'))).status).toBe(403)
    expect(upload).not.toHaveBeenCalled()
  })

  it('requires and caps Content-Length before reading an upload body', async () => {
    const { broker, service } = await createWorkDeliverableRuntime()
    const upload = vi.spyOn(service, 'workDeliverableUpload')
    expect(ENTERPRISE_BROKER_WORK_DELIVERABLE_LIMIT).toBe(1024 * 1024 * 1024)

    const missing = await rawBrokerRequest(broker.url, workDeliverableUploadPath(), {
      authorization: `Bearer ${broker.capability}`,
      'content-type': 'application/octet-stream',
      'x-dsh-work-deliverable-surface': WORK_SURFACE_TOKEN,
      'transfer-encoding': 'chunked'
    }, Buffer.from('x'))
    expect(missing.status).toBe(411)

    const overLimit = await rawBrokerRequest(broker.url, workDeliverableUploadPath(), {
      authorization: `Bearer ${broker.capability}`,
      'content-type': 'application/octet-stream',
      'x-dsh-work-deliverable-surface': WORK_SURFACE_TOKEN,
      'content-length': String(ENTERPRISE_BROKER_WORK_DELIVERABLE_LIMIT + 1)
    })
    expect(overLimit.status).toBe(413)
    expect(upload).not.toHaveBeenCalled()
  })

  it('aborts the upstream signal when the client disconnects mid-upload', async () => {
    const { broker, service } = await createWorkDeliverableRuntime()
    let receivedSignal: AbortSignal | undefined
    const upload = vi.spyOn(service, 'workDeliverableUpload').mockImplementation(async (
      _input,
      _body,
      signal
    ) => {
      receivedSignal = signal
      await new Promise<void>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
      throw new Error('unreachable')
    })
    const target = new URL(workDeliverableUploadPath(), broker.url)
    const request = httpRequest({
      host: target.hostname,
      port: target.port,
      path: target.pathname + target.search,
      method: 'POST',
      headers: {
        authorization: `Bearer ${broker.capability}`,
        'content-type': 'application/octet-stream',
        'content-length': '10',
        'x-dsh-work-deliverable-surface': WORK_SURFACE_TOKEN
      }
    }, (response) => response.resume())
    request.on('error', () => undefined)
    request.write(Buffer.from('abc'))
    await viWaitFor(() => receivedSignal !== undefined)
    request.destroy()
    await viWaitFor(() => receivedSignal?.aborted === true)
    expect(receivedSignal?.aborted).toBe(true)
    expect(upload).toHaveBeenCalledTimes(1)
  })
})

async function viWaitFor(predicate: () => boolean, timeoutMs = 5_000): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error('Timed out waiting for enterprise state.')
}
