import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { applyWorkDeliverables } from '../packages/dtt-desktop-enterprise/work-deliverables.js'

function fixture() {
  const workspaceRoot = resolve(process.cwd(), 'workspace')
  const session = {
    id: 'session-1',
    header: { cwd: workspaceRoot, delegationDepth: 0 }
  }
  const delegated = {
    id: 'child',
    header: { cwd: workspaceRoot, delegationDepth: 1 }
  }
  let account = { connected: true, connectionKey: 'account-a' }
  const contexts = []
  const ctx = {
    sessions: { get: (id) => id === session.id ? session : id === delegated.id ? delegated : undefined },
    agents: { get: () => undefined },
    tools: {
      get: () => undefined,
      register: () => () => undefined
    },
    sessionQuery: {},
    sessionProjections: {},
    workspaceFiles: {},
    systemPrompt: {
      context: vi.fn((definition) => {
        contexts.push(definition)
        return () => undefined
      })
    },
    on: vi.fn(() => () => undefined),
    effect: (callback) => {
      callback()
      return () => undefined
    }
  }
  applyWorkDeliverables(ctx, {
    state: () => account,
    refreshState: async () => undefined
  })
  return {
    definition: contexts[0],
    contexts,
    session,
    delegated,
    setAccount(value) { account = value }
  }
}

describe('Work deliverable system prompt', () => {
  it('is registered once for main Work sessions with explicit save-intent and confirmation rules', () => {
    const value = fixture()
    expect(value.contexts).toHaveLength(1)
    expect(value.definition).toMatchObject({
      name: 'desktop:work-deliverable-save',
      order: 116
    })
    const text = value.definition.text({ scope: { session: value.session } })
    expect(text).toContain('explicitly asks to save')
    expect(text).toContain('Merely generating or editing files is not save intent')
    expect(text).toContain('call present first')
    expect(text).toContain('omit paths')
    expect(text).toContain('earlier deliverable')
    expect(text).toContain('If the present tool is unavailable')
    expect(text).toContain('never claim a file was saved')
    expect(text).toContain('file-card save action')
    expect(text).toContain('knowledge_save')
    expect(text).not.toContain('bisheng_knowledge_save')
  })

  it('is omitted for delegated sessions, stale sessions, and disconnected accounts', () => {
    const value = fixture()
    expect(value.definition.text({ scope: { session: value.delegated } })).toBe('')
    expect(value.definition.text({ scope: { session: { ...value.session } } })).toBe('')
    expect(value.definition.text({ scope: undefined })).toBe('')
    value.setAccount({ connected: false })
    expect(value.definition.text({ scope: { session: value.session } })).toBe('')
  })
})
