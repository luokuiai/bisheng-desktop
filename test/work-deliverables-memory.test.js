import { describe, expect, it } from 'vitest'
import { createWorkDeliverableSpaceMemory } from '../packages/dsh-desktop-enterprise/work-deliverables.js'

describe('Work deliverable target memory', () => {
  it('keeps a confirmed space for the same session object and account only', () => {
    const memory = createWorkDeliverableSpaceMemory()
    const session = { id: 'session-1' }
    const otherSession = { id: 'session-2' }
    const space = { id: 7, name: 'Policies' }

    memory.set(session.id, session, 'account-a', space)

    expect(memory.get(session.id, session, 'account-a')).toEqual(space)
    expect(memory.get(otherSession.id, otherSession, 'account-a')).toBeUndefined()
    expect(memory.get(session.id, session, 'account-b')).toBeUndefined()
    expect(memory.size()).toBe(0)

    memory.set(session.id, session, 'account-a', space)
    expect(memory.get(session.id, { id: 'session-1' }, 'account-a')).toBeUndefined()
    expect(memory.size()).toBe(0)
  })

  it('clears one session or all sessions without affecting other entries', () => {
    const memory = createWorkDeliverableSpaceMemory()
    const first = { id: 'session-1' }
    const second = { id: 'session-2' }

    memory.set(first.id, first, 'account-a', { id: 1, name: 'One' })
    memory.set(second.id, second, 'account-a', { id: 2, name: 'Two' })
    expect(memory.size()).toBe(2)

    memory.clearSession(first.id)
    expect(memory.get(first.id, first, 'account-a')).toBeUndefined()
    expect(memory.get(second.id, second, 'account-a')).toEqual({ id: 2, name: 'Two' })

    memory.clear()
    expect(memory.size()).toBe(0)
  })
})
