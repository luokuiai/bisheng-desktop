import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  WORK_DELIVERABLE_ROUTE,
  WorkDeliverableError,
  applyWorkDeliverables,
  isWorkDeliverableError,
  workDeliverableErrorPayload
} from '../packages/dsh-desktop-enterprise/work-deliverables.js'

const token = 'a'.repeat(43)

function baseFixture(options = {}) {
  const workspaceRoot = resolve(process.cwd(), 'workspace')
  const path = resolve(workspaceRoot, 'report.pdf')
  const session = {
    id: 'session-1',
    header: options.header ?? { cwd: workspaceRoot, delegationDepth: 0 }
  }
  const event = {
    seq: 4,
    type: 'deliverables/presented',
    time: 4,
    data: { turn: 2, callId: 'call-1', files: [{ path }] }
  }
  let route
  let tool
  let prompt
  const ctx = {
    sessions: { get: (id) => id === session.id ? session : undefined },
    agents: options.agents ?? { get: (id) => id === session.id ? { session } : undefined },
    tools: options.tools ?? {
      get: (name) => name === 'present' ? { name: 'present' } : undefined,
      register: (definition) => {
        tool = definition
        return () => undefined
      }
    },
    sessionProjections: options.includeProjections === false ? undefined : {
      stateOf: (target) => target === session
        ? { openTurnStartSeq: 4, lastStepStartSeq: 5, lastStepBoundary: {}, lastTurn: 2 }
        : undefined
    },
    sessionQuery: options.includeSessionQuery === false ? undefined : {
      async listEvents(sessionId) {
        return [{ sessionId, seq: 4, type: event.type, time: 4, surface: 'current' }]
      },
      async readEvent({ sessionId, seq }) {
        if (seq !== 4) throw Object.assign(new Error('not found'), { code: 'SESSION_QUERY_EVENT_NOT_FOUND' })
        return { session: { id: sessionId }, target: event, events: [event], startSeq: seq, endSeq: seq }
      }
    },
    workspaceFiles: options.includeWorkspaceFiles === false ? undefined : {
      async stat({ workspaceRoot: root }) {
        expect(root).toBe(workspaceRoot)
        return { absolutePath: path, version: 'v1', bytes: 10, type: 'file' }
      }
    },
    connection: {
      fetch: {
        register: (definition) => {
          route = definition
          return () => undefined
        }
      }
    },
    systemPrompt: {
      context: (definition) => {
        prompt = definition
        return () => undefined
      }
    },
    on: () => () => undefined,
    effect: (callback) => {
      callback()
      return () => undefined
    }
  }
  const brokerJson = Object.prototype.hasOwnProperty.call(options, 'brokerJson')
    ? options.brokerJson
    : vi.fn(async (brokerPath, body) => {
    if (brokerPath === '/v1/work-deliverables/surface/verify') {
      return {
        leaseId: 'lease-a',
        sessionId: body.sessionId,
        connectionKey: 'account-a',
        expiresAt: new Date(Date.now() + 60_000).toISOString()
      }
    }
    if (brokerPath === '/v1/work-deliverables/spaces') {
      return { spaces: options.spaces ?? [{ id: 7, name: 'Policies' }] }
    }
    if (brokerPath === '/v1/work-deliverables/surface/status') {
      return { active: true }
    }
        throw new Error(`Unexpected broker call: ${brokerPath}`)
      })
  const handle = applyWorkDeliverables(ctx, {
    state: () => options.account ?? { connected: true, connectionKey: 'account-a' },
    refreshState: options.refreshState ?? (async () => undefined),
    brokerJson,
    brokerUpload: options.withUpload === false
      ? undefined
      : async (input) => ({
          upload: { filePath: `/tmp/${input.fileName}`, fileName: input.fileName, repeat: false }
        })
  })
  const post = (body, signal) => route.fetch(new Request(
    `http://127.0.0.1${WORK_DELIVERABLE_ROUTE}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal
    }
  ))
  return {
    path,
    session,
    handle,
    post,
    route,
    get tool() { return tool },
    get prompt() { return prompt }
  }
}

async function json(response) {
  return { status: response.status, value: await response.json() }
}

function prepareBody() {
  return {
    operation: 'prepare',
    token,
    sessionId: 'session-1',
    files: [{ seq: 4, index: 0 }]
  }
}

describe('Work deliverable runtime compatibility', () => {
  it('loads with no optional services and exposes a stable cleanup function', () => {
    const handle = applyWorkDeliverables({}, {})
    expect(handle).toEqual({ clear: expect.any(Function) })
    expect(() => handle.clear()).not.toThrow()
  })

  it('fails closed when session history, projections, workspace files, or cwd are unavailable', async () => {
    const noHistory = baseFixture({ includeSessionQuery: false })
    const unavailable = await json(await noHistory.post(prepareBody()))
    expect(unavailable).toMatchObject({ status: 503, value: { errorCode: 'UNSUPPORTED' } })
    const noHistoryAvailability = await json(await noHistory.post({
      operation: 'availability',
      sessionId: 'session-1'
    }))
    expect(noHistoryAvailability.value).toEqual({
      presentAvailable: true,
      surfaceActive: false,
      hasLease: false,
      connectionReady: true,
      filesAvailable: false
    })

    const noWorkspace = baseFixture({ includeWorkspaceFiles: false })
    const noWorkspaceResponse = await json(await noWorkspace.post(prepareBody()))
    expect(noWorkspaceResponse).toMatchObject({ status: 503, value: { errorCode: 'UNSUPPORTED' } })

    const noCwd = baseFixture({ header: { delegationDepth: 0 } })
    const noCwdResponse = await json(await noCwd.post(prepareBody()))
    expect(noCwdResponse).toMatchObject({ status: 409, value: { errorCode: 'WORKSPACE_UNAVAILABLE' } })

    const noProjection = baseFixture({ includeProjections: false })
    const noProjectionAvailability = await json(await noProjection.post({
      operation: 'availability',
      sessionId: 'session-1'
    }))
    expect(noProjectionAvailability.value).toMatchObject({
      presentAvailable: true,
      filesAvailable: false
    })
  })

  it('reports present unavailable when the tool scope or agent is missing', async () => {
    const noTools = baseFixture({
      tools: { register: () => () => undefined }
    })
    const noToolsResponse = await json(await noTools.post({
      operation: 'availability',
      sessionId: 'session-1'
    }))
    expect(noToolsResponse.value.presentAvailable).toBe(false)

    const noAgent = baseFixture({ agents: { get: () => undefined } })
    const noAgentResponse = await json(await noAgent.post({
      operation: 'availability',
      sessionId: 'session-1'
    }))
    expect(noAgentResponse.value.presentAvailable).toBe(false)
  })

  it('requires the broker and upload transport for prepare and save', async () => {
    const noBroker = baseFixture({ brokerJson: undefined })
    const noBrokerResponse = await json(await noBroker.post(prepareBody()))
    expect(noBrokerResponse).toMatchObject({ status: 503, value: { errorCode: 'UNSUPPORTED' } })

    const noUpload = baseFixture({ withUpload: false })
    const prepared = await json(await noUpload.post(prepareBody()))
    expect(prepared.status).toBe(200)
    const save = await json(await noUpload.post({
      operation: 'save',
      token,
      sessionId: 'session-1',
      proposalId: prepared.value.proposalId,
      spaceId: 7
    }))
    expect(save).toMatchObject({ status: 503, value: { errorCode: 'UNSUPPORTED' } })
  })

  it('sanitizes broker failures and unknown errors', async () => {
    const secret = 'token=secret local=/private/report.pdf'
    const brokerFailure = baseFixture({
      brokerJson: async () => {
        throw Object.assign(new Error(secret), { status: 500, errorCode: 'UPLOAD_FAILED' })
      }
    })
    const response = await json(await brokerFailure.post(prepareBody()))
    expect(response.status).toBe(502)
    expect(response.value.errorCode).toBe('UPLOAD_FAILED')
    expect(response.value.error).not.toContain(secret)
    expect(response.value.error).not.toContain('report.pdf')

    expect(workDeliverableErrorPayload(new Error(secret))).toEqual({
      error: 'The save request failed.',
      errorCode: 'INTERNAL_ERROR'
    })
    const known = new WorkDeliverableError('SURFACE_EXPIRED', 'Reopen this Work task.', 403)
    expect(isWorkDeliverableError(known)).toBe(true)
    expect(workDeliverableErrorPayload(known)).toEqual({
      error: 'Reopen this Work task.',
      errorCode: 'SURFACE_EXPIRED'
    })
  })

  it('returns the stable request error for unknown operations and rejects arbitrary paths', async () => {
    const value = baseFixture()
    const unknown = await json(await value.post({
      operation: 'delete',
      sessionId: 'session-1'
    }))
    expect(unknown).toMatchObject({ status: 400, value: { errorCode: 'INVALID_REQUEST' } })
    const arbitrary = await json(await value.post({
      operation: 'prepare',
      token,
      sessionId: 'session-1',
      files: [{ seq: 4, index: 0, path: value.path }]
    }))
    expect(arbitrary).toMatchObject({ status: 400, value: { errorCode: 'INVALID_REQUEST' } })
    expect(JSON.stringify(arbitrary.value)).not.toContain(value.path)
  })

  it('rejects model saving when the Broker reports no lease without returning coordinates', async () => {
    const value = baseFixture({
      brokerJson: async (path) => path === '/v1/work-deliverables/surface/status'
        ? { active: false }
        : { spaces: [] }
    })
    const error = await value.tool.execute({}, {
      agent: { session: value.session },
      signal: new AbortController().signal
    }).catch((failure) => failure)
    expect(error).toMatchObject({ code: 'SURFACE_REQUIRED' })
    expect(String(error.message)).not.toContain(value.path)
  })
})
