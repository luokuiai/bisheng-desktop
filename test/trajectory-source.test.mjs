import { expect, it } from 'vitest'
import { trajectoryFailureKey } from '../packages/dsh-client-ui-source/ui-trajectory/src/client/failure-key.ts'
import { zh, en } from '../packages/dsh-client-ui-source/ui-trajectory/src/client/locales.ts'
import { groupTrajectoryVirtualRows, trajectoryVirtualRecordKey } from '../packages/dsh-client-ui-source/ui-trajectory/src/client/trajectory-virtual-rows.ts'

it('keeps platform failures localized and leaves unknown provider diagnostics intact', () => {
  for (const code of ['upstream_error', 'monthly_token_limit_exceeded', 'seat_revoked', 'UNKNOWN_MODEL', 'STREAM_CLOSED']) {
    const key = trajectoryFailureKey('provider detail', code)
    expect(zh[key]).toBeTruthy()
    expect(en[key]).toBeTruthy()
  }
  expect(trajectoryFailureKey('Image attachment is unavailable.', 'UNSUPPORTED_CONTENT')).toBe('details.failure.unsupportedImageAttachment')
  expect(trajectoryFailureKey('new provider detail', 'UNSUPPORTED_CONTENT')).toBeUndefined()
  expect(trajectoryFailureKey('new provider detail', 'FUTURE_CODE')).toBeUndefined()
})

it('groups 10000 records into positive-height virtual rows while preserving logical positions', () => {
  const records = Array.from({ length: 10000 }, (_, index) => ({ cell: {
    index, kind: 'message', text: `Record ${index}`, recordId: `record-${index}`, requestOnly: index % 10 === 0,
  } }))
  records.push({ cell: { index: 10000, kind: 'context', text: '', recordId: 'last', requestOnly: true } })
  const rows = groupTrajectoryVirtualRows(records)
  expect(rows.every(row => row.height > 0)).toBe(true)
  expect(rows.flatMap(row => row.entries).map(entry => entry.logicalIndex)).toEqual(records.map((_, index) => index))
  expect(rows[0].entries).toHaveLength(2)
  expect(rows.at(-1).height).toBe(9)
  expect(new Set(rows.map(row => row.key)).size).toBe(rows.length)
  const folded = { ...records[1], collapsedSummaryKind: 'turn' }
  expect(groupTrajectoryVirtualRows([folded])[0].height).toBe(20)
  expect(trajectoryVirtualRecordKey(folded)).not.toBe(trajectoryVirtualRecordKey(records[1]))
})
