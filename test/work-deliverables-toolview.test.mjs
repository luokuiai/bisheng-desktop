import { readFile } from 'node:fs/promises'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { loadDesktopClient } from './work-deliverable-client-harness.mjs'

let plugin

beforeAll(async () => {
  plugin = await loadDesktopClient()
})

const t = key => key

function meta(files = [{ seq: 12, index: 0, name: 'report.pdf', turn: 2 }], patch = {}) {
  return { kind: 'work-deliverable-save', files, count: files.length, turn: 2, ...patch }
}

describe('Work deliverable tool view metadata', () => {
  it('accepts the tool presentation metadata without any local path', () => {
    const value = plugin.readWorkDeliverableToolMeta(meta())
    expect(value.files).toEqual([{ seq: 12, index: 0, name: 'report.pdf', turn: 2 }])
    expect(JSON.stringify(value)).not.toContain('/')
  })

  it('rejects a foreign presentation kind, empty lists, and more than eight files', () => {
    expect(plugin.readWorkDeliverableToolMeta({ ...meta(), kind: 'search' })).toBeUndefined()
    expect(plugin.readWorkDeliverableToolMeta(meta([]))).toBeUndefined()
    expect(plugin.readWorkDeliverableToolMeta(meta(
      Array.from({ length: 9 }, (_, index) => ({ seq: 12, index, name: `file-${index}.txt`, turn: 2 }))
    ))).toBeUndefined()
  })

  it('rejects malformed coordinates, control characters, and path-like names', () => {
    expect(plugin.readWorkDeliverableToolMeta(meta([{ seq: -1, index: 0, name: 'a.txt', turn: 2 }]))).toBeUndefined()
    expect(plugin.readWorkDeliverableToolMeta(meta([{ seq: 12, index: 0, name: 'bad\u0000.txt', turn: 2 }]))).toBeUndefined()
    expect(plugin.readWorkDeliverableToolMeta(meta([{ seq: 12, index: 0, name: '../a.txt', turn: 2 }]))).toBeUndefined()
    expect(plugin.readWorkDeliverableToolMeta(meta([{ seq: 12, index: 0, name: 'a.txt', turn: -2 }]))).toBeUndefined()
  })
})

describe('Work deliverable tool view error mapping', () => {
  it('maps stable failures to localized confirmation copy', () => {
    expect(plugin.workDeliverableErrorCopy('PRESENT_UNAVAILABLE', 'raw', t)).toBe('presentUnavailable')
    expect(plugin.workDeliverableErrorCopy('SURFACE_REQUIRED', 'raw', t)).toBe('surfaceUnavailable')
    expect(plugin.workDeliverableErrorCopy('SURFACE_EXPIRED', 'raw', t)).toBe('surfaceUnavailable')
    expect(plugin.workDeliverableErrorCopy('ACCOUNT_CHANGED', 'raw', t)).toBe('accountUnavailable')
    expect(plugin.workDeliverableErrorCopy('PROPOSAL_REPLACED', 'raw', t)).toBe('stale')
    expect(plugin.workDeliverableErrorCopy('PROPOSAL_NOT_FOUND', 'raw', t)).toBe('stale')
    expect(plugin.workDeliverableErrorCopy('PROPOSAL_EXPIRED', 'raw', t)).toBe('expired')
    expect(plugin.workDeliverableErrorCopy('FILE_CHANGED', 'raw', t)).toBe('changed')
    expect(plugin.workDeliverableErrorCopy('SPACE_NOT_WRITABLE', 'raw', t)).toBe('spaceUnavailable')
    expect(plugin.workDeliverableErrorCopy('UNKNOWN', 'raw', t)).toBe('raw')
  })
})

describe('Work deliverable save event reduction', () => {
  it('keeps completed results when later files fail', () => {
    const first = plugin.reduceWorkDeliverableSaveEvent(
      { 0: { name: 'a.txt', status: 'pending' }, 1: { name: 'b.txt', status: 'pending' } },
      { type: 'file-result', index: 0, name: 'a.txt', status: 'saved', parseStatus: 'parsed' },
      2
    )
    const second = plugin.reduceWorkDeliverableSaveEvent(
      first,
      { type: 'file-result', index: 1, name: 'b.txt', status: 'failed', message: 'Rejected.', errorCode: 'REGISTRATION_FAILED' },
      2
    )
    expect(second[0]).toMatchObject({ status: 'saved', parseStatus: 'parsed' })
    expect(second[1]).toMatchObject({ status: 'failed', message: 'Rejected.', errorCode: 'REGISTRATION_FAILED' })
  })

  it('keeps the registered name when the space rotated a duplicate', () => {
    const value = plugin.reduceWorkDeliverableSaveEvent(
      { 0: { name: 'a.txt', status: 'pending' } },
      { type: 'file-result', index: 0, name: 'a.txt', fileName: 'a(1).txt', status: 'saved', parseStatus: 'parsing' },
      1
    )
    expect(value[0]).toMatchObject({ name: 'a.txt', savedName: 'a(1).txt', status: 'saved' })
  })

  it('clears a rotated name when a retry restarts the same file', () => {
    const value = plugin.reduceWorkDeliverableSaveEvent(
      { 0: { name: 'a.txt', savedName: 'a(1).txt', status: 'saved' } },
      { type: 'file-start', index: 0, name: 'a.txt' },
      1
    )
    expect(value[0].savedName).toBeUndefined()
  })

  it('treats an unrecognized result status as failed, never saved', () => {
    const value = plugin.reduceWorkDeliverableSaveEvent(
      { 0: { name: 'a.txt', status: 'pending' } },
      { type: 'file-result', index: 0, name: 'a.txt', status: 'approved_maybe' },
      1
    )
    expect(value[0].status).toBe('failed')
  })

  it('ignores out-of-range and unknown events instead of inventing a result', () => {
    const initial = { 0: { name: 'a.txt', status: 'pending' } }
    expect(plugin.reduceWorkDeliverableSaveEvent(initial, { type: 'file-result', index: 9, name: 'x', status: 'saved' }, 1)).toBe(initial)
    expect(plugin.reduceWorkDeliverableSaveEvent(initial, { type: 'done' }, 1)).toBe(initial)
    expect(plugin.reduceWorkDeliverableSaveEvent(initial, { type: 'unknown' }, 1)).toBe(initial)
  })

  it('renders unknown parse status as saved with an unknown parse state', () => {
    const label = plugin.workDeliverableFileLabel(
      { status: 'saved', parseStatus: 'unknown' },
      'done',
      t
    )
    expect(label).toBe('saved · parseUnknown')
    expect(label).not.toContain('failed')
    expect(label).not.toContain('pendingApproval')
  })
})

describe('Work deliverable proposal replacement', () => {
  it('keeps one current proposal per session and lets a new proposal replace it', () => {
    const registry = plugin.createWorkDeliverableProposalRegistry()
    const listener = vi.fn()
    registry.subscribe(listener)
    registry.claim('session-1', 'proposal-1')
    expect(registry.current('session-1')).toBe('proposal-1')
    registry.claim('session-1', 'proposal-2')
    expect(registry.current('session-1')).toBe('proposal-2')
    expect(listener).toHaveBeenCalledTimes(2)
    registry.clear('session-1', 'proposal-1')
    expect(registry.current('session-1')).toBe('proposal-2')
    registry.clear('session-1', 'proposal-2')
    expect(registry.current('session-1')).toBeUndefined()
  })
})

describe('Work deliverable tool view registration', () => {
  it('owns the bisheng_knowledge_save keyed tool view', async () => {
    const source = await readFile(
      new URL('../packages/dsh-desktop-client-ui/client.js', import.meta.url),
      'utf8'
    )
    expect(source).toContain("name: 'tool.call.toolview'")
    expect(source).toContain("key: 'bisheng_knowledge_save'")
    expect(source).toContain("block?.isError")
    expect(source).toContain('readWorkDeliverableToolMeta(block?.meta)')
  })
})
