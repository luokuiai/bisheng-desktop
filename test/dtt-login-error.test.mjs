// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'

const slot = 'conversation.chat.node'
const key = 'turn-error'
const login = 'Enterprise login required.'
const upstream = '@deepseek-ai/dsh-client-ui-chat'
const client = await readFile('packages/dtt-desktop-ui/client.js', 'utf8')
const slotSource = await readFile('node_modules/@deepseek-ai/dsh-client-ui-slots/lib/client.js', 'utf8')
let SlotCore
runInNewContext(slotSource, {
  window: { __ModuleLoader__: { load({ factory }) { SlotCore = factory().SlotCore } } },
  queueMicrotask
})

const disposers = []
function uninstall() {
  for (const dispose of disposers.splice(0).reverse()) dispose()
}
afterEach(() => {
  uninstall()
  delete window.__ModuleLoader__
})

function fixture() {
  const core = new SlotCore()
  core.register({ name: 'root', children: { [slot]: { kind: 'keyed', scope: 'session' } } }, () => null)
  const messages = new Map()
  let language = 'zh'
  let plugin
  window.__ModuleLoader__ = { load({ factory }) {
    plugin = factory(name => {
      if (name === 'react') return React
      if (name === '@deepseek-ai/dsh-client-ui-primitives/client') return {}
      throw new Error(name)
    })
  } }
  new Function(client)()
  const effect = setup => {
    const dispose = setup()
    if (typeof dispose === 'function') disposers.push(dispose)
    return dispose
  }
  const install = () => plugin.apply({
    effect,
    on: () => () => {},
    locale: {
      register(ns, copy) { messages.set(ns, copy) },
      bind: ns => id => messages.get(ns)?.[language]?.[id]
    },
    sessions: { list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => {} } },
    remote: { session: {} },
    slots: {
      inject: (name, setup) => name === slot ? effect(setup) : undefined,
      register: (options, component) => core.register({ ...options, module: 'dtt-desktop-ui' }, component),
      entries: name => core.entries(name),
      subscribe: (name, fn) => core.subscribe(name, fn)
    }
  })
  const current = () => core.entriesOfSlot(slot).find(entry => entry.options.key === key)
  const register = (component, options = {}) => core.register({ name: slot, key, module: upstream, locale: 'chat', ...options }, component)
  const render = (node, locale = 'zh') => {
    language = locale
    return renderToStaticMarkup(React.createElement(current().component, { node, t: id => id }))
  }
  return { install, uninstall, register, current, render }
}

it('localizes only the exact enterprise login failure through the native turn error renderer', () => {
  const ui = fixture()
  const native = vi.fn(({ node }) => React.createElement('span', { role: 'status' }, node.data.message, node.data.code))
  ui.register(React.memo(native))
  ui.install()
  const node = Object.freeze({ data: Object.freeze({ kind: key, message: login, code: 'UNKNOWN', turn: 3 }) })
  expect(ui.render(node)).toContain('设置')
  expect(ui.render(node)).toContain('账号与用量')
  expect(ui.render(node, 'en')).toContain('Account and usage')
  expect(ui.render(node, 'en')).not.toContain('UNKNOWN')
  expect(native.mock.lastCall[0].node.data).toMatchObject({ turn: 3, kind: key })
  expect(ui.current().locale).toBe('chat')
  for (const data of [{ message: login, code: 'AUTH' }, { message: login + ' More', code: 'UNKNOWN' }, { message: 'Other', code: 'UNKNOWN' }]) {
    const other = { data: { kind: key, ...data } }
    ui.render(other)
    expect(native.mock.lastCall[0].node).toBe(other)
  }
})

it('waits for the chat renderer, releases its slot on unload and leaves other contributors alone', async () => {
  const ui = fixture()
  ui.install()
  expect(ui.current()).toBeUndefined()
  const remove = ui.register(() => null)
  await Promise.resolve()
  expect(ui.current().module).toBe('dtt-desktop-ui')
  remove()
  await Promise.resolve()
  expect(ui.current()).toBeUndefined()
  const other = () => null
  ui.register(other, { module: 'another-owner' })
  await Promise.resolve()
  expect(ui.current().component).toBe(other)
})

it('keeps replaceable error slots intact when a different renderer takes priority or Desktop unloads', async () => {
  const ui = fixture()
  const original = () => null
  const preferred = () => null
  ui.register(original)
  ui.install()
  const remove = ui.register(preferred, { module: 'another-owner', priority: -1 })
  await Promise.resolve()
  expect(ui.current().component).toBe(preferred)
  remove()
  await Promise.resolve()
  expect(ui.current().module).toBe('dtt-desktop-ui')
  ui.uninstall()
  await Promise.resolve()
  expect(ui.current().component).toBe(original)
})
