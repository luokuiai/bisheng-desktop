// @vitest-environment jsdom
import React, { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { DeepSeekModelsEditor } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/DeepSeekModelsEditor'
import { ModelListEditor } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/ModelListEditor'
import { ModelsSection } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/ModelsSection'
import { ApiKeyInput } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/ApiKeyInput'
import { ModelControls } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/model-controls'

vi.mock('@deepseek-ai/dsh-client-store', () => ({ createSnapshotStore: vi.fn() }))
vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => new Proxy({
  Button: ({ children, variant, size, ...props }) => React.createElement('button', props, children),
  Tooltip: ({ children }) => children,
  Modal: ({ open, children, footer, title }) => open ? React.createElement('div', { role: 'dialog' }, title, children, footer) : null,
}, { has: () => true, get: (target, key) => key === 'then' ? undefined : target[key] ?? (() => null) }))

let root
afterEach(async () => {
  if (root) await act(() => root.unmount())
  root = undefined
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})
async function mount(component) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(() => root.render(component))
  return host
}
function change(input, value) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const boardControls = {
  Button: ({ children, variant, size, ...props }) => React.createElement('button', { ...props, 'data-board': true }, children),
  Switch: ({ label, checked, onChange, ...props }) => React.createElement('input', { ...props, type: 'checkbox', checked, 'aria-label': label, onChange: event => onChange(event.currentTarget.checked) }),
  Input: ({ onChange, ...props }) => React.createElement('input', { ...props, onChange: event => onChange(event.currentTarget.value) }),
}
const t = key => key

it.each([false, true])('retries a failed directory load with Desktop controls=%s', async board => {
  const load = vi.fn()
  const host = await mount(React.createElement(ModelsSection, {
    controller: { load }, operations: {}, schema: {}, t, renderSlot: () => null,
    useSnapshot: select => select({ status: 'error', error: 'Offline', rows: [] }), controls: board ? boardControls : undefined,
  }))
  const retry = host.querySelector('button')
  expect(retry.textContent).toBe('retry')
  expect(retry.hasAttribute('data-board')).toBe(board)
  await act(() => retry.click())
  expect(load).toHaveBeenCalledOnce()
})

it.each([['deepseek', false], ['deepseek', true], ['pi-ai', false], ['pi-ai', true]])('%s edits the original filtered row and preserves model data with Desktop controls=%s', async (family, board) => {
  const Editor = family === 'deepseek' ? DeepSeekModelsEditor : ModelListEditor
  let current
  function Probe() {
    const [models, setModels] = useState([{ id: 'first' }, { id: 'target', name: 'Target', inputModalities: ['text', 'image'], input: ['text', 'image'], imagePixelBudget: 'low', imageMaxBytes: 12345, contextWindow: 128000, maxTokens: 8000, reasoning: { efforts: [{ id: 'high' }] } }])
    const [query, setQuery] = useState('target')
    current = models
    return React.createElement(ModelControls.Provider, { value: board ? boardControls : undefined }, React.createElement(Editor, {
      models, onChange: setModels, modelQuery: query, onModelQueryChange: setQuery, t, disabled: false,
      operations: {}, probe: { settingsNs: 'llm-pi-ai' }, onBusyChange() {}, onReset() {},
      defaultContextWindow: 256000, defaultMaxTokens: 32000,
    }))
  }
  const host = await mount(React.createElement(Probe))
  const byLabel = label => host.querySelector(`[aria-label="${label}"]`)
  expect(byLabel('modelId 1')).toBeNull()
  await act(() => byLabel('modelAdvanced 2').click())
  const capacity = family === 'deepseek' ? 'contextWindow 2' : 'modelContextWindow 2'
  expect(byLabel(capacity).value).toBe('128K')
  await act(() => change(byLabel(capacity), '256K'))
  expect(current[1].contextWindow).toBe(256000)
  expect(current[0]).toEqual({ id: 'first' })
  await act(() => byLabel('modelImageInput 2').click())
  expect(current[1][family === 'deepseek' ? 'inputModalities' : 'input']).toEqual(['text'])
  if (family === 'deepseek') {
    expect(current[1]).not.toHaveProperty('imagePixelBudget')
    expect(current[1]).not.toHaveProperty('imageMaxBytes')
  } else {
    expect(current[1].imageMaxBytes).toBe(12345)
    await act(() => change(byLabel('modelReasoningLevels 2'), 'low, high, '))
    expect(byLabel('modelReasoningLevels 2').value).toBe('low, high, ')
    expect(current[1].reasoningEfforts).toEqual({ low: 'low', high: 'high' })
    expect(current[1]).not.toHaveProperty('reasoning')
    await act(() => change(byLabel('modelReasoningLevels 2'), ''))
    expect(current[1]).not.toHaveProperty('reasoningEfforts')
  }
  await act(() => byLabel('removeModel 2').click())
  expect(current).toEqual([{ id: 'first' }])
  expect(host.textContent).toContain('modelSearchEmpty')
  await act(() => change(host.querySelector('input[type=search]'), ''))
  expect(byLabel('modelId 1').value).toBe('first')
})

it('selects and deselects discovered models without replacing existing overrides', async () => {
  const discoverModels = vi.fn(async () => ({ kind: 'found', models: [{ id: 'existing', contextWindow: 1000 }, { id: 'new', inputModalities: ['text', 'image'] }] }))
  let current
  function Probe() {
    const [models, setModels] = useState([{ id: 'existing', contextWindow: 128000 }])
    current = models
    return React.createElement(ModelListEditor, { models, onChange: setModels, modelQuery: '', onModelQueryChange() {},
      probe: { settingsNs: 'llm-pi-ai', provider: 'openai' }, operations: { discoverModels }, t, disabled: false, onBusyChange() {} })
  }
  const host = await mount(React.createElement(Probe))
  const button = text => [...host.querySelectorAll('button')].find(node => node.textContent === text)
  await act(() => button('fetchModels').click())
  expect(discoverModels).toHaveBeenCalledOnce()
  await act(() => button('fetchSelectAll').click())
  await act(() => button('fetchDeselectAll').click())
  expect([...host.querySelectorAll('input[type=checkbox]')].filter(input => input.checked)).toHaveLength(0)
  await act(() => button('fetchSelectAll').click())
  await act(() => button('fetchAdopt').click())
  expect(current).toEqual([{ id: 'existing', contextWindow: 128000 }, { id: 'new', input: ['text', 'image'] }])
})

it('masks a credential draft, reveals it on request and masks it again after editing', async () => {
  function Probe() {
    const [value, setValue] = useState('test-only-value')
    return React.createElement(ApiKeyInput, { value, t, 'aria-label': 'key', onChange: event => setValue(event.currentTarget.value) })
  }
  const host = await mount(React.createElement(Probe))
  const input = host.querySelector('input')
  expect(input.type).toBe('password')
  await act(() => host.querySelector('button').click())
  expect(input.type).toBe('text')
  await act(() => change(input, 'test-only-edited'))
  expect(input.type).toBe('password')
})
