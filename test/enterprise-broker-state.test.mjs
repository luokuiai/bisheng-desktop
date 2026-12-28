import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { expect, it, vi } from 'vitest'

const source = readFileSync(new URL('../packages/dsh-desktop-enterprise/index.js', import.meta.url), 'utf8')
const start = source.indexOf('  let accountUpdate = ')
const block = source.slice(start, source.indexOf('  const marketRequest =', start))

it('does not clear work resources repeatedly while disconnected', async () => {
  const clear = vi.fn()
  const clearDeliverables = vi.fn()
  const restore = vi.fn()
  const reset = vi.fn()
  const invalidate = vi.fn()
  let state = { connected: false, revision: 0 }
  const create = vm.runInNewContext('(function(deps) { let account = { connected: false }, fallbackPolicy, disposed = false; const { broker, brokerState, market, workbenches, capabilityPolicy, workResources, workSkills, workCapabilities, workDeliverables, ingestEnterpriseState, thirdPartyFlags, disabledState, webAuth } = deps; ' + block + '; return readBrokerState })')
  const read = create({
    broker: {}, brokerState: async () => state, webAuth: { invalidate },
    market: { stop: vi.fn(), restore }, workbenches: { stop: vi.fn() },
    capabilityPolicy: { reset, refresh: async () => {} },
    workResources: { clear }, workSkills: { clear }, workCapabilities: { clear },
    workDeliverables: { clear: clearDeliverables },
    ingestEnterpriseState: () => {}, thirdPartyFlags: () => ({}), disabledState: () => ({ connected: false })
  })
  await read()
  await read()
  expect(clear).not.toHaveBeenCalled()
  state = { connected: true, connectionKey: 'a', revision: 1 }
  await read()
  expect(clear).toHaveBeenCalledTimes(3)
  expect(clearDeliverables).toHaveBeenCalledTimes(1)
  expect(restore).toHaveBeenCalledOnce()
  state = { connected: false, revision: 2 }
  await read()
  expect(clear).toHaveBeenCalledTimes(6)
  expect(clearDeliverables).toHaveBeenCalledTimes(2)
  await read()
  expect(clear).toHaveBeenCalledTimes(6)
  expect(invalidate).toHaveBeenCalledTimes(2)
})
