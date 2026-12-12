import { describe, expect, it } from 'vitest'
import {
  classifyWorkDeliverableRegistration,
  parseListWorkDeliverableSpacesRequest,
  parsePrepareWorkDeliverableRequest,
  parseSafeWorkDeliverableFileName,
  parseSaveWorkDeliverableRequest,
  parseSurfaceAttachRequest,
  parseWorkDeliverableActionUrl,
  parseWorkDeliverableRegistrationRecords,
  parseWorkDeliverableSpaces,
  parseWorkDeliverableUploadResult,
  rotateWorkDeliverableFileName
} from '../packages/dsh-desktop-enterprise/desktop/shared/work-deliverables'

const token = 'a'.repeat(43)
const sessionId = 'session-1'
const proposalId = '0f9f7f9a-7c4d-4a8e-8a9d-8a7d6f5e4c3b'

describe('Work deliverable request contracts', () => {
  it('rejects malformed prepare, spaces, save, and surface requests', () => {
    expect(() => parseSurfaceAttachRequest({ sessionId: '../secret' })).toThrow('session')
    expect(() => parsePrepareWorkDeliverableRequest({
      token,
      sessionId,
      actionUrl: '/api/present.open?sessionId=session-1&seq=1&index=0',
      files: [{ seq: 1, index: 0 }]
    })).toThrow('one deliverable source')
    expect(() => parsePrepareWorkDeliverableRequest({
      token,
      sessionId,
      files: [{ seq: 1, index: 0, path: '/tmp/secret' }]
    })).toThrow('request body')
    expect(() => parseListWorkDeliverableSpacesRequest({
      token,
      sessionId,
      keyword: 'report',
      destination: 'https://other.test'
    })).toThrow('request body')
    expect(() => parseSaveWorkDeliverableRequest({
      token,
      sessionId,
      proposalId: 'not-a-proposal',
      spaceId: 1
    })).toThrow('proposal')
    expect(() => parseSaveWorkDeliverableRequest({
      token: 'short',
      sessionId,
      proposalId,
      spaceId: 1
    })).toThrow('Reopen')
  })

  it('accepts only authenticated present action URLs and unique coordinates', () => {
    expect(parseWorkDeliverableActionUrl(
      '/api/present.open?sessionId=session-1&seq=12&index=0'
    )).toBe('/api/present.open?sessionId=session-1&seq=12&index=0')
    expect(() => parseWorkDeliverableActionUrl(
      'https://other.test/api/present.open?sessionId=session-1&seq=12&index=0'
    )).toThrow('action')
    expect(() => parseWorkDeliverableActionUrl(
      '/api/present.open?sessionId=session-1&seq=12'
    )).toThrow('action')
    expect(() => parsePrepareWorkDeliverableRequest({
      token,
      sessionId,
      files: [{ seq: 1, index: 0 }, { seq: 1, index: 0 }]
    })).toThrow('repeated')
    expect(() => parsePrepareWorkDeliverableRequest({
      token,
      sessionId,
      files: [{ seq: -1, index: 0 }]
    })).toThrow('coordinate')
  })
})

describe('Work deliverable file safety', () => {
  it.each([
    '..',
    '.',
    '../secret.txt',
    'folder\\secret.txt',
    'bad\u0000name.txt',
    'bad\nname.txt',
    'CON',
    'LPT1.txt',
    'trailing.',
    'trailing '
  ])('rejects unsafe file name %j', (name) => {
    expect(() => parseSafeWorkDeliverableFileName(name)).toThrow()
  })

  it('keeps unicode and multi-dot names while rotating duplicates', () => {
    expect(parseSafeWorkDeliverableFileName('季度报告.final.v2.pdf')).toBe('季度报告.final.v2.pdf')
    expect(rotateWorkDeliverableFileName('季度报告.final.v2.pdf', 0)).toBe('季度报告.final.v2.pdf')
    expect(rotateWorkDeliverableFileName('季度报告.final.v2.pdf', 2)).toBe('季度报告.final.v2(2).pdf')
    expect(rotateWorkDeliverableFileName('README', 1)).toBe('README(1)')
  })
})

describe('Work deliverable response contracts', () => {
  it('accepts the nested uploadable envelope without inventing fields', () => {
    expect(parseWorkDeliverableSpaces({
      data: [
        { id: 7, name: ' Policies ', description: 'Team policies', icon: null, extra: true },
        { id: 9, name: 'Reports' }
      ]
    })).toEqual([
      { id: 7, name: 'Policies', description: 'Team policies' },
      { id: 9, name: 'Reports' }
    ])
    expect(() => parseWorkDeliverableSpaces({ data: [{ id: 7, name: 'A' }, { id: 7, name: 'B' }] }))
      .toThrow('repeats')
  })

  it('requires a safe uploaded path and keeps repeat as the authority', () => {
    expect(parseWorkDeliverableUploadResult({
      file_path: '/tmp/上传 文件.pdf',
      file_name: '上传 文件.pdf',
      repeat: true,
      flowId: null
    })).toEqual({ filePath: '/tmp/上传 文件.pdf', fileName: '上传 文件.pdf', repeat: true })
    expect(parseWorkDeliverableUploadResult({
      file_path: '/tmp/report(1).pdf',
      file_name: 'report(1).pdf',
      repeat: true,
      repeat_file_name: 'report.pdf'
    })).toEqual({
      filePath: '/tmp/report(1).pdf',
      fileName: 'report(1).pdf',
      repeat: true,
      repeatFileName: 'report.pdf'
    })
    expect(parseWorkDeliverableUploadResult({
      file_path: '/tmp/report.pdf',
      file_name: 'report.pdf',
      repeat: true,
      repeat_file_name: '../escape.pdf'
    })).toEqual({ filePath: '/tmp/report.pdf', fileName: 'report.pdf', repeat: true })
    expect(() => parseWorkDeliverableUploadResult({ file_path: '', file_name: 'x', repeat: false }))
      .toThrow('invalid')
    expect(() => parseWorkDeliverableUploadResult({ file_path: '/tmp/x', file_name: '../x', repeat: false }))
      .toThrow('safely')
  })

  it('maps pending approval, parse state, duplicate records, and unknown statuses', () => {
    const records = parseWorkDeliverableRegistrationRecords([{
      id: 12,
      file_name: 'report.pdf',
      status: 1,
      approval_status: 'pending_review',
      approval_request_id: 9,
      is_pending_approval: true,
      extra: true
    }])
    expect(classifyWorkDeliverableRegistration(records, 'report.pdf')).toEqual({
      status: 'pending_approval'
    })
    expect(classifyWorkDeliverableRegistration(parseWorkDeliverableRegistrationRecords([{
      id: 12,
      file_name: 'report.pdf',
      status: 2
    }]), 'report.pdf')).toEqual({ status: 'saved', parseStatus: 'parsed' })
    expect(classifyWorkDeliverableRegistration(parseWorkDeliverableRegistrationRecords([{
      id: 12,
      file_name: 'report.pdf',
      status: 5
    }]), 'report.pdf')).toEqual({ status: 'saved', parseStatus: 'parsing' })
    expect(classifyWorkDeliverableRegistration(parseWorkDeliverableRegistrationRecords([{
      id: 12,
      file_name: 'report.pdf',
      status: 'vendor-new-status'
    }]), 'report.pdf')).toEqual({ status: 'saved', parseStatus: 'unknown' })
    expect(classifyWorkDeliverableRegistration([], 'report.pdf')).toMatchObject({
      status: 'failed',
      errorCode: 'INVALID_RESPONSE'
    })
    expect(classifyWorkDeliverableRegistration(parseWorkDeliverableRegistrationRecords([{
      id: 12,
      file_name: 'report.pdf',
      status: 3,
      approval_reason: 'Duplicate file'
    }]), 'report.pdf')).toMatchObject({
      status: 'failed',
      errorCode: 'REGISTRATION_FAILED',
      message: 'Duplicate file'
    })
  })
})
