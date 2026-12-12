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

describe('Work deliverable confirmation status copy', () => {
  it('keeps saved, pending approval, failed, cancelled, and parsing states distinct', () => {
    expect(plugin.workDeliverableFileLabel({ status: 'saved', parseStatus: 'pending' }, 'done', t)).toBe('saved · parsePending')
    expect(plugin.workDeliverableFileLabel({ status: 'saved', parseStatus: 'parsing' }, 'done', t)).toBe('saved · parsing')
    expect(plugin.workDeliverableFileLabel({ status: 'saved', parseStatus: 'parsed' }, 'done', t)).toBe('saved · parsed')
    expect(plugin.workDeliverableFileLabel({ status: 'saved', parseStatus: 'unknown' }, 'done', t)).toBe('saved · parseUnknown')
    expect(plugin.workDeliverableFileLabel({ status: 'pending_approval' }, 'done', t)).toBe('pendingApproval')
    expect(plugin.workDeliverableFileLabel({ status: 'failed', message: 'Rejected.' }, 'done', t)).toBe('failed')
    expect(plugin.workDeliverableFileLabel({ status: 'cancelled' }, 'done', t)).toBe('cancelled')
    expect(plugin.workDeliverableFileLabel(undefined, 'ready', t)).toBe('pending')
  })

  it('shows upload and registration phases before a result', () => {
    expect(plugin.workDeliverableFileLabel({ status: 'pending', phase: 'uploading' }, 'saving', t)).toBe('uploading')
    expect(plugin.workDeliverableFileLabel({ status: 'pending', phase: 'registering' }, 'saving', t)).toBe('registering')
  })

  it('never renders an unknown parse status as failed or pending approval', () => {
    const label = plugin.workDeliverableFileLabel({ status: 'saved', parseStatus: 'unknown' }, 'done', t)
    expect(label).not.toBe('failed')
    expect(label).not.toBe('pendingApproval')
  })
})

describe('Work deliverable confirmation gating', () => {
  const proposal = { proposalId: 'proposal-1', files: [{ seq: 1, index: 0, name: 'a.txt', turn: 1 }] }

  it('requires a target and blocks duplicate confirmation while saving or stale', () => {
    expect(plugin.canConfirmWorkDeliverableSave({ proposal, spaceId: 12, saving: false, stale: false, stage: 'ready' })).toBe(true)
    expect(plugin.canConfirmWorkDeliverableSave({ proposal, spaceId: undefined, saving: false, stale: false, stage: 'ready' })).toBe(false)
    expect(plugin.canConfirmWorkDeliverableSave({ proposal, spaceId: 12, saving: true, stale: false, stage: 'ready' })).toBe(false)
    expect(plugin.canConfirmWorkDeliverableSave({ proposal, spaceId: 12, saving: false, stale: true, stage: 'ready' })).toBe(false)
  })

  it('shows a replaced-proposal message instead of allowing the old card to confirm', () => {
    expect(plugin.workDeliverableErrorCopy('PROPOSAL_REPLACED', 'raw', t)).toBe('stale')
    expect(plugin.workDeliverableErrorCopy('PROPOSAL_NOT_FOUND', 'raw', t)).toBe('stale')
    expect(plugin.workDeliverableErrorCopy('PROPOSAL_EXPIRED', 'raw', t)).toBe('expired')
  })

  it('explains a duplicate that survives every rotation in the active locale', () => {
    expect(plugin.workDeliverableErrorCopy('DUPLICATE_NAME', 'raw', t)).toBe('duplicateName')
    expect(plugin.workDeliverableErrorCopy('CONTENT_EXISTS', 'raw', t)).toBe('contentExists')
    expect(source).toContain('同名文件过多，请重命名后再保存。')
    expect(source).toContain('该文件内容已存在于知识空间，无需重复上传。')
    expect(source).toContain('Too many files share this name. Rename the file and save again.')
  })
})

describe('Work deliverable confirmation wiring', () => {
  it('checks availability before creating a proposal and verifies present support', () => {
    const availability = source.indexOf("operation: 'availability'")
    const prepare = source.indexOf("operation: 'prepare'")
    expect(availability).toBeGreaterThan(-1)
    expect(prepare).toBeGreaterThan(availability)
    expect(source).toContain('if (!result.presentAvailable)')
    expect(source).toContain('if (!result.surfaceActive)')
  })

  it('loads targets only from the uploadable-space operation and keeps root saves', () => {
    expect(source).toContain("operation: 'spaces'")
    expect(source).toContain("keyword: query")
    expect(source).not.toContain("parent_id")
    expect(source).not.toContain("operation: 'tree'")
    expect(source).not.toContain("operation: 'browse'")
  })

  it('aborts in-flight work when the dialog closes and never starts a save from cancel', () => {
    const close = source.lastIndexOf('const close = () => {')
    const closeBody = source.slice(close, close + 220)
    expect(closeBody).toContain('saveAbort.current?.abort()')
    expect(closeBody).not.toContain('startSave')
  })

  it('ships Chinese and English copy with accessible status and file semantics', () => {
    expect(source).toContain('保存到知识空间')
    expect(source).toContain('Save to knowledge space')
    expect(source).toContain('当前 Work 会话没有提供交付物工具，无法保存文件。')
    expect(source).toContain('This Work task does not provide deliverable tools')
    expect(source).toContain("role: 'alert'")
    expect(source).toContain("'aria-live': 'polite'")
    expect(source).toContain("'aria-label': t('files')")
    expect(source).toContain('htmlFor')
    expect(source).toContain('dshWorkDeliverableSelect')
  })

  it('closes the modal after a fully saved result without writing to the conversation', () => {
    expect(source).toContain('onCloseRef.current?.()')
    expect(source).toContain("rows.every(row => row.status === 'saved')")
    expect(source).not.toContain('onSavedRef')
    const deliverableUi = source.slice(
      source.indexOf('function installWorkDeliverableUI'),
      source.indexOf('function installWorkCompletionNotifications')
    )
    expect(deliverableUi).not.toContain('conversation.chat.turnTail')
    expect(source).not.toContain('createWorkDeliverableNoticeStore')
    expect(source).not.toContain("input.for(scope).notify")
  })

  it('uses the in-body heading as the only modal title', () => {
    expect(source).toContain('variant !== \'modal\' && heading')
    expect(source).toContain("React.createElement('header', { className: 'dshWorkDeliverableDialogHeader' },")
    expect(source).not.toContain("React.createElement('span', null, t('title'))")
  })
})
