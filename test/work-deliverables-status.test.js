import { describe, expect, it } from 'vitest'
import {
  classifyWorkDeliverableRegistration,
  parseWorkDeliverableRegistrationRecords,
  parseWorkDeliverableUploadResult
} from '../packages/dsh-desktop-enterprise/work-deliverables.js'

function classify(record, expectedName = 'report.pdf') {
  return classifyWorkDeliverableRegistration(
    parseWorkDeliverableRegistrationRecords(record),
    expectedName
  )
}

describe('Work deliverable Broker response compatibility', () => {
  it('accepts normalized Broker envelopes and snake-case platform records', () => {
    expect(parseWorkDeliverableRegistrationRecords({
      records: [{
        id: 12,
        fileName: 'report.pdf',
        status: 2,
        isPendingApproval: false
      }]
    })).toEqual([{
      id: 12,
      fileName: 'report.pdf',
      status: 2,
      isPendingApproval: false
    }])
    expect(parseWorkDeliverableRegistrationRecords([{
      id: 13,
      file_name: 'sheet.xlsx',
      status: 1,
      approval_status: 'pending_review',
      approval_request_id: 8,
      is_pending_approval: true
    }])).toEqual([{
      id: 13,
      fileName: 'sheet.xlsx',
      status: 1,
      approvalStatus: 'pending_review',
      approvalRequestId: 8,
      isPendingApproval: true
    }])
  })

  it('accepts normalized and raw upload results while keeping repeat authoritative', () => {
    expect(parseWorkDeliverableUploadResult({
      upload: { filePath: '/tmp/report.pdf', fileName: 'report.pdf', repeat: true }
    })).toEqual({ filePath: '/tmp/report.pdf', fileName: 'report.pdf', repeat: true })
    expect(parseWorkDeliverableUploadResult({
      file_path: '/tmp/report.pdf',
      file_name: 'report.pdf',
      repeat: false
    })).toEqual({ filePath: '/tmp/report.pdf', fileName: 'report.pdf', repeat: false })
    expect(() => parseWorkDeliverableUploadResult({
      upload: { filePath: '/tmp/a', fileName: '../a', repeat: false }
    })).toThrow('safely')
  })
})

describe('Work deliverable registration status mapping', () => {
  it('uses only pending approval fields to report pending approval', () => {
    expect(classify([{ id: 1, file_name: 'report.pdf', status: 1, is_pending_approval: true }]))
      .toEqual({ status: 'pending_approval' })
    expect(classify([{
      id: 1,
      file_name: 'report.pdf',
      status: 4,
      approval_status: ' PENDING_REVIEW '
    }])).toEqual({ status: 'pending_approval' })
    expect(classify([{ id: 1, file_name: 'report.pdf', status: 1, is_pending_approval: false }]))
      .toEqual({ status: 'saved', parseStatus: 'parsing' })
  })

  it('maps parsed, parsing, failed, and unknown statuses without inventing approval', () => {
    expect(classify([{ id: 1, file_name: 'report.pdf', status: 2 }]))
      .toEqual({ status: 'saved', parseStatus: 'parsed' })
    expect(classify([{ id: 1, file_name: 'report.pdf', status: ' 2 ' }]))
      .toEqual({ status: 'saved', parseStatus: 'parsed' })
    for (const status of [1, 4, 5]) {
      expect(classify([{ id: 1, file_name: 'report.pdf', status }]))
        .toEqual({ status: 'saved', parseStatus: 'parsing' })
    }
    for (const status of [3, 6, 7]) {
      expect(classify([{ id: 1, file_name: 'report.pdf', status }])).toMatchObject({
        status: 'failed',
        errorCode: 'REGISTRATION_FAILED'
      })
    }
    expect(classify([{ id: 1, file_name: 'report.pdf', status: 'vendor-new-status' }]))
      .toEqual({ status: 'saved', parseStatus: 'unknown' })
    expect(classify([{ id: 1, file_name: 'report.pdf', status: 2 }]).status).toBe('saved')
    expect(classify([{ id: 1, file_name: 'report.pdf', status: 2 }])).not.toHaveProperty('pendingApproval')
  })

  it('fails closed for missing, duplicate, mismatched, and malformed records', () => {
    expect(classify({ records: [] })).toMatchObject({
      status: 'failed',
      errorCode: 'INVALID_RESPONSE'
    })
    expect(classify({
      records: [
        { id: 1, fileName: 'report.pdf', status: 2 },
        { id: 2, fileName: 'other.pdf', status: 2 }
      ]
    })).toMatchObject({ status: 'failed', errorCode: 'INVALID_RESPONSE' })
    expect(classify([{ id: 1, file_name: 'other.pdf', status: 2 }])).toMatchObject({
      status: 'failed',
      errorCode: 'INVALID_RESPONSE'
    })
    expect(() => parseWorkDeliverableRegistrationRecords({
      records: [
        { id: 1, fileName: 'a.pdf', status: 2 },
        { id: 1, fileName: 'b.pdf', status: 2 }
      ]
    })).toThrow('repeats')
    expect(() => parseWorkDeliverableRegistrationRecords({
      records: [{ id: 1, fileName: 'a.pdf', status: { unexpected: true } }]
    })).toThrow('invalid')
    expect(() => parseWorkDeliverableRegistrationRecords({
      records: [{ id: 0, fileName: 'a.pdf', status: 2 }]
    })).toThrow('invalid')
  })

  it('reports a sanitized registration failure reason without inferring success', () => {
    expect(classify([{
      id: 1,
      file_name: 'report.pdf',
      status: 3,
      approval_reason: 'Duplicate file'
    }])).toEqual({
      status: 'failed',
      errorCode: 'REGISTRATION_FAILED',
      message: 'Duplicate file'
    })
  })
})
