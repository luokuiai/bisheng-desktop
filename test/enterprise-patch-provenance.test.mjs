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
    entries: { ...downstreamPatchProvenance.entries }
  }
}

describe('downstream patch provenance', () => {
  it('validates the current patch set against its explicit source contract', () => {
    expect(validatePatchProvenance({ root })).toMatchObject({
      baselineRef: 'upstream/V0.14.1'
    })
  })

  it('rejects an unregistered patch', () => {
    const contract = cloneContract()
    contract.entries['unregistered.patch'] = { source: 'integration', sha256: '0'.repeat(64) }
    expect(() => validatePatchProvenance({ root, contract })).toThrow(/contract mismatch/)
  })

  it('rejects a provenance hash drift', () => {
    const contract = cloneContract()
    const name = Object.keys(contract.entries).find(key => contract.entries[key].source === 'integration')
    contract.entries[name] = { source: 'integration', sha256: '0'.repeat(64) }
    expect(() => validatePatchProvenance({ root, contract })).toThrow(/drifted from its integration provenance hash/)
  })

  it('rejects a patch assigned to a missing official baseline', () => {
    const contract = cloneContract()
    contract.baselineRef = 'upstream/missing-reviewed-baseline'
    expect(() => validatePatchProvenance({ root, contract })).toThrow(/missing-reviewed-baseline/)
  })
})
