// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { AgentPresetSection } from '../packages/dsh-client-ui-source/ui-agent-preset/src/client/AgentPresetSection'
import { en, zh } from '../packages/dsh-client-ui-source/ui-agent-preset/src/client/locales'

vi.mock('@deepseek-ai/dsh-client-store', () => ({ createSnapshotStore: vi.fn() }))

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => new Proxy({
  Button: ({ children, icon, variant, size, ...props }) => React.createElement('button', props, icon, children),
  Tooltip: ({ children }) => children,
  Tag: ({ children }) => React.createElement('span', null, children),
  Modal: () => null,
}, { has: () => true, get: (target, key) => key === 'then' ? undefined : target[key] ?? (() => null) }))

let root
afterEach(async () => {
  if (root) await act(() => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function change(input, value) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

it.each([['en', false], ['zh', false], ['en', true], ['zh', true]])('offers local import and working preset search in %s with Desktop controls=%s', async (lang, board) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const dictionary = lang === 'zh' ? zh : en
  const t = (key, args = {}) => dictionary[key].replace(/\{(\w+)\}/g, (_, name) => String(args[name]))
  const BoardButton = ({ children, variant, size, ...props }) => React.createElement('button', { ...props, 'data-board': true }, children)
  const Input = ({ onChange, ...props }) => React.createElement('input', { ...props, onChange: event => onChange(event.currentTarget.value) })
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  const state = { rows: [{ id: 'standard', isDefault: true }, { id: 'custom', name: 'Writer preset', isDefault: false }], view: null, error: null, saving: false }
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(() => root.render(React.createElement(AgentPresetSection, {
    useAgentPresetSection: fn => fn(state), useDeveloperTools: fn => fn(false), t,
    load: vi.fn(async () => {}), closeView: vi.fn(), close: vi.fn(),
    controls: board ? { Button: BoardButton, Input } : undefined,
  })))
  const actions = host.querySelector('[data-dsh-preset-actions]')
  expect(host.querySelector('[data-dsh-preset-heading]').children[1]).toBe(actions)
  const importButton = actions.querySelector('button')
  expect(importButton.textContent).toBe(dictionary.desktopImport)
  expect(importButton.hasAttribute('data-board')).toBe(board)
  const fileInput = host.querySelector('input[type=file]')
  const click = vi.spyOn(fileInput, 'click').mockImplementation(() => {})
  await act(() => importButton.click())
  expect(click).toHaveBeenCalledOnce()
  expect(open).not.toHaveBeenCalled()
  expect(host.querySelectorAll('[data-agent-preset-id]')).toHaveLength(2)
  const search = host.querySelector('input[type=search]')
  await act(() => change(search, 'writer'))
  expect(search.value).toBe('writer')
  expect([...host.querySelectorAll('[data-agent-preset-id]')].map(node => node.dataset.agentPresetId)).toEqual(['custom'])
  await act(() => change(search, 'no matching preset'))
  expect(host.querySelectorAll('[data-agent-preset-id]')).toHaveLength(0)
  await act(() => change(search, ''))
  expect(host.querySelectorAll('[data-agent-preset-id]')).toHaveLength(2)
})
