import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import { expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const clientPath = require.resolve('@deepseek-ai/dsh-client-ui-settings-models/package.json').replace('package.json', 'lib/client.js')
const factoryReturn = 'return module.exports}})'

const sourceMocks = vi.hoisted(() => ({
  state: { effects: [], useState: initial => [initial, () => {}] },
  jsx: (type, props) => ({ type, props })
}))

vi.mock('react', () => ({
  useState: (...args) => sourceMocks.state.useState(...args),
  useEffect: fn => sourceMocks.state.effects.push(fn),
  useRef: value => ({ current: value }),
  useCallback: fn => fn,
  useMemo: fn => fn(),
  useId: () => 'onboarding',
  createContext: () => ({ Provider: ({ children }) => children }),
  useContext: () => undefined
}))
vi.mock('react/jsx-runtime', () => ({
  Fragment: Symbol.for('react.fragment'),
  jsx: (type, props) => sourceMocks.jsx(type, props),
  jsxs: (type, props) => sourceMocks.jsx(type, props)
}))
vi.mock('@deepseek-ai/dsh-client-ui-primitives/client', () => new Proxy({}, {
  get: () => props => ({ type: 'stub', props })
}))
vi.mock('@deepseek-ai/dsh-client-store', () => ({
  createSnapshotStore: initial => ({ getSnapshot: () => initial, subscribe: () => () => {}, set() {} })
}))

const flatten = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(flatten) : [node, ...flatten(node.props?.children), ...flatten(node.props?.footer)]
const find = (tree, label) => flatten(tree).find(node => node.props?.['aria-label'] === label)
const text = node => !node || typeof node === 'boolean' ? '' : typeof node === 'string' ? node : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children)
const button = (tree, label) => flatten(tree).find(node => node.type === 'button' && text(node) === label)

async function evaluateClient(exposedNames, dependencies) {
  const source = await readFile(clientPath, 'utf8')
  const exposed = source.replace(factoryReturn, `return Object.assign({}, module.exports, { ${exposedNames.join(', ')} })}})`)
  if (exposed === source) throw new Error('Could not locate the settings-models client module factory return')
  let exported
  vm.runInNewContext(exposed, { window: { __ModuleLoader__: { load({ factory }) {
    exported = factory(id => {
      if (!(id in dependencies)) throw new Error('Unexpected settings-models dependency: ' + id)
      return dependencies[id]
    })
  } } } })
  if (exported === undefined) throw new Error('Settings-models client factory did not return exports')
  return exported
}

async function primitiveIconStubs() {
  const primitivesSource = await readFile(require.resolve('@deepseek-ai/dsh-client-ui-primitives/client'), 'utf8')
  const blocks = [...primitivesSource.matchAll(/__export\(\w+,\s*\{([\s\S]*?)\n\}\);/g)].map(match => match[1])
  const block = blocks.find(entry => /\bIconCheckOutlineRegular\s*:/.test(entry)) ?? ''
  const names = [...new Set([...block.matchAll(/^\s*(Icon\w+)\s*:\s*\(\)\s*=>/gm)].map(match => match[1]))]
  if (names.length === 0) throw new Error('No icons exported from primitives package')
  return Object.fromEntries(names.map(name => [name, () => ({ type: 'svg', props: {} })]))
}

async function mountComponent(editorName) {
  const states = []
  let cursor = 0
  const jsx = (type, props) => {
    if (type === undefined) throw new Error('Undefined rendered component')
    return typeof type === 'function' ? type(props) : { type, props }
  }
  const react = {
    useState(initial) {
      const index = cursor++
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value }]
    },
    useId: () => 'model-row',
    useMemo: fn => fn(),
    useCallback: fn => fn,
    useEffect() {},
    useLayoutEffect() {},
    useRef(value) {
      const index = cursor++
      if (!(index in states)) states[index] = { current: value }
      return states[index]
    },
    useSyncExternalStore(_subscribe, getSnapshot) {
      return getSnapshot()
    },
    createContext(defaultValue) {
      return { _currentValue: defaultValue, Provider: ({ children }) => children }
    },
    useContext(context) {
      return context?._currentValue
    }
  }
  const primitives = await primitiveIconStubs()
  primitives.useRowDragPreview = () => ({ start() {}, clear: () => false })
  primitives.AnimatedRows = props => ({ type: 'div', props })
  primitives.Tooltip = props => props.children
  primitives.Button = props => ({ type: 'button', props })
  primitives.Checkbox = props => ({ type: 'checkbox', props: { ...props, 'aria-label': props.label } })
  primitives.Switch = props => ({ type: 'switch', props: { ...props, 'aria-label': props.label } })
  primitives.Modal = props => props.open ? ({ type: 'dialog', props }) : null
  primitives.SegmentedControl = props => ({ type: 'div', props })
  const modules = {
    react,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@deepseek-ai/dsh-client-ui-primitives/client': primitives,
    '@deepseek-ai/dsh-client-store': {}
  }
  const exported = await evaluateClient(
    ['DeepSeekModelsEditor', 'ModelListEditor', 'ModelInputTypes', 'CustomProviderCard'],
    modules
  )
  const editor = exported[editorName]
  if (typeof editor !== 'function') throw new Error(`${editorName} was not present in the built settings-models module`)
  return props => { cursor = 0; return editor(props) }
}

it.each(['DeepSeekModelsEditor', 'ModelListEditor'])('%s expands options and edits capacity without losing other capabilities', async (editorName) => {
  const renderComponent = await mountComponent(editorName)
  let models = [{ id: 'model', inputModalities: ['text', 'image'], input: ['text', 'image'], imagePixelBudget: 'low', imageMaxBytes: 12345, contextWindow: 128000, maxTokens: 8000, reasoningEfforts: { high: 'default' }, reasoning: { efforts: [{ id: 'legacy' }] } }, { id: 'other', contextWindow: 64000, maxTokens: 4000, input: ['text'], inputModalities: ['text'] }]
  const props = { probe: { settingsNs: 'llm-pi-ai' }, operations: {}, onBusyChange() {}, models, reasoningLevels: ['off', 'low', 'medium', 'high', 'max'], t: key => key, onChange: value => { models = value }, onReset() {}, defaultContextWindow: 256000, defaultMaxTokens: 32000 }
  const render = () => renderComponent({ ...props, models })
  const contextLabel = 'contextWindow 1'
  const tokensLabel = 'maxTokens 1'
  let tree = render()
  expect(find(tree, contextLabel)).toBeUndefined()
  find(tree, 'modelAdvanced 1').props.onClick({ currentTarget: { focus() {} } })
  tree = render()
  expect(find(tree, contextLabel).props.value).toBe('128K')
  expect(find(tree, tokensLabel).props.value).toBe('8K')
  find(tree, contextLabel).props.onChange({ target: { value: '256K' } })
  expect(models[0].contextWindow).toBe(256000)
  expect(models[0].inputModalities).toEqual(['text', 'image'])
  tree = render()
  find(tree, contextLabel).props.onBlur?.()
  expect(find(render(), contextLabel).props.value).toBe('256K')
  const inputField = editorName === 'DeepSeekModelsEditor' ? 'inputModalities' : 'input'
  const imageChoice = (tree, position) => find(find(tree, `modelInputTypes ${position}`), 'modelInputImage')
  imageChoice(render(), 1).props.onChange(false)
  expect(models[0][inputField]).toEqual(['text'])
  expect(imageChoice(render(), 1).props.checked).toBe(false)
  if (editorName === 'DeepSeekModelsEditor') {
    expect(models[0]).not.toHaveProperty('imagePixelBudget')
    expect(models[0]).not.toHaveProperty('imageTargetBytes')
    expect(models[0].imageMaxBytes).toBe(12345)
  } else {
    expect(models[0].imageMaxBytes).toBe(12345)
  }
  expect(models[0].contextWindow).toBe(256000)
  imageChoice(render(), 1).props.onChange(true)
  expect(models[0][inputField]).toEqual(['text', 'image'])
  // Native alpha.3 drag handles are available when the row is collapsed.
  find(render(), 'modelAdvanced 1').props.onClick({ currentTarget: { focus() {} } })
  const draggable = () => flatten(render()).filter(node => node.props?.draggable === true)
  expect(draggable()).toHaveLength(2)
  draggable()[0].props.onDragStart({ dataTransfer: { setData() {} } })
  draggable()[1].props.onDrop({ preventDefault() {}, clientY: 15, currentTarget: { getBoundingClientRect: () => ({ top: 0, height: 20 }) } })
  expect(models.map(model => model.id)).toEqual(['other', 'model'])
  find(render(), 'modelAdvanced 2').props.onClick({ currentTarget: { focus() {} } })
  tree = render()
  expect(find(tree, 'contextWindow 1')).toBeUndefined()
  expect(find(tree, 'contextWindow 2').props.value).toBe('256K')
  expect(find(tree, 'modelId 1')).toBeUndefined()
  expect(flatten(tree).some(node => node.props.children === 'other')).toBe(true)
  expect(find(tree, 'modelId 2').props.value).toBe('model')
  find(tree, 'contextWindow 2').props.onChange({ target: { value: '512K' } })
  expect(models[0].contextWindow).toBe(64000)
  expect(models[1].contextWindow).toBe(512000)
  expect(models[1][inputField]).toEqual(['text', 'image'])
  if (editorName === 'ModelListEditor') {
    find(render(), 'high modelReasoningValue').props.onChange({ target: { value: 'ultra' } })
    expect(models[1].reasoningEfforts).toEqual({ high: 'ultra' })
    expect(models[1].contextWindow).toBe(512000)
    flatten(find(render(), 'modelReasoning 2')).find(node => node.type === 'switch').props.onChange(false)
    expect(models[1]).not.toHaveProperty('reasoningEfforts')
  }
  find(render(), 'removeModel 2').props.onClick()
  expect(models.map(model => model.id)).toEqual(['other'])
  expect(find(render(), 'modelSearch')).toBeUndefined()
  const buttons = flatten(render()).filter(node => node.type === 'button' && flatten(node).some(child => Array.isArray(child.props?.children) && child.props.children.includes('addModel')))
  expect(buttons).toHaveLength(1)
  buttons[0].props.onClick()
  expect(models.at(-1)).toEqual({ id: '' })
})

it.each(['loading', 'missing-key', 'ready', 'error'])('onboarding handles %s without an undefined readiness state', async status => {
  // The Desktop build embeds the Models section without registering the web
  // onboarding dialogs, so exercise the owned component source directly.
  const { DeepSeekOnboardingDialog: dialog } = await import(
    /* @vite-ignore */ '../packages/dsh-client-ui-source/ui-settings-models/src/client/DeepSeekOnboardingDialog.tsx'
  )
  const effects = []
  sourceMocks.state.effects = effects
  sourceMocks.state.useState = initial => [initial, () => {}]
  sourceMocks.jsx = (type, props) => ({ type, props })
  const row = { entry: { provider: 'deepseek-official', settingsNs: 'llm-deepseek', settingsPath: [], active: true }, apiKeyEnv: 'TEST_ONLY', credential: { configured: status === 'ready', writable: true } }
  const state = { status: status === 'error' ? 'error' : status === 'loading' ? 'loading' : 'ready', rows: status === 'loading' ? [] : [row], namespaces: new Map([['llm-deepseek', {}]]), credentialError: null, writable: true }
  let completed = 0
  const result = dialog({ useAutomatic: () => true, explicit: false, useModels: fn => fn(state), complete: () => completed++, controller: { load() {} }, t: key => key, renderSlot: (_name, _props, options) => options.fallback })
  effects.forEach(fn => fn())
  expect(result === null).toBe(status !== 'missing-key')
  expect(completed).toBe(['ready', 'error'].includes(status) ? 1 : 0)
})

it.each(['input', 'inputModalities'])('native %s controls inherit fallback and retain at least one modality', async field => {
  const render = await mountComponent('ModelInputTypes')
  let model = { id: 'model' }
  const props = { field, position: 1, fallback: ['text', 'image'], t: key => key, onChange: next => { model = next } }
  const tree = () => render({ ...props, model })
  expect(find(tree(), 'modelInputImage').props.checked).toBe(true)
  find(tree(), 'modelInputImage').props.onChange(false)
  expect(model[field]).toEqual(['text'])
  expect(find(tree(), 'modelInputText').props.disabled).toBe(true)
  expect(find(tree(), 'modelInputImage').props.disabled).toBe(false)
  find(tree(), 'modelInputImage').props.onChange(true)
  expect(model[field]).toEqual(['text', 'image'])
  const disabled = render({ ...props, model, disabled: true })
  expect(find(disabled, 'modelInputText').props.disabled).toBe(true)
  expect(find(disabled, 'modelInputImage').props.disabled).toBe(true)
})

it('keeps inherited image inputs read-only while the provider catalog is loading', async () => {
  const render = await mountComponent('ModelListEditor')
  const props = { models: [{ id: 'model' }], catalogProvider: 'provider', defaultInput: ['text', 'image'], probe: { settingsNs: 'llm-pi-ai' }, operations: {}, t: key => key, onChange() {}, onBusyChange() {} }
  find(render(props), 'modelAdvanced 1').props.onClick({ currentTarget: { focus() {} } })
  const inputs = find(render(props), 'modelInputTypes 1')
  expect(find(inputs, 'modelInputImage').props.checked).toBe(true)
  expect(find(inputs, 'modelInputImage').props.disabled).toBe(true)
  expect(find(inputs, 'modelInputText').props.disabled).toBe(true)
})

it('searches and toggles only visible fetched candidates before adopting their native declarations', async () => {
  const renderComponent = await mountComponent('ModelListEditor')
  let models = []
  const candidates = [
    { id: 'alpha', name: 'First Model', inputModalities: ['text', 'image'], contextWindow: 128000 },
    { id: 'beta', name: 'Second Model', inputModalities: ['text'] },
    { id: 'gamma', name: 'Third Model', inputModalities: ['text'] }
  ]
  const props = { probe: { settingsNs: 'llm-pi-ai', provider: 'provider' }, operations: { discoverModels: async () => ({ kind: 'found', models: candidates }) }, t: key => key, onChange: next => { models = next }, onBusyChange() {} }
  const render = () => renderComponent({ ...props, models })
  expect(find(render(), 'fetchSearch')).toBeUndefined()
  button(render(), 'fetchModels').props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  expect(flatten(render()).filter(node => node.type === 'input' && node.props.type === 'checkbox')).toHaveLength(3)
  button(render(), 'fetchDeselectAll').props.onClick()
  find(render(), 'fetchSearch').props.onChange({ target: { value: 'FIRST' } })
  const visible = flatten(render()).filter(node => node.type === 'input' && node.props.type === 'checkbox')
  expect(visible).toHaveLength(1)
  expect(visible[0].props.checked).toBe(false)
  button(render(), 'fetchSelectAll').props.onClick()
  expect(button(render(), 'fetchDeselectAll')).toBeDefined()
  find(render(), 'fetchSearch').props.onChange({ target: { value: '' } })
  expect(flatten(render()).filter(node => node.type === 'input' && node.props.type === 'checkbox').map(node => node.props.checked)).toEqual([true, false, false])
  button(render(), 'fetchAdopt').props.onClick()
  expect(models).toEqual([{ id: 'alpha', name: 'First Model', contextWindow: 128000, input: ['text', 'image'] }])
  expect(find(render(), 'fetchSearch')).toBeUndefined()
})

it('renders one native add action in the custom provider card and retains its manual model entry', async () => {
  const renderComponent = await mountComponent('CustomProviderCard')
  let closed = 0
  const props = { revision: 1, taken: [], protocols: ['openai-completions'], reasoningLevels: ['off', 'low', 'high'], operations: {}, t: key => key, onClose: () => closed++ }
  const render = () => renderComponent(props)
  expect(flatten(render()).filter(node => node.type === 'button' && text(node) === 'addModel')).toHaveLength(1)
  button(render(), 'addModel').props.onClick()
  expect(find(render(), 'modelId 1').props.value).toBe('')
  find(render(), 'modelId 1').props.onChange({ target: { value: 'manual-model' } })
  expect(find(render(), 'modelId 1').props.value).toBe('manual-model')
  expect(flatten(render()).filter(node => node.type === 'button' && text(node) === 'addModel')).toHaveLength(1)
  button(render(), 'create').props.onClick()
  expect(find(render(), 'customRoute').props['aria-invalid']).toBe(true)
  expect(closed).toBe(0)
  button(render(), 'cancel').props.onClick()
  expect(closed).toBe(1)
})
