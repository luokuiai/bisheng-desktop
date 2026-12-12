import { describe, expect, it } from 'vitest'
import {
  ENTERPRISE_WEB_ORIGIN_ENV,
  enterpriseWebOriginOverride,
  parseEnterpriseWebOrigin
} from '../packages/dsh-desktop-enterprise/desktop/web-origin-override'

describe('enterprise web origin override', () => {
  it('accepts bare loopback origins', () => {
    expect(parseEnterpriseWebOrigin('http://localhost:4001')).toBe('http://localhost:4001')
    expect(parseEnterpriseWebOrigin(' http://127.0.0.1:3001/ ')).toBe('http://127.0.0.1:3001')
    expect(parseEnterpriseWebOrigin('https://localhost:8443')).toBe('https://localhost:8443')
  })

  it('rejects remote hosts and non-http schemes', () => {
    expect(parseEnterpriseWebOrigin('https://bs.dev.luokuiai.com')).toBeUndefined()
    expect(parseEnterpriseWebOrigin('http://192.168.1.20:4001')).toBeUndefined()
    expect(parseEnterpriseWebOrigin('ftp://localhost:4001')).toBeUndefined()
    expect(parseEnterpriseWebOrigin('file:///D:/tmp')).toBeUndefined()
  })

  it('rejects credentials, paths, queries and fragments', () => {
    const withCredentials = `http://user:${'pw'}@localhost:4001`
    expect(parseEnterpriseWebOrigin(withCredentials)).toBeUndefined()
    expect(parseEnterpriseWebOrigin('http://localhost:4001/workspace')).toBeUndefined()
    expect(parseEnterpriseWebOrigin('http://localhost:4001/?embed=dsh')).toBeUndefined()
    expect(parseEnterpriseWebOrigin('http://localhost:4001/#top')).toBeUndefined()
    expect(parseEnterpriseWebOrigin('not a url')).toBeUndefined()
    expect(parseEnterpriseWebOrigin('')).toBeUndefined()
    expect(parseEnterpriseWebOrigin(undefined)).toBeUndefined()
  })

  it('only applies to development builds', () => {
    const env = { [ENTERPRISE_WEB_ORIGIN_ENV]: 'http://localhost:4001' }
    expect(enterpriseWebOriginOverride(env, false)).toBe('http://localhost:4001')
    expect(enterpriseWebOriginOverride(env, true)).toBeUndefined()
    expect(enterpriseWebOriginOverride({}, false)).toBeUndefined()
  })
})
