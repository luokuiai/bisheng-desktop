import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  downstreamPatchProvenance,
  validatePatchProvenance
} from '../scripts/downstream-patch-provenance.mjs'

const root = path.resolve(import.meta.dirname, '..')

function cloneContract() {
  return {
    baselineRef: downstreamPatchProvenance.baselineRef,
    entries: { ...downstreamPatchProvenance.entries },
    dttEntries: { ...downstreamPatchProvenance.dttEntries }
  }
}

describe('downstream patch provenance', () => {
  it('validates both patches/ baseline and patches-dtt/ overlay contracts', () => {
    const result = validatePatchProvenance({ root })
    expect(result.baselineRef).toBe('upstream/V0.14.1')
    expect(result.current).toHaveLength(47)
    expect(result.dttCurrent).toHaveLength(14)
  })

  it('rejects an unregistered patch in patches/ or patches-dtt/', () => {
    const baselineContract = cloneContract()
    baselineContract.entries['unregistered.patch'] = { source: 'baseline' }
    expect(() => validatePatchProvenance({ root, contract: baselineContract })).toThrow(/contract mismatch/)

    const dttContract = cloneContract()
    dttContract.dttEntries['unregistered.patch'] = { source: 'dtt', sha256: '0'.repeat(64) }
    expect(() => validatePatchProvenance({ root, contract: dttContract })).toThrow(/DTT patch provenance contract mismatch/)
  })

  it('rejects a DTT provenance hash drift', () => {
    const contract = cloneContract()
    const name = Object.keys(contract.dttEntries)[0]
    contract.dttEntries[name] = { source: 'dtt', sha256: '0'.repeat(64) }
    expect(() => validatePatchProvenance({ root, contract })).toThrow(/drifted from its DTT provenance hash/)
  })

  it('rejects a patch assigned to a missing official baseline', () => {
    const contract = cloneContract()
    contract.baselineRef = 'upstream/missing-reviewed-baseline'
    expect(() => validatePatchProvenance({ root, contract })).toThrow(/missing-reviewed-baseline/)
  })
})
