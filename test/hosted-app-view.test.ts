import { describe, expect, it } from 'vitest'
import { passesAsExternalImageResource, type HostedApplication } from '../packages/dsh-desktop-enterprise/desktop/hosted-app-view'

const app: HostedApplication = {
  kind: 'app',
  slug: 'transport-intel-briefing',
  origin: 'https://bs.dev.luokuiai.com',
  path: '/apps/transport-intel-briefing',
  query: ''
}

describe('passesAsExternalImageResource', () => {
  it('allows external HTTP and HTTPS image GET requests', () => {
    expect(passesAsExternalImageResource(app, {
      url: 'https://silo.dev.luokuiai.com/subscription/information/images/abc',
      method: 'GET',
      resourceType: 'image'
    })).toBe(true)
    expect(passesAsExternalImageResource(app, {
      url: 'http://silo.dev.luokuiai.lan/subscription/information/images/abc',
      method: 'HEAD',
      resourceType: 'image'
    })).toBe(true)
  })

  it('keeps non-image, unsafe-method, same-origin, and credential URLs blocked', () => {
    expect(passesAsExternalImageResource(app, {
      url: 'https://silo.dev.luokuiai.com/image',
      method: 'GET',
      resourceType: 'script'
    })).toBe(false)
    expect(passesAsExternalImageResource(app, {
      url: 'https://silo.dev.luokuiai.com/image',
      method: 'POST',
      resourceType: 'image'
    })).toBe(false)
    expect(passesAsExternalImageResource(app, {
      url: 'https://bs.dev.luokuiai.com/assets/image',
      method: 'GET',
      resourceType: 'image'
    })).toBe(false)
    expect(passesAsExternalImageResource(app, {
      url: 'https://user@silo.dev.luokuiai.com/image',
      method: 'GET',
      resourceType: 'image'
    })).toBe(false)
  })
})
