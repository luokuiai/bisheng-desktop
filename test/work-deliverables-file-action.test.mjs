import { readFile } from 'node:fs/promises'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadDesktopClient } from './work-deliverable-client-harness.mjs'

let plugin
let source

beforeAll(async () => {
  plugin = await loadDesktopClient()
  source = await readFile(
    new URL('../packages/dsh-desktop-client-ui/client.js', import.meta.url),
    'utf8'
  )
})

const t = key => key

describe('Work deliverable file action eligibility', () => {
  it('is only exposed on the native Work chat surface with one live main session', () => {
    const navigation = {
      connected: true, mode: 'work', workspacePath: '/chat', nativeWork: true, panelOpen: false
    }
    const list = { byId: { 'session-1': { id: 'session-1', retainedBy: { mainView: 1 } } } }
    expect(plugin.selectWorkDeliverableSurfaceSession({
      navigation, sessionList: list, liveFor: () => ({ id: 'session-1', header: { delegationDepth: 0 } })
    })).toBe('session-1')
    expect(plugin.selectWorkDeliverableSurfaceSession({
      navigation: { ...navigation, workspacePath: '/multi-agent-chat' },
      sessionList: list,
      liveFor: () => ({ id: 'session-1', header: { delegationDepth: 0 } })
    })).toBeUndefined()
  })

  it('only confirms after a proposal exists, a target is selected, and no save is running', () => {
    const proposal = { proposalId: 'proposal-1', files: [{ seq: 1, index: 0, name: 'a.txt', turn: 1 }] }
    expect(plugin.canConfirmWorkDeliverableSave({ proposal, spaceId: 7, saving: false, stale: false, stage: 'ready' })).toBe(true)
    expect(plugin.canConfirmWorkDeliverableSave({ proposal: null, spaceId: 7, saving: false, stale: false, stage: 'ready' })).toBe(false)
    expect(plugin.canConfirmWorkDeliverableSave({ proposal, spaceId: undefined, saving: false, stale: false, stage: 'ready' })).toBe(false)
    expect(plugin.canConfirmWorkDeliverableSave({ proposal, spaceId: 0, saving: false, stale: false, stage: 'ready' })).toBe(false)
    expect(plugin.canConfirmWorkDeliverableSave({ proposal, spaceId: 7, saving: true, stale: false, stage: 'ready' })).toBe(false)
    expect(plugin.canConfirmWorkDeliverableSave({ proposal, spaceId: 7, saving: false, stale: true, stage: 'ready' })).toBe(false)
    expect(plugin.canConfirmWorkDeliverableSave({ proposal, spaceId: 7, saving: false, stale: false, stage: 'preparing' })).toBe(false)
  })

  it('lists only uploadable spaces plus the prepared suggestion or current choice', () => {
    const spaces = [
      { id: 1, name: 'Team' },
      { id: 2, name: 'Archive' }
    ]
    const known = new Map([[3, { id: 3, name: 'Remembered' }]])
    expect(plugin.workDeliverableSpaceOptions(
      spaces,
      { id: 4, name: 'Suggested' },
      3,
      known
    ).map(space => space.id)).toEqual([1, 2, 4, 3])
    expect(plugin.workDeliverableSpaceOptions(
      spaces,
      undefined,
      9,
      known
    ).map(space => space.id)).toEqual([1, 2])
  })
})

describe('Work deliverable file action wiring', () => {
  it('passes the authenticated action URL to the shared confirmation panel', () => {
    expect(source).toContain("name: 'deliverables.file.actions'")
    expect(source).toContain("state.phase !== 'active' || state.sessionId !== sessionId")
    expect(source).toContain('source: { actionUrl }')
    expect(source).toContain("operation: 'availability'")
    expect(source).not.toMatch(/actionUrl[\s\S]{0,160}\.split\(['"]\//u)
    const panelStart = source.indexOf('function WorkDeliverableSavePanel')
    const panelEnd = source.indexOf('function WorkDeliverableToolView', panelStart)
    expect(panelStart).toBeGreaterThan(-1)
    expect(panelEnd).toBeGreaterThan(panelStart)
    expect(source.slice(panelStart, panelEnd)).not.toContain('absolutePath')
  })

  it('opens the same panel from the file action and the global confirm prompt', () => {
    const panelUses = source.match(/React\.createElement\(WorkDeliverableSavePanel/gu) ?? []
    expect(panelUses).toHaveLength(2)
    expect(source).toContain('function WorkDeliverableProposalModal')
    expect(source).toContain("name: 'shell.overlay', id: 'desktop-work-deliverable-confirm'")
    expect(source).not.toContain("variant: 'inline'")
    expect(source.match(/variant: 'modal'/gu) ?? []).toHaveLength(2)
  })
})
