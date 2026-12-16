import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { applyWorkDeliverables } from '../packages/dsh-desktop-enterprise/work-deliverables.js'

function fixture(options = {}) {
  const workspaceRoot = resolve(process.cwd(), 'workspace')
  const current = resolve(workspaceRoot, 'report.pdf')
  const second = resolve(workspaceRoot, 'notes.txt')
  const older = resolve(workspaceRoot, 'older.xlsx')
  const foreign = resolve(workspaceRoot, 'foreign.pdf')
  const session = { id: 'session-1', header: { cwd: workspaceRoot, delegationDepth: 0 } }
  const foreignSession = { id: 'other-session', header: { cwd: workspaceRoot, delegationDepth: 0 } }
  const sessions = new Map([
    ['session-1', session],
    ['other-session', foreignSession]
  ])
  const events = new Map([
    [2, {
      seq: 2,
      type: 'deliverables/presented',
      time: 2,
      data: { turn: 1, callId: 'call-1', files: [{ path: older, description: 'Earlier sheet' }] }
    }],
    [5, {
      seq: 5,
      type: 'deliverables/presented',
      time: 5,
      data: {
        turn: 2,
        callId: 'call-2',
        files: [{ path: current, description: 'Current report' }, { path: second }]
      }
    }]
  ])
  let present = options.present ?? true
  let hasLease = options.hasLease ?? true
  let tool
  const brokerCalls = []
  const brokerJson = vi.fn(async (path, body) => {
    brokerCalls.push({ path, body })
    if (path === '/v1/work-deliverables/surface/status') {
      return hasLease ? { active: true, expiresAt: new Date(Date.now() + 60_000).toISOString() } : { active: false }
    }
    throw new Error(`Unexpected tool broker call: ${path}`)
  })
  const ctx = {
    sessions: { get: (id) => sessions.get(id) },
    agents: { get: (id) => id === session.id ? { session } : undefined },
    tools: {
      get: (name, agent) => name === 'present' && present && agent?.session === session
        ? { name: 'present' }
        : undefined,
      register: (definition) => {
        tool = definition
        return () => undefined
      }
    },
    sessionQuery: {
      async listEvents(sessionId) {
        return [...events.values()].map((event) => ({
          sessionId,
          seq: event.seq,
          type: event.type,
          time: event.time,
          surface: 'current'
        }))
      },
      async readEvent({ sessionId, seq }) {
        if (sessionId === foreignSession.id && seq === 9) {
          return {
            session: { id: sessionId },
            target: {
              seq: 9,
              type: 'deliverables/presented',
              data: { turn: 1, files: [{ path: foreign }] }
            },
            events: []
          }
        }
        const target = events.get(seq)
        if (!target) throw Object.assign(new Error('not found'), { code: 'SESSION_QUERY_EVENT_NOT_FOUND' })
        return { session: { id: sessionId }, target, events: [target], startSeq: seq, endSeq: seq }
      }
    },
    sessionProjections: {
      stateOf: (target) => target === session
        ? { openTurnStartSeq: 5, lastStepStartSeq: 6, lastStepBoundary: {}, lastTurn: 2 }
        : undefined
    },
    workspaceFiles: {
      async stat({ workspaceRoot: root }, path) {
        if (path !== current && path !== second && path !== older) {
          throw Object.assign(new Error('not found'), { code: 'workspace-file/not-found' })
        }
        expect(root).toBe(workspaceRoot)
        return {
          absolutePath: path,
          version: path === current ? 'v1' : 'v2',
          bytes: path === current ? 120 : 20
        }
      }
    },
    connection: { fetch: { register: () => () => undefined } },
    systemPrompt: { context: () => () => undefined },
    on: () => () => undefined,
    effect: (callback) => {
      callback()
      return () => undefined
    }
  }
  applyWorkDeliverables(ctx, {
    state: () => ({ connected: true, connectionKey: 'account-a' }),
    refreshState: async () => undefined,
    brokerJson,
    brokerUpload: async () => {
      throw new Error('The tool must not upload.')
    }
  })
  const execute = (args) => tool.execute(args, {
    agent: { session },
    signal: new AbortController().signal
  })
  return {
    tool,
    execute,
    session,
    current,
    second,
    older,
    foreign,
    setPresent(value) { present = value },
    setLease(value) { hasLease = value },
    brokerCalls
  }
}

describe('bisheng_knowledge_save model tool', () => {
  it('is registered as non-concurrency-safe and returns display-only current-turn coordinates', async () => {
    const value = fixture()
    expect(value.tool.name).toBe('bisheng_knowledge_save')
    expect(value.tool.isConcurrencySafe()).toBe(false)
    const output = await value.execute({})
    expect(output).toEqual({
      files: [
        {
          seq: 5,
          index: 0,
          name: 'report.pdf',
          description: 'Current report',
          turn: 2,
          sizeBytes: 120
        },
        {
          seq: 5,
          index: 1,
          name: 'notes.txt',
          turn: 2,
          sizeBytes: 20
        }
      ],
      count: 2,
      turn: 2
    })
    expect(JSON.stringify(output)).not.toContain(value.current)
    expect(JSON.stringify(output)).not.toContain(value.second)
    expect(value.brokerCalls).toEqual([{
      path: '/v1/work-deliverables/surface/status',
      body: { sessionId: 'session-1' }
    }])
    expect(value.tool.output.presentationMeta({}, output)).toEqual({
      kind: 'work-deliverable-save',
      ...output
    })
  })

  it('resolves exact earlier paths relative to the session workspace without scanning', async () => {
    const value = fixture()
    const output = await value.execute({ paths: ['older.xlsx'], spaceHint: ' Reports ' })
    expect(output.files).toEqual([{
      seq: 2,
      index: 0,
      name: 'older.xlsx',
      description: 'Earlier sheet',
      turn: 1,
      sizeBytes: 20
    }])
    expect(output.turn).toBe(1)
    expect(output.spaceHint).toBe('Reports')
  })

  it('rejects paths that were not presented in this session, including foreign-session files', async () => {
    const value = fixture()
    const notPresented = await value.execute({ paths: ['invented.pdf'] }).catch((error) => error)
    expect(notPresented).toMatchObject({ code: 'DELIVERABLE_NOT_FOUND' })
    expect(String(notPresented.message)).not.toContain(value.foreign)
    const foreign = await value.execute({ paths: [value.foreign] }).catch((error) => error)
    expect(foreign).toMatchObject({ code: 'DELIVERABLE_NOT_FOUND' })
    expect(String(foreign.message)).not.toContain(value.foreign)
  })

  it('refuses without a surface lease before returning file coordinates', async () => {
    const value = fixture({ hasLease: false })
    const error = await value.execute({}).catch((failure) => failure)
    expect(error).toMatchObject({ code: 'SURFACE_REQUIRED' })
    expect(String(error.message)).not.toContain(value.current)
    expect(String(error.message)).not.toContain(value.second)
  })

  it('reports PRESENT_UNAVAILABLE instead of falling back to workspace paths', async () => {
    const value = fixture({ present: false })
    const error = await value.execute({ paths: ['report.pdf'] }).catch((failure) => failure)
    expect(error).toMatchObject({ code: 'PRESENT_UNAVAILABLE' })
    expect(String(error.message)).not.toContain('workspace')
    expect(value.brokerCalls).toHaveLength(0)
  })

  it('validates optional arguments and requires a live main session', async () => {
    const value = fixture()
    const invalidPaths = await value.execute({ paths: [] }).catch((error) => error)
    expect(invalidPaths).toMatchObject({ code: 'INVALID_REQUEST' })
    const invalidHint = await value.execute({ spaceHint: '   ' }).catch((error) => error)
    expect(invalidHint).toMatchObject({ code: 'INVALID_REQUEST' })
    const tooMany = await value.execute({
      paths: Array.from({ length: 9 }, (_, index) => `file-${index}.pdf`)
    }).catch((error) => error)
    expect(tooMany).toMatchObject({ code: 'INVALID_REQUEST' })

    const toolExecute = value.tool.execute.bind(value.tool)
    const missingSession = await toolExecute({}, {
      agent: undefined,
      signal: new AbortController().signal
    }).catch((error) => error)
    expect(missingSession).toMatchObject({ code: 'SESSION_NOT_FOUND' })
  })
})
