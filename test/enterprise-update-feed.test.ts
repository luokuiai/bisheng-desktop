import { expect, it } from 'vitest'
import { enterpriseUpdateFeed } from '../src/main/update/enterprise-feed'

it('uses the gateway manifest route on the enterprise login origin', () => {
  expect(enterpriseUpdateFeed('https://enterprise.example.com')).toBe('https://enterprise.example.com/gateway/desktop-updates/')
  expect(enterpriseUpdateFeed('https://enterprise.example.com/platform')).toBe('https://enterprise.example.com/gateway/desktop-updates/')
  expect(enterpriseUpdateFeed('https://enterprise.example.com:8443/platform/')).toBe('https://enterprise.example.com:8443/gateway/desktop-updates/')
})

it.each([undefined, '', 'http://enterprise.example.com', 'https://user:secret@enterprise.example.com',
  'https://enterprise.example.com/?token=secret', 'https://enterprise.example.com/#login', 'invalid'])('rejects an unavailable or unsafe enterprise feed: %s', base => {
  expect(() => enterpriseUpdateFeed(base)).toThrow()
})
