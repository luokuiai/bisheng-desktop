import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  WORK_DELIVERABLE_PROPOSAL_TTL_MS,
  assertWorkDeliverableFileUnchanged,
  createWorkDeliverableProposalStore,
  proposalView
} from '../packages/dsh-desktop-enterprise/work-deliverables.js'

function fixture() {
  let currentTime = 1_000
  const session = { id: 'session-1', header: { cwd: resolve(process.cwd(), 'workspace') } }
  const absolutePath = resolve(session.header.cwd, 'report.pdf')
  const file = {
    seq: 4,
    index: 0,
    name: 'report.pdf',
    description: 'Quarterly report',
    turn: 2,
    absolutePath,
    version: 'v1',
    bytes: 42
  }
  const store = createWorkDeliverableProposalStore({ now: () => currentTime })
  return {
    store,
    session,
    file,
    advance(milliseconds) {
      currentTime += milliseconds
    }
  }
}

function create(store, session, file) {
  return store.create({
    session,
    connectionKey: 'account-a',
    leaseId: 'lease-a',
    leaseExpiresAtMs: 10_000,
    files: [file],
    suggestedSpace: { id: 7, name: 'Reports' },
    spaceHintStatus: 'matched'
  })
}

describe('Work deliverable proposals', () => {
  it('returns a display-only proposal and consumes it once', () => {
    const { store, session, file } = fixture()
    const proposal = create(store, session, file)
    expect(proposalView(proposal)).toEqual({
      proposalId: proposal.proposalId,
      sessionId: 'session-1',
      files: [{
        seq: 4,
        index: 0,
        name: 'report.pdf',
        description: 'Quarterly report',
        turn: 2,
        sizeBytes: 42
      }],
      suggestedSpace: { id: 7, name: 'Reports' },
      spaceHintStatus: 'matched',
      expiresAt: new Date(1_000 + WORK_DELIVERABLE_PROPOSAL_TTL_MS).toISOString()
    })
    expect(JSON.stringify(proposalView(proposal))).not.toContain(file.absolutePath)
    expect(store.consume(proposal.proposalId, {
      sessionId: session.id,
      session,
      connectionKey: 'account-a',
      leaseId: 'lease-a'
    })).toBe(proposal)
    expect(() => store.get(proposal.proposalId, { sessionId: session.id }))
      .toThrow('no longer available')
  })

  it('replaces the previous proposal in one session', () => {
    const { store, session, file } = fixture()
    const first = create(store, session, file)
    const second = create(store, session, file)
    expect(store.size()).toBe(1)
    expect(() => store.get(first.proposalId, { sessionId: session.id }))
      .toThrow('replaced')
    expect(store.get(second.proposalId, { sessionId: session.id })).toBe(second)
  })

  it('expires proposals and rejects changed account, lease, or session identity', () => {
    const { store, session, file, advance } = fixture()
    const expired = create(store, session, file)
    advance(WORK_DELIVERABLE_PROPOSAL_TTL_MS + 1)
    expect(() => store.get(expired.proposalId, { sessionId: session.id }))
      .toThrow('expired')

    const accountProposal = create(store, session, file)
    expect(() => store.get(accountProposal.proposalId, {
      sessionId: session.id,
      connectionKey: 'account-b'
    })).toThrow('account changed')

    const leaseProposal = create(store, session, file)
    expect(() => store.get(leaseProposal.proposalId, {
      sessionId: session.id,
      connectionKey: 'account-a',
      leaseId: 'lease-b'
    })).toThrow('surface changed')

    const sessionProposal = create(store, session, file)
    expect(() => store.get(sessionProposal.proposalId, {
      sessionId: session.id,
      connectionKey: 'account-a',
      leaseId: 'lease-a',
      session: { ...session }
    })).toThrow('Work task changed')
  })

  it('detects file version and byte changes before upload', () => {
    const { file } = fixture()
    expect(() => assertWorkDeliverableFileUnchanged(file, { version: 'v1', bytes: 42 })).not.toThrow()
    expect(() => assertWorkDeliverableFileUnchanged(file, { version: 'v2', bytes: 42 }))
      .toThrow('changed')
    expect(() => assertWorkDeliverableFileUnchanged(file, { version: 'v1', bytes: 43 }))
      .toThrow('changed')
  })

  it('clears the session proposal when the task is disposed', () => {
    const { store, session, file } = fixture()
    const proposal = create(store, session, file)
    store.clearSession(session.id)
    expect(store.size()).toBe(0)
    expect(() => store.get(proposal.proposalId, { sessionId: session.id }))
      .toThrow('no longer available')
  })
})
