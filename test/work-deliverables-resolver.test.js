import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createWorkDeliverableResolver } from '../packages/dsh-desktop-enterprise/work-deliverables.js'

function fixture() {
  const workspaceRoot = resolve(process.cwd(), 'workspace')
  const currentPath = resolve(workspaceRoot, 'report.pdf')
  const olderPath = resolve(workspaceRoot, 'older.xlsx')
  const directoryPath = resolve(workspaceRoot, 'folder')
  const missingPath = resolve(workspaceRoot, 'missing.pdf')
  const session = { id: 'session-1', header: { cwd: workspaceRoot, delegationDepth: 0 } }
  const child = { id: 'child', header: { cwd: workspaceRoot, delegationDepth: 1 } }
  const sessions = new Map([['session-1', session], ['child', child]])
  const events = new Map([
    [1, {
      type: 'deliverables/presented',
      seq: 1,
      time: 1,
      data: { turn: 1, callId: 'call-1', files: [{ path: olderPath, description: 'Earlier work' }] }
    }],
    [4, {
      type: 'deliverables/presented',
      seq: 4,
      time: 4,
      data: { turn: 2, callId: 'call-2', files: [{ path: currentPath, description: 'Current work' }] }
    }],
    [6, {
      type: 'deliverables/presented',
      seq: 6,
      time: 6,
      data: { turn: 3, callId: 'call-3', files: [{ path: directoryPath }] }
    }],
    [8, {
      type: 'deliverables/presented',
      seq: 8,
      time: 8,
      data: { turn: 3, callId: 'call-4', files: [{ path: missingPath }] }
    }],
    [9, { type: 'tool/result', seq: 9, time: 9, data: {} }]
  ])
  let present = true
  const agent = { id: session.id, session }
  const ctx = {
    sessions: { get: (id) => sessions.get(id) },
    agents: { get: (id) => id === session.id ? agent : undefined },
    tools: { get: (name) => present ? { name } : undefined },
    sessionProjections: {
      stateOf: (target) => target === session
        ? { openTurnStartSeq: 4, lastStepStartSeq: 5, lastStepBoundary: { kind: 'start', seq: 5 }, lastTurn: 2 }
        : undefined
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
        const target = events.get(seq)
        if (!target) throw Object.assign(new Error('not found'), { code: 'SESSION_QUERY_EVENT_NOT_FOUND' })
        return {
          session: { id: sessionId },
          inheritedEventCount: 0,
          target,
          events: [target],
          startSeq: seq,
          endSeq: seq
        }
      }
    },
    workspaceFiles: {
      async stat({ workspaceRoot: root }, path) {
        if (path === directoryPath) {
          throw Object.assign(new Error('not regular'), { code: 'workspace-file/not-regular-file' })
        }
        if (path === missingPath) {
          throw Object.assign(new Error('not found'), { code: 'workspace-file/not-found' })
        }
        if (path !== currentPath && path !== olderPath) {
          throw Object.assign(new Error('not found'), { code: 'workspace-file/not-found' })
        }
        expect(root).toBe(workspaceRoot)
        return {
          absolutePath: path,
          version: path === currentPath ? 'current-v1' : 'older-v1',
          bytes: path === currentPath ? 120 : 80
        }
      }
    }
  }
  return {
    ctx,
    session,
    currentPath,
    olderPath,
    directoryPath,
    setPresent(value) {
      present = value
    },
    resolver: createWorkDeliverableResolver(ctx)
  }
}

describe('Work deliverable resolver', () => {
  it('resolves the current turn and explicit earlier files without scanning the workspace', async () => {
    const { resolver, currentPath, olderPath } = fixture()
    const current = await resolver.resolveCurrentTurn('session-1')
    expect(current.turn).toBe(2)
    expect(current.files).toHaveLength(1)
    expect(current.files[0]).toMatchObject({
      seq: 4,
      index: 0,
      name: 'report.pdf',
      description: 'Current work',
      turn: 2,
      absolutePath: currentPath,
      version: 'current-v1',
      bytes: 120
    })

    const explicit = await resolver.resolvePaths('session-1', ['older.xlsx'])
    expect(explicit).toHaveLength(1)
    expect(explicit[0]).toMatchObject({
      seq: 1,
      index: 0,
      name: 'older.xlsx',
      turn: 1,
      absolutePath: olderPath
    })
  })

  it('requires an authenticated present.open URL for the same session', async () => {
    const { resolver } = fixture()
    await expect(resolver.resolveActionUrl(
      'session-1',
      '/api/present.open?sessionId=other&seq=4&index=0'
    )).rejects.toThrow('another Work task')
    await expect(resolver.resolveActionUrl(
      'session-1',
      'https://other.test/api/present.open?sessionId=session-1&seq=4&index=0'
    )).rejects.toThrow('action is invalid')
    await expect(resolver.resolveActionUrl(
      'session-1',
      '//other.test/api/present.open?sessionId=session-1&seq=4&index=0'
    )).rejects.toThrow('action is invalid')
    await expect(resolver.resolveActionUrl(
      'session-1',
      '/api/present.open?sessionId=session-1&seq=4&index=0&redirect=other'
    )).rejects.toThrow('action is invalid')
    const file = await resolver.resolveActionUrl(
      'session-1',
      '/api/present.open?sessionId=session-1&seq=4&index=0'
    )
    expect(file.name).toBe('report.pdf')
  })

  it('rejects non-present events, out-of-range indexes, directories, and missing files', async () => {
    const { resolver } = fixture()
    await expect(resolver.resolveCoordinate('session-1', { seq: 9, index: 0 }))
      .rejects.toThrow('not a delivered file')
    await expect(resolver.resolveCoordinate('session-1', { seq: 4, index: 1 }))
      .rejects.toThrow('out of range')
    await expect(resolver.resolveCoordinate('session-1', { seq: 6, index: 0 }))
      .rejects.toThrow('not a regular file')
    await expect(resolver.resolveCoordinate('session-1', { seq: 8, index: 0 }))
      .rejects.toThrow('no longer exists')
  })

  it('rejects paths outside the presented set and delegated sessions', async () => {
    const { resolver } = fixture()
    await expect(resolver.resolvePaths('session-1', ['not-presented.pdf']))
      .rejects.toThrow('not presented')
    await expect(resolver.resolveCurrentTurn('child')).rejects.toThrow('main Work task')
  })

  it('checks present visibility through the agent tool scope', () => {
    const { resolver, session, setPresent } = fixture()
    expect(resolver.presentAvailable(session)).toBe(true)
    setPresent(false)
    expect(resolver.presentAvailable(session)).toBe(false)
  })
})
