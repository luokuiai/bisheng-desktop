import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  WORK_DELIVERABLE_BODY_LIMIT,
  WORK_DELIVERABLE_ROUTE,
  applyWorkDeliverables
} from '../packages/dsh-desktop-enterprise/work-deliverables.js'

const token = 'a'.repeat(43)

function fixture(options = {}) {
  const workspaceRoot = resolve(process.cwd(), 'workspace')
  const currentPath = resolve(workspaceRoot, 'report.pdf')
  const secondPath = resolve(workspaceRoot, 'notes.txt')
  const session = { id: 'session-1', header: { cwd: workspaceRoot, delegationDepth: 0 } }
  const child = { id: 'child', header: { cwd: workspaceRoot, delegationDepth: 1 } }
  const sessions = new Map([['session-1', session], ['child', child]])
  const event = {
    seq: 4,
    type: 'deliverables/presented',
    time: 4,
    data: {
      turn: 2,
      callId: 'call-1',
      files: [
        { path: currentPath, description: 'Current report' },
        { path: secondPath }
      ]
    }
  }
  const olderEvent = {
    seq: 1,
    type: 'deliverables/presented',
    time: 1,
    data: { turn: 1, callId: 'call-0', files: [{ path: resolve(workspaceRoot, 'older.xlsx') }] }
  }
  const events = new Map([[1, olderEvent], [4, event]])
  let account = options.account ?? { connected: true, connectionKey: 'account-a' }
  let present = options.present ?? true
  let leaseResponse = options.leaseResponse
  let spacesResponse = options.spacesResponse ?? {
    spaces: [
      { id: 7, name: 'Policies' },
      { id: 8, name: 'Reports' }
    ]
  }
  let brokerError
  const verifyCalls = []
  const spacesCalls = []
  let registeredRoute
  let registeredTool

  const brokerJson = vi.fn(async (path, body) => {
    if (brokerError) throw brokerError
    if (path === '/v1/work-deliverables/surface/verify') {
      verifyCalls.push(body)
      if (leaseResponse) return leaseResponse(body)
      return {
        leaseId: 'lease-a',
        sessionId: body.sessionId,
        connectionKey: 'account-a',
        expiresAt: new Date(Date.now() + 60_000).toISOString()
      }
    }
    if (path === '/v1/work-deliverables/spaces') {
      spacesCalls.push(body)
      return typeof spacesResponse === 'function' ? spacesResponse(body) : spacesResponse
    }
    if (path === '/v1/work-deliverables/surface/status') {
      return { active: true }
    }
    throw new Error(`Unexpected broker path: ${path}`)
  })

  const ctx = {
    sessions: { get: (id) => sessions.get(id) },
    agents: { get: (id) => id === session.id ? { session } : undefined },
    tools: {
      get: (name, agent) => name === 'present' && present && agent?.session === session
        ? { name: 'present' }
        : undefined,
      register: (definition) => {
        registeredTool = definition
        return () => undefined
      }
    },
    sessionQuery: {
      async listEvents(sessionId) {
        return [...events.values()].map((item) => ({
          sessionId,
          seq: item.seq,
          type: item.type,
          time: item.time,
          surface: 'current'
        }))
      },
      async readEvent({ sessionId, seq }) {
        const target = events.get(seq)
        if (!target) throw Object.assign(new Error('not found'), { code: 'SESSION_QUERY_EVENT_NOT_FOUND' })
        return { session: { id: sessionId }, target, events: [target], startSeq: seq, endSeq: seq }
      }
    },
    sessionProjections: {
      stateOf: (target) => target === session
        ? { openTurnStartSeq: 4, lastStepStartSeq: 5, lastStepBoundary: {}, lastTurn: 2 }
        : undefined
    },
    workspaceFiles: {
      async stat({ sessionId, workspaceRoot: root }, path) {
        expect(sessionId).toBe(session.id)
        expect(root).toBe(workspaceRoot)
        if (path === currentPath) return { absolutePath: path, version: 'current-v1', bytes: 120 }
        if (path === secondPath) return { absolutePath: path, version: 'notes-v1', bytes: 40 }
        if (path === resolve(workspaceRoot, 'older.xlsx')) {
          return { absolutePath: path, version: 'older-v1', bytes: 30 }
        }
        throw Object.assign(new Error('not found'), { code: 'workspace-file/not-found' })
      }
    },
    connection: {
      fetch: {
        register: (route) => {
          registeredRoute = route
          return () => undefined
        }
      }
    },
    systemPrompt: { context: () => () => undefined },
    on: () => () => undefined,
    effect: (callback) => {
      callback()
      return () => undefined
    }
  }
  const handle = applyWorkDeliverables(ctx, {
    state: () => account,
    refreshState: async () => undefined,
    brokerJson,
    brokerUpload: async () => ({ upload: { filePath: '/tmp/private.pdf', fileName: 'report.pdf', repeat: false } })
  })

  const post = async (body, signal) => registeredRoute.fetch(new Request(
    `http://127.0.0.1${WORK_DELIVERABLE_ROUTE}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
      signal
    }
  ))

  return {
    brokerJson,
    handle,
    post,
    verifyCalls,
    spacesCalls,
    session,
    child,
    currentPath,
    get route() { return registeredRoute },
    get tool() { return registeredTool },
    setAccount(value) { account = value },
    setBrokerError(value) { brokerError = value },
    setLeaseResponse(value) { leaseResponse = value },
    setPresent(value) { present = value },
    setSpacesResponse(value) { spacesResponse = value }
  }
}

async function body(response) {
  return { status: response.status, value: await response.json() }
}

describe('Work deliverable host route availability', () => {
  it('reports present, connection and current-turn availability without requiring a token', async () => {
    const fixtureValue = fixture()
    const response = await body(await fixtureValue.post({
      operation: 'availability',
      sessionId: 'session-1'
    }))
    expect(response).toEqual({
      status: 200,
      value: {
        presentAvailable: true,
        surfaceActive: false,
        hasLease: false,
        connectionReady: true,
        filesAvailable: true
      }
    })
    expect(JSON.stringify(response.value)).not.toContain(fixtureValue.currentPath)
  })

  it('checks the surface lease only when a token is supplied', async () => {
    const fixtureValue = fixture()
    const response = await body(await fixtureValue.post({
      operation: 'availability',
      sessionId: 'session-1',
      token
    }))
    expect(response.value).toMatchObject({ presentAvailable: true, surfaceActive: true, hasLease: true })
    expect(fixtureValue.verifyCalls).toEqual([{ token, sessionId: 'session-1' }])
  })

  it('degrades unavailable capabilities to false', async () => {
    const fixtureValue = fixture({ present: false })
    const response = await body(await fixtureValue.post({
      operation: 'availability',
      sessionId: 'session-1'
    }))
    expect(response.value).toEqual({
      presentAvailable: false,
      surfaceActive: false,
      hasLease: false,
      connectionReady: true,
      filesAvailable: false
    })
    fixtureValue.setPresent(true)
    fixtureValue.setAccount({ connected: false })
    const disconnected = await body(await fixtureValue.post({
      operation: 'availability',
      sessionId: 'session-1'
    }))
    expect(disconnected.value).toMatchObject({ connectionReady: false, surfaceActive: false, filesAvailable: true })
  })
})

describe('Work deliverable prepare route', () => {
  it('verifies the lease, resolves a same-session action URL, and hides the absolute path', async () => {
    const fixtureValue = fixture()
    const response = await body(await fixtureValue.post({
      operation: 'prepare',
      token,
      sessionId: 'session-1',
      actionUrl: '/api/present.open?sessionId=session-1&seq=4&index=0'
    }))
    expect(response.status).toBe(200)
    expect(response.value.proposalId).toMatch(/^[0-9a-f-]{36}$/u)
    expect(response.value.files).toEqual([{
      seq: 4,
      index: 0,
      name: 'report.pdf',
      description: 'Current report',
      turn: 2,
      sizeBytes: 120
    }])
    expect(response.value.files[0]).not.toHaveProperty('absolutePath')
    expect(JSON.stringify(response.value)).not.toContain(fixtureValue.currentPath)
    expect(fixtureValue.verifyCalls).toEqual([{ token, sessionId: 'session-1' }])
  })

  it('accepts the browser-relative action URL emitted by the deliverable card', async () => {
    const fixtureValue = fixture()
    const response = await body(await fixtureValue.post({
      operation: 'prepare',
      token,
      sessionId: 'session-1',
      actionUrl: 'api/present.open?sessionId=session-1&seq=4&index=0'
    }))
    expect(response.status).toBe(200)
    expect(response.value.files).toEqual([{
      seq: 4,
      index: 0,
      name: 'report.pdf',
      description: 'Current report',
      turn: 2,
      sizeBytes: 120
    }])
  })

  it('prefers a unique space hint and returns display-only space metadata', async () => {
    const fixtureValue = fixture({
      spacesResponse: {
        spaces: [
          { id: 7, name: 'Policies and Procedures' },
          { id: 8, name: 'Reports' }
        ]
      }
    })
    const response = await body(await fixtureValue.post({
      operation: 'prepare',
      token,
      sessionId: 'session-1',
      files: [{ seq: 4, index: 0 }, { seq: 4, index: 1 }],
      spaceHint: 'Reports'
    }))
    expect(response.status).toBe(200)
    expect(response.value.files.map((file) => file.name)).toEqual(['report.pdf', 'notes.txt'])
    expect(response.value.suggestedSpace).toEqual({ id: 8, name: 'Reports' })
    expect(response.value.spaceHintStatus).toBe('matched')
    expect(fixtureValue.spacesCalls).toEqual([{ connectionKey: 'account-a', keyword: 'Reports' }])
  })

  it('does not fall back to remembered space when the current hint is missing or ambiguous', async () => {
    const fixtureValue = fixture({
      spacesResponse: (request) => request.keyword === 'Duplicate'
        ? { spaces: [{ id: 1, name: 'Duplicate' }, { id: 2, name: 'Duplicate' }] }
        : { spaces: [] }
    })
    const first = await body(await fixtureValue.post({
      operation: 'prepare',
      token,
      sessionId: 'session-1',
      files: [{ seq: 4, index: 0 }],
      spaceHint: 'Duplicate'
    }))
    expect(first.value.suggestedSpace).toBeUndefined()
    expect(first.value.spaceHintStatus).toBe('ambiguous')
    const second = await body(await fixtureValue.post({
      operation: 'prepare',
      token,
      sessionId: 'session-1',
      files: [{ seq: 4, index: 0 }],
      spaceHint: 'Missing'
    }))
    expect(second.value.suggestedSpace).toBeUndefined()
    expect(second.value.spaceHintStatus).toBe('missing')
  })

  it('fails closed for missing token, account changes, expired leases, and delegated sessions', async () => {
    const fixtureValue = fixture()
    const noToken = await body(await fixtureValue.post({
      operation: 'prepare',
      sessionId: 'session-1',
      files: [{ seq: 4, index: 0 }]
    }))
    expect(noToken).toMatchObject({ status: 403, value: { errorCode: 'SURFACE_REQUIRED' } })
    expect(fixtureValue.verifyCalls).toHaveLength(0)

    fixtureValue.setLeaseResponse(() => ({
      leaseId: 'lease-a',
      sessionId: 'session-1',
      connectionKey: 'account-b'
    }))
    const accountChanged = await body(await fixtureValue.post({
      operation: 'prepare',
      token,
      sessionId: 'session-1',
      files: [{ seq: 4, index: 0 }]
    }))
    expect(accountChanged).toMatchObject({ status: 403, value: { errorCode: 'ACCOUNT_CHANGED' } })

    fixtureValue.setLeaseResponse(() => ({
      leaseId: 'lease-a',
      sessionId: 'other-session',
      connectionKey: 'account-a'
    }))
    const wrongSession = await body(await fixtureValue.post({
      operation: 'prepare',
      token,
      sessionId: 'session-1',
      files: [{ seq: 4, index: 0 }]
    }))
    expect(wrongSession).toMatchObject({ status: 502, value: { errorCode: 'INVALID_RESPONSE' } })

    fixtureValue.setLeaseResponse(undefined)
    fixtureValue.setBrokerError(Object.assign(new Error('expired'), {
      status: 403,
      errorCode: 'SURFACE_EXPIRED'
    }))
    const expired = await body(await fixtureValue.post({
      operation: 'prepare',
      token,
      sessionId: 'session-1',
      files: [{ seq: 4, index: 0 }]
    }))
    expect(expired).toMatchObject({ status: 403, value: { errorCode: 'SURFACE_EXPIRED' } })

    fixtureValue.setBrokerError(undefined)
    const delegated = await body(await fixtureValue.post({
      operation: 'prepare',
      token,
      sessionId: 'child',
      files: [{ seq: 4, index: 0 }]
    }))
    expect(delegated).toMatchObject({ status: 403, value: { errorCode: 'NOT_MAIN_SESSION' } })
  })

  it('rejects cross-session action URLs, unavailable present, and unknown operation fields', async () => {
    const fixtureValue = fixture()
    const crossSession = await body(await fixtureValue.post({
      operation: 'prepare',
      token,
      sessionId: 'session-1',
      actionUrl: '/api/present.open?sessionId=child&seq=4&index=0'
    }))
    expect(crossSession).toMatchObject({ status: 404, value: { errorCode: 'DELIVERABLE_NOT_FOUND' } })

    fixtureValue.setPresent(false)
    const noPresent = await body(await fixtureValue.post({
      operation: 'prepare',
      token,
      sessionId: 'session-1',
      files: [{ seq: 4, index: 0 }]
    }))
    expect(noPresent).toMatchObject({ status: 409, value: { errorCode: 'PRESENT_UNAVAILABLE' } })

    fixtureValue.setPresent(true)
    const unknown = await body(await fixtureValue.post({
      operation: 'unexpected',
      sessionId: 'session-1'
    }))
    expect(unknown).toMatchObject({ status: 400, value: { errorCode: 'INVALID_REQUEST' } })
    const extra = await body(await fixtureValue.post({
      operation: 'availability',
      sessionId: 'session-1',
      absolutePath: fixtureValue.currentPath
    }))
    expect(extra).toMatchObject({ status: 400, value: { errorCode: 'INVALID_REQUEST' } })
  })
})

describe('Work deliverable spaces route', () => {
  it('requires a token and forwards the verified account connection to the Broker', async () => {
    const fixtureValue = fixture({
      spacesResponse: { spaces: [{ id: 7, name: 'Policies', description: 'Team policies' }] }
    })
    const response = await body(await fixtureValue.post({
      operation: 'spaces',
      token,
      sessionId: 'session-1',
      keyword: ' pol '
    }))
    expect(response).toEqual({
      status: 200,
      value: { spaces: [{ id: 7, name: 'Policies', description: 'Team policies' }] }
    })
    expect(fixtureValue.spacesCalls).toEqual([{ connectionKey: 'account-a', keyword: 'pol' }])

    const noToken = await body(await fixtureValue.post({
      operation: 'spaces',
      sessionId: 'session-1'
    }))
    expect(noToken).toMatchObject({ status: 403, value: { errorCode: 'SURFACE_REQUIRED' } })
  })
})

describe('Work deliverable route body limits', () => {
  it('rejects malformed JSON, oversized bodies, and non-object operations', async () => {
    const fixtureValue = fixture()
    const malformed = await body(await fixtureValue.post('{'))
    expect(malformed).toMatchObject({ status: 400, value: { errorCode: 'INVALID_REQUEST' } })

    const oversized = JSON.stringify({
      operation: 'availability',
      sessionId: 'session-1',
      padding: 'x'.repeat(WORK_DELIVERABLE_BODY_LIMIT)
    })
    const tooLarge = await body(await fixtureValue.post(oversized))
    expect(tooLarge).toMatchObject({ status: 413, value: { errorCode: 'BODY_TOO_LARGE' } })

    const arrayBody = await body(await fixtureValue.post('[]'))
    expect(arrayBody).toMatchObject({ status: 400, value: { errorCode: 'INVALID_REQUEST' } })
  })
})
