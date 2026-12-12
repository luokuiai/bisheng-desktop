import { readFile } from 'node:fs/promises'
import { setImmediate } from 'node:timers/promises'
import vm from 'node:vm'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'

const code = await readFile(new URL('../packages/dsh-desktop-workbenches/client.js', import.meta.url), 'utf8')

function setup({ connected, enabled }) {
  let client
  const dispose = []
  const storage = new Map([['dsh-workbench-enabled', String(enabled)]])
  const events = new EventTarget()
  const fetch = vi.fn(async () => ({ ok: false }))
  const slots = {
    inject: vi.fn((name, callback) => name === 'settings.plugins.tab' ? callback() : undefined),
    register: vi.fn(() => () => {})
  }
  const window = {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    __dshEnterpriseWorkbenchSnapshot: { known: true, connected, allowThirdPartyWorkbenches: connected },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    __ModuleLoader__: { load({ factory }) {
      client = factory(name => {
        if (name === 'react') return React
        if (name === '@deepseek-ai/cordis') return { Service: { tracker: Symbol('tracker') } }
        if (name === '@deepseek-ai/dsh-client-ui-primitives' || name === '@deepseek-ai/dsh-client-ui-primitives/client') return {}
        throw new Error(`Unexpected module ${name}`)
      })
    } }
  }
  vm.runInNewContext(code, { window, setTimeout, clearTimeout, AbortController, fetch })
  client.apply({
    locale: {},
    effect: (callback, label) => {
      if (label === 'workbenches: enterprise capability') {
        const cleanup = callback()
        if (cleanup) dispose.push(cleanup)
      }
    },
    slots
  })
  return {
    slots,
    fetch,
    notifyAccountChanged: () => events.dispatchEvent(new Event('dsh-desktop:enterprise-account-changed')),
    storedEnabled: () => storage.get('dsh-workbench-enabled'),
    dispose: () => dispose.reverse().forEach(cleanup => cleanup())
  }
}

describe('workbench settings visibility', () => {
  it.each([[false, false], [false, true], [true, false], [true, true]])(
    'keeps the settings tab hidden with connected=%s enabled=%s', async (connected, enabled) => {
      const ui = setup({ connected, enabled })
      try {
        expect(ui.slots.inject.mock.calls.map(([name]) => name)).not.toContain('settings.plugins.tab')
        expect(ui.slots.register).not.toHaveBeenCalled()
        await setImmediate()
        for (const nextConnected of [false, true]) {
          ui.fetch.mockImplementation(async path => path === '/api/enterprise.state'
            ? { ok: true, json: async () => ({ connected: nextConnected, sessionExpiresAt: new Date(Date.now() + 60_000).toISOString() }) }
            : { ok: false })
          ui.notifyAccountChanged()
          await setImmediate()
          expect(ui.slots.register).not.toHaveBeenCalled()
        }
        expect(ui.storedEnabled()).toBe(String(enabled))
      } finally { ui.dispose() }
      const calls = ui.fetch.mock.calls.length
      ui.notifyAccountChanged()
      expect(ui.fetch).toHaveBeenCalledTimes(calls)
      const reloaded = setup({ connected, enabled })
      try { expect(reloaded.slots.register).not.toHaveBeenCalled() }
      finally { reloaded.dispose() }
    }
  )
})
