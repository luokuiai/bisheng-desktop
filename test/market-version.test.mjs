import { describe, expect, it } from 'vitest'
import { compareMarketVersions, marketUpdateAvailable } from '../packages/dsh-client-ui-source/ui-plugin-manager/src/client/market-version.ts'

describe('enterprise plugin market version comparison', () => {
  it('orders numeric cores and prereleases like semver', () => {
    expect(compareMarketVersions('1.0.27', '1.0.26')).toBeGreaterThan(0)
    expect(compareMarketVersions('1.0.26', '1.0.27')).toBeLessThan(0)
    expect(compareMarketVersions('1.0.27', '1.0.27')).toBe(0)
    expect(compareMarketVersions('1.0.10', '1.0.9')).toBeGreaterThan(0)
    expect(compareMarketVersions('2.0.0', '1.99.99')).toBeGreaterThan(0)
    expect(compareMarketVersions('1.0.27', '1.0.27-rc.1')).toBeGreaterThan(0)
    expect(compareMarketVersions('1.0.27-rc.10', '1.0.27-rc.9')).toBeGreaterThan(0)
    expect(compareMarketVersions('v1.0.27', '1.0.27')).toBe(0)
  })

  it('only offers an update when the remote version is newer than the local version', () => {
    expect(marketUpdateAvailable({ version: '1.0.26' }, { version: '1.0.27' })).toBe(true)
    expect(marketUpdateAvailable({ version: '1.0.27' }, { version: '1.0.27' })).toBe(false)
    expect(marketUpdateAvailable({ version: '1.0.28' }, { version: '1.0.27' })).toBe(false)
    expect(marketUpdateAvailable(undefined, { version: '1.0.27' })).toBe(false)
    expect(marketUpdateAvailable({ version: '1.0.26' }, undefined)).toBe(false)
    expect(marketUpdateAvailable({ version_id: 'old' }, { id: 'new' })).toBe(true)
    expect(marketUpdateAvailable({ version_id: 'same' }, { id: 'same' })).toBe(false)
  })
})
