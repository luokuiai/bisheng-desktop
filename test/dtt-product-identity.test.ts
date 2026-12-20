import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  resolveDesktopIdentity,
  resolveDesktopProtocolScheme,
  resolveDesktopStartupName
} from '../packages/dtt-desktop-enterprise/desktop/product-identity'

const appData = join('/temporary', 'app-data')
const identity = {
  dshDesktopIdentity: {
    productName: 'TanTan-AI',
    userDataDirectory: 'tantanai',
    developmentUserDataDirectory: 'tantanai-dev',
    protocolScheme: 'tantanai'
  }
}

describe('DTT desktop product identity', () => {
  it('uses the configured product name in release and development builds', () => {
    expect(resolveDesktopIdentity(identity, true, appData, {})).toEqual({
      name: 'TanTan-AI',
      userData: join(appData, 'tantanai')
    })
    expect(resolveDesktopIdentity(identity, false, appData, {})).toEqual({
      name: 'TanTan-AI',
      userData: join(appData, 'tantanai-dev')
    })
    expect(resolveDesktopIdentity({ ...identity, dshDesktopChannel: 'development' }, true, appData, {})).toEqual({
      name: 'TanTan-AI',
      userData: join(appData, 'tantanai-dev')
    })
  })

  it('uses the legacy development Keychain startup name without changing the display name', () => {
    expect(resolveDesktopStartupName(identity, true, 'TanTan-AI')).toBe('TanTan-AI')
    expect(resolveDesktopStartupName(identity, false, 'TanTan-AI')).toBe('TanTan-AI Dev')
    expect(resolveDesktopStartupName({ ...identity, dshDesktopChannel: 'development' }, true, 'TanTan-AI')).toBe('TanTan-AI Dev')
  })

  it('keeps development profile isolation and protocol behavior', () => {
    expect(resolveDesktopIdentity(identity, false, appData, { DSH_DEV_PROFILE: 'tantanai-dev-agent' }).userData)
      .toBe(join(appData, 'tantanai-dev-agent'))
    expect(resolveDesktopProtocolScheme(identity, false)).toBe('tantanai-dev')
    expect(resolveDesktopProtocolScheme(identity, true)).toBe('tantanai')
  })

  it('preserves upstream metadata validation', () => {
    expect(() => resolveDesktopIdentity({
      dshDesktopIdentity: { ...identity.dshDesktopIdentity, developmentUserDataDirectory: 'tantanai' }
    }, true, appData, {})).toThrow('separate')
    expect(() => resolveDesktopIdentity({ dshDesktopIdentity: null }, true, appData, {})).toThrow('dshDesktopIdentity')
  })
})
