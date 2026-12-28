import { describe, expect, it } from 'vitest'
import {
  enterpriseLoginDeepLinkFromArgv,
  isInsecurePrivateHttpOrigin,
  normalizeEnterpriseServerUrl,
  parseEnterpriseLoginDeepLink,
  resolveEnterpriseUrl
} from '../packages/dsh-desktop-enterprise/deep-link.js'

describe('Enterprise login deep link', () => {
  it('accepts only the fixed login destination and one server origin', () => {
    const parsed = parseEnterpriseLoginDeepLink(
      'tantanai://login?server=https%3A%2F%2Fplatform.example.com'
    )
    expect(parsed.serverUrl).toBe('https://platform.example.com')
    expect(parsed.url).toBe('tantanai://login?server=https%3A%2F%2Fplatform.example.com')
  })

  it('accepts the development login scheme without changing the server origin', () => {
    const parsed = parseEnterpriseLoginDeepLink(
      'tantanai-dev://login?server=https%3A%2F%2Fplatform.example.com'
    )
    expect(parsed.serverUrl).toBe('https://platform.example.com')
    expect(parsed.url).toBe('tantanai-dev://login?server=https%3A%2F%2Fplatform.example.com')
    expect(enterpriseLoginDeepLinkFromArgv([parsed.url])).toEqual(parsed)
  })

  it.each(['luokuiai', 'luokuiai-dev'])('rejects the old %s scheme in link and command-line handling', (scheme) => {
    const link = `${scheme}://login?server=https%3A%2F%2Fplatform.example.com`
    expect(() => parseEnterpriseLoginDeepLink(link)).toThrow('unsupported destination')
    expect(enterpriseLoginDeepLinkFromArgv([link])).toBeUndefined()
  })

  it('accepts the product-configured DSH protocol without changing the login payload', () => {
    const base = 'https://dsh.example.com'
    const link = 'dsh-desktop://login?server=' + encodeURIComponent(base)
    expect(parseEnterpriseLoginDeepLink(link, { protocols: ['dsh-desktop', 'dsh-desktop-dev'] }).serverUrl).toBe(base)
    expect(() => parseEnterpriseLoginDeepLink('bisheng://login?server=' + encodeURIComponent(base), { protocols: ['dsh-desktop'] })).toThrow()
  })

  it.each(['http://127.0.0.1:17860', 'http://[::1]:17860'])('allows literal loopback HTTP without a development opt-in: %s', (base) => {
    expect(normalizeEnterpriseServerUrl(base, { allowInsecureLoopback: false })).toBe(base)
    expect(isInsecurePrivateHttpOrigin(base)).toBe(false)
    expect(parseEnterpriseLoginDeepLink('tantanai://login?server=' + encodeURIComponent(base)).serverUrl).toBe(base)
  })

  it.each([
    'http://8.8.8.8',
    'http://bisheng.example.com:8080',
    'http://bisheng.internal',
    'http://localhost:17860',
    'http://192.168.106.119:30006',
    'http://10.1.2.3',
    'http://172.15.0.1',
    'http://172.32.0.1',
    'http://[fd12:3456::1]',
    'http://[2001:db8::1]'
  ])('requires confirmation for every non-loopback HTTP origin: %s', (base) => {
    expect(() => normalizeEnterpriseServerUrl(base)).toThrow('explicit confirmation')
    expect(() => normalizeEnterpriseServerUrl(base, { allowInsecureLoopback: true })).toThrow('explicit confirmation')
    expect(isInsecurePrivateHttpOrigin(base)).toBe(true)
    expect(normalizeEnterpriseServerUrl(base, { allowInsecurePrivateHttp: true })).toBe(base)
    const link = 'tantanai://login?server=' + encodeURIComponent(base)
    expect(() => parseEnterpriseLoginDeepLink(link)).toThrow('explicit confirmation')
    expect(parseEnterpriseLoginDeepLink(link, { allowInsecurePrivateHttp: true }).serverUrl).toBe(base)
  })

  it.each(['https://bisheng.example.com/bisheng', 'https://bisheng.example.com/team/platform'])('preserves deployment prefixes: %s', (base) => {
    expect(normalizeEnterpriseServerUrl(base + '/')).toBe(base)
    const link = 'tantanai://login?server=' + encodeURIComponent(base + '/')
    expect(parseEnterpriseLoginDeepLink(link).serverUrl).toBe(base)
    expect(resolveEnterpriseUrl('/api/v1/dsh/config', base).href).toBe(base + '/api/v1/dsh/config')
    expect(resolveEnterpriseUrl('api/v1/dsh/config', base + '/').href).toBe(base + '/api/v1/dsh/config')
    expect(resolveEnterpriseUrl(base + '/workspace', base).href).toBe(base + '/workspace')
  })

  it.each(['https://other.example.com/api', '//other.example.com/api', '../api', '/%2e%2e/api', 'https://bisheng.example.com/team-other/api', 'https://bisheng.example.com/api'])('rejects requests escaping the platform base: %s', (path) => {
    expect(() => resolveEnterpriseUrl(path, 'https://bisheng.example.com/team')).toThrow()
  })

  it.each(['https://bisheng.example.com/team?token=x', 'https://bisheng.example.com/team#fragment', 'https://user:secret@bisheng.example.com/team'])('still rejects unsafe server addresses: %s', (base) => {
    expect(() => normalizeEnterpriseServerUrl(base)).toThrow()
  })

  it('requires HTTP confirmation for a deployment prefix', () => {
    const base = 'http://bisheng.example.com/team'
    expect(() => normalizeEnterpriseServerUrl(base)).toThrow('explicit confirmation')
    expect(normalizeEnterpriseServerUrl(base, { allowInsecurePrivateHttp: true })).toBe(base)
  })

  it('keeps HTTPS warning-free', () => {
    expect(normalizeEnterpriseServerUrl('https://bisheng.example.com')).toBe('https://bisheng.example.com')
    expect(isInsecurePrivateHttpOrigin('https://bisheng.example.com')).toBe(false)
    expect(isInsecurePrivateHttpOrigin('not a URL')).toBe(false)
  })

  it.each([
    'tantanai://login?server=https%3A%2F%2Fplatform.example.com&code=legacy',
    'tantanai://login?server=https%3A%2F%2Fplatform.example.com&server=https%3A%2F%2Fother.example.com',
    'tantanai://login/path?server=https%3A%2F%2Fplatform.example.com',
    'tantanai://other?server=https%3A%2F%2Fplatform.example.com',
    'tantanai://login?server=https%3A%2F%2Fuser%3Asecret%40platform.example.com',
    'tantanai://login?server=ftp%3A%2F%2Fplatform.example.com'
  ])('rejects an unsafe or legacy link: %s', (link) => {
    expect(() => parseEnterpriseLoginDeepLink(link)).toThrow()
  })

  it('finds a valid login argument without accepting a malformed one', () => {
    expect(enterpriseLoginDeepLinkFromArgv([
      '/Applications/DSH Desktop.app',
      'tantanai://login?server=https%3A%2F%2Fplatform.example.com&code=legacy',
      'tantanai://login?server=https%3A%2F%2Fplatform.example.com'
    ])?.serverUrl).toBe('https://platform.example.com')
  })

  it('accepts only the configured origin when it is locked, including for startup arguments', () => {
    const other = 'tantanai://login?server=https%3A%2F%2Fother.example.test'
    const same = 'tantanai://login?server=https%3A%2F%2Fplatform.example.test%2F'
    const options = { requiredServerUrl: 'https://platform.example.test' }
    expect(() => parseEnterpriseLoginDeepLink(other, options)).toThrow('does not match')
    expect(enterpriseLoginDeepLinkFromArgv([other, same], options)?.serverUrl).toBe(options.requiredServerUrl)
    expect(enterpriseLoginDeepLinkFromArgv([other])?.serverUrl).toBe('https://other.example.test')
  })
})
