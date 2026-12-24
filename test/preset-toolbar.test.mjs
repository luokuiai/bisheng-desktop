import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { expect, it, vi } from 'vitest'

const source = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-agent-preset/lib/client.js', 'utf8')

let hooks
let jsxImpl
const jsxRuntime = {
  Fragment: Symbol.for('react.fragment'),
  jsx: (type, props) => jsxImpl(type, props),
  jsxs: (type, props) => jsxImpl(type, props)
}
const react = {
  useState: (...args) => hooks.useState(...args),
  useRef: (...args) => hooks.useRef(...args),
  useEffect: (...args) => hooks.useEffect(...args),
  useLayoutEffect: (...args) => hooks.useLayoutEffect(...args),
  useMemo: fn => fn(),
  useCallback: fn => fn,
  useId: () => 'id'
}
const primitives = {
  Button: () => {},
  Modal: () => {},
  Tag: () => {},
  Tooltip: ({ children }) => children,
  IconArchiveOutlineRegular: () => null,
  IconBrowseOutlineRegular: () => null,
  IconPlusOutlineRegular: () => null,
  IconCloseOutlineRegular: () => null,
  IconListPenOutlineRegular: () => null,
  MarkdownText: () => null,
  SegmentedTabs: () => null
}
const modules = {
  react,
  'react/jsx-runtime': jsxRuntime,
  '@deepseek-ai/dsh-client-ui-primitives/client': primitives,
  '@deepseek-ai/dsh-client-store': { createSnapshotStore: initial => ({ getSnapshot: () => initial, subscribe: () => () => {}, set() {} }) }
}
let loaded
const loader = { load({ factory }) { loaded = factory(id => modules[id]) } }
vm.runInNewContext(source.replace(
  'return module.exports}})',
  'return Object.assign({}, module.exports, { AgentPresetSection, PresetButton })}})'
), { window: { __ModuleLoader__: loader }, document: undefined })
const { AgentPresetSection, PresetButton } = loaded

const textOf = node => typeof node === 'string'
  ? node
  : Array.isArray(node)
    ? node.map(textOf).join('')
    : node && typeof node === 'object' && node.props
      ? textOf(node.props.children)
      : ''

it.each([['en', false], ['zh', false], ['en', true], ['zh', true]])('offers preset search and local import without an external action in %s with BoardUI enabled=%s', (lang, board) => {
  const Button = () => {}
  const BoardButton = () => {}
  const Input = () => {}
  const open = vi.fn()
  const setSearch = vi.fn()
  let stateIndex = 0
  hooks = {
    useState: initial => [initial, stateIndex++ === 0 ? setSearch : () => {}],
    useRef: current => ({ current }),
    useEffect() {},
    useLayoutEffect() {}
  }
  primitives.Button = Button
  jsxImpl = (type, props) => type === PresetButton ? PresetButton(props) : { type, props }
  const tree = AgentPresetSection({ useAgentPresetSection: fn => fn({ rows: [], view: null, error: null }), useDeveloperTools: fn => fn(false), t: key => key,
    controls: board ? { Button: BoardButton, Input } : undefined })
  const nodes = []
  function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node || typeof node !== 'object') return
    nodes.push(node); walk(node.props?.children)
  }
  walk(tree)
  const heading = nodes.find(n => n.props?.['data-dsh-preset-heading'] === '')
  const actions = nodes.find(node => node.props?.['data-dsh-preset-actions'] === '')
  expect(heading.props.children).toEqual([expect.objectContaining({ type: 'h2' }), actions])
  const importButton = actions.props.children
  expect(importButton.type).toBe(board ? BoardButton : Button)
  expect(importButton.props.variant).toBe(board ? 'secondary' : 'outline')
  expect(textOf(importButton.props.children)).toBe('desktopImport')
  const input = nodes.find(n => n.props?.type === 'file')
  const click = vi.fn(); input.props.ref.current = { click }
  importButton.props.onClick()
  expect(click).toHaveBeenCalledOnce()
  expect(open).not.toHaveBeenCalled()
  const search = nodes.find(node => node.props?.type === 'search')
  expect(search.type).toBe(board ? Input : 'input')
  search.props.onChange(board ? 'test' : { currentTarget: { value: 'test' }, target: { value: 'test' } })
  expect(setSearch).toHaveBeenCalledWith('test')
})
