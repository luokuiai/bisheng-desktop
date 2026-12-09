import { describe, expect, it } from 'vitest'
import {
  enterpriseLoginDeepLinkFromArgv,
  normalizeEnterpriseServerUrl,
  parseEnterpriseLoginDeepLink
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

  it('rejects remote HTTP origins and localhost, even in development', () => {
    expect(() => parseEnterpriseLoginDeepLink(
      'tantanai://login?server=http%3A%2F%2Fplatform.example.com%3A8080'
    )).toThrow('must use HTTPS')
    expect(() => parseEnterpriseLoginDeepLink(
      'tantanai://login?server=http%3A%2F%2Fplatform.example.com%3A8080',
      { allowInsecureLoopback: true }
    )).toThrow('127.0.0.1 or [::1]')
    expect(() => normalizeEnterpriseServerUrl('http://localhost:17860', { allowInsecureLoopback: true }))
      .toThrow('127.0.0.1 or [::1]')
  })

  it('allows HTTP only for loopback when explicitly opted in', () => {
    expect(normalizeEnterpriseServerUrl('http://127.0.0.1:17860', { allowInsecureLoopback: true }))
      .toBe('http://127.0.0.1:17860')
    expect(normalizeEnterpriseServerUrl('http://[::1]:17860', { allowInsecureLoopback: true }))
      .toBe('http://[::1]:17860')
    expect(parseEnterpriseLoginDeepLink(
      'tantanai://login?server=http%3A%2F%2F127.0.0.1%3A17860',
      { allowInsecureLoopback: true }
    ).serverUrl).toBe('http://127.0.0.1:17860')
  })

  it('requires HTTPS when insecure loopback is not allowed', () => {
    expect(normalizeEnterpriseServerUrl('https://platform.example.com')).toBe('https://platform.example.com')
    expect(() => normalizeEnterpriseServerUrl('http://127.0.0.1:17860')).toThrow('must use HTTPS')
  })

  it('allows HTTP private-network IPs only after an explicit opt-in', () => {
    expect(() => normalizeEnterpriseServerUrl('http://192.168.106.119:30006')).toThrow('explicit confirmation')
    expect(() => normalizeEnterpriseServerUrl('http://10.0.0.8:8080', { allowInsecureLoopback: true }))
      .toThrow('explicit confirmation')
    expect(() => normalizeEnterpriseServerUrl('http://8.8.8.8', { allowInsecurePrivateHttp: true }))
      .toThrow('must use HTTPS')
    expect(() => normalizeEnterpriseServerUrl('http://platform.internal', { allowInsecurePrivateHttp: true }))
      .toThrow('must use HTTPS')
    expect(normalizeEnterpriseServerUrl('http://192.168.106.119:30006', { allowInsecurePrivateHttp: true }))
      .toBe('http://192.168.106.119:30006')
    expect(normalizeEnterpriseServerUrl('http://10.1.2.3', { allowInsecurePrivateHttp: true }))
      .toBe('http://10.1.2.3')
    expect(normalizeEnterpriseServerUrl('http://172.16.0.1:443', { allowInsecurePrivateHttp: true }))
      .toBe('http://172.16.0.1:443')
    expect(() => normalizeEnterpriseServerUrl('http://172.15.0.1', { allowInsecurePrivateHttp: true }))
      .toThrow('must use HTTPS')
    expect(() => normalizeEnterpriseServerUrl('http://172.32.0.1', { allowInsecurePrivateHttp: true }))
      .toThrow('must use HTTPS')
    expect(normalizeEnterpriseServerUrl('http://[fd12:3456::1]', { allowInsecurePrivateHttp: true }))
      .toBe('http://[fd12:3456::1]')
    expect(parseEnterpriseLoginDeepLink(
      'tantanai://login?server=http%3A%2F%2F192.168.106.119%3A30006',
      { allowInsecurePrivateHttp: true }
    ).serverUrl).toBe('http://192.168.106.119:30006')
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
