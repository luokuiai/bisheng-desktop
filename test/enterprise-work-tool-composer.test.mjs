import { shippedFixture, workUiBundle } from './enterprise-harness-fixture.mjs'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { expect, it, vi } from 'vitest'

const dttClient = readFileSync('packages/dtt-desktop-ui/client.js', 'utf8')

function setup() {
  let plugin
  const fetch = vi.fn(async () => Response.json({ ok: true }))
  vm.runInNewContext(workUiBundle, {
    fetch, window: { __ModuleLoader__: { load: ({ factory }) => { plugin = factory(() => ({})) } } }
  })
  return { source: plugin.toolReferenceSource, fetch }
}

function setupDtt() {
  let plugin
  const fetch = vi.fn(async () => Response.json({ ok: true }))
  const document = {
    getElementById: () => null,
    createElement: () => ({ id: '', dataset: {}, textContent: '', remove() {} }),
    head: { appendChild() {} },
    body: { dataset: {} },
    addEventListener() {},
    removeEventListener() {},
    querySelector: () => null,
    visibilityState: 'visible'
  }
  vm.runInNewContext(dttClient, {
    document,
    fetch,
    setTimeout,
    clearTimeout,
    navigator: { language: 'zh-CN' },
    window: {
      addEventListener() {},
      removeEventListener() {},
      __ModuleLoader__: { load: ({ factory }) => { plugin = factory(id => {
        if (id === 'react') {
          return {
            createElement: () => null,
            Fragment: Symbol('fragment'),
            useEffect() {},
            useLayoutEffect() {},
            useMemo: calculate => calculate(),
            useRef: value => ({ current: value }),
            useState: value => [value, () => {}],
            useSyncExternalStore: (_subscribe, snapshot) => snapshot()
          }
        }
        return {}
      }) } }
    }
  })
  return { source: plugin.toolReferenceSource, fetch }
}

it('serializes the actual selected tool identity after checking availability for its account', async () => {
  const { source, fetch } = setup()
  const ref = JSON.stringify({ name: 'mcp__work__tool_7', label: '当前时间', connectionKey: 'account-a' })
  expect(source.codec.clipboardText(ref)).toBe('/当前时间')
  expect(source.openReference()).toBe(false)
  expect(await source.codec.serialize(ref)).toBe(' [Selected tool: mcp__work__tool_7; label: "当前时间"] ')
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ operation: 'validate', names: ['mcp__work__tool_7'], connectionKey: 'account-a' })
  fetch.mockResolvedValueOnce(Response.json({ error: 'Tool disabled' }, { status: 400 }))
  await expect(source.codec.serialize(ref)).rejects.toThrow('Tool disabled')
})

it('canonicalizes legacy selected tool references before validation and submission', async () => {
  const { source, fetch } = setup()
  const ref = JSON.stringify({ name: 'mcp__bisheng__bisheng_tool_7', label: '当前时间', connectionKey: 'account-a' })
  expect(await source.codec.serialize(ref)).toBe(' [Selected tool: mcp__work__tool_7; label: "当前时间"] ')
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ operation: 'validate', names: ['mcp__work__tool_7'], connectionKey: 'account-a' })
})

it('rejects forged references and propagates cancellation instead of submitting', async () => {
  const { source, fetch } = setup()
  await expect(source.codec.serialize(JSON.stringify({ name: 'bash', label: 'Bash', connectionKey: 'a' }))).rejects.toThrow('Invalid tool')
  expect(fetch).not.toHaveBeenCalled()
  const signal = new AbortController().signal
  const error = new DOMException('Canceled', 'AbortError')
  fetch.mockRejectedValueOnce(error)
  await expect(source.codec.serialize(JSON.stringify({ name: 'mcp__work__tool_7', label: 'Time', connectionKey: 'a' }), signal)).rejects.toThrow('Canceled')
  expect(fetch.mock.calls[0][1].signal).toBe(signal)
})

it('serializes stable tool identities from the desktop DTT client', async () => {
  for (const tool of [
    { input: 'mcp__work__calculator', expected: 'mcp__work__calculator' },
    { input: 'mcp__work__web_read', expected: 'mcp__work__web_read' },
    { input: 'mcp__work__weather.lookup-v2', expected: 'mcp__work__weather.lookup-v2' },
    { input: 'mcp__bisheng__bisheng_tool_7', expected: 'mcp__work__tool_7' }
  ]) {
    const { source, fetch } = setupDtt()
    const ref = JSON.stringify({ name: tool.input, label: '当前时间', connectionKey: 'account-a' })
    expect(await source.codec.serialize(ref)).toBe(` [Selected tool: ${tool.expected}; label: "当前时间"] `)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      operation: 'validate',
      names: [tool.expected],
      connectionKey: 'account-a'
    })
  }
})

it('rejects malformed tool identities in the desktop DTT client', async () => {
  for (const name of [
    'bash',
    'mcp__work__',
    'mcp__work__bad name',
    'mcp__work__bad;name',
    `mcp__work__${'a'.repeat(129)}`
  ]) {
    const { source, fetch } = setupDtt()
    const ref = JSON.stringify({ name, label: 'Time', connectionKey: 'a' })
    await expect(source.codec.serialize(ref)).rejects.toThrow('Invalid tool reference')
    expect(fetch).not.toHaveBeenCalled()
  }
})
