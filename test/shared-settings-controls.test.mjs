// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { settingsControls } from '../packages/dsh-desktop-client-ui/workspace/settings-controls'

let container, root
const render = (Component, props, children) => act(() => root.render(React.createElement(Component, props, children)))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

it('commits switch values through the owner and respects disabled state', async () => {
  const onChange = vi.fn()
  const props = { label: 'Show code work view', checked: false, onChange }
  await render(settingsControls.Switch, props)
  const control = container.querySelector('input[role=switch]')
  await act(() => control.click())
  expect(onChange).toHaveBeenCalledExactlyOnceWith(true)
  expect(control.checked).toBe(false)
  await render(settingsControls.Switch, { ...props, checked: true, disabled: true })
  await act(() => control.click())
  expect(control.checked).toBe(true)
  expect(onChange).toHaveBeenCalledTimes(1)
})

it('keeps the work steps value controlled and renders a placeholder for an obsolete setting', async () => {
  const onChange = vi.fn()
  const props = { label: 'Work details', value: 'obsolete', placeholder: 'Choose', onChange,
    options: [{ id: 'auto', label: 'Automatic' }, { id: 'show', label: 'Always' }] }
  await render(settingsControls.WorkStepsSelect, props)
  const select = container.querySelector('select')
  expect(select.selectedOptions[0].text).toBe('Choose')
  select.value = 'show'
  await act(() => select.dispatchEvent(new Event('change', { bubbles: true })))
  expect(onChange).toHaveBeenCalledExactlyOnceWith('show')
  expect(select.value).toBe('')
  await render(settingsControls.WorkStepsSelect, { ...props, value: 'show', disabled: true })
  expect(select.value).toBe('show')
  expect(select.disabled).toBe(true)
})

it('leaves Escape to the open picker and lets the settings dialog handle it when closed', async () => {
  await render(settingsControls.WorkStepsSelect, { label: 'Work details', options: [], onChange: vi.fn() })
  const select = container.querySelector('select')
  const matches = vi.spyOn(select, 'matches').mockImplementation(selector => selector === ':open')
  const onEscape = vi.fn()
  const pressEscape = () => select.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  document.addEventListener('keydown', onEscape)
  try {
    expect(pressEscape()).toBe(true)
    expect(onEscape).not.toHaveBeenCalled()
    matches.mockReturnValue(false)
    pressEscape()
    expect(onEscape).toHaveBeenCalledTimes(1)
  } finally {
    document.removeEventListener('keydown', onEscape)
  }
})

it('forwards the shortcut button ref and disables native activation', async () => {
  const onClick = vi.fn()
  const ref = React.createRef()
  const props = { ref, onClick, 'aria-keyshortcuts': 'Control+Slash' }
  await render(settingsControls.ShortcutButton, props, 'Edit shortcuts')
  const button = ref.current
  expect(button).toBe(container.querySelector('button'))
  expect(button.type).toBe('button')
  expect(button.getAttribute('aria-keyshortcuts')).toBe('Control+Slash')
  await act(() => button.click())
  await render(settingsControls.ShortcutButton, { ...props, disabled: true }, 'Edit shortcuts')
  await act(() => button.click())
  expect(onClick).toHaveBeenCalledTimes(1)
})

it('accepts composing search text while preserving the caret and other settings input types', async () => {
  const onChange = vi.fn()
  const props = { type: 'search', placeholder: 'Search presets', 'aria-label': 'Search presets' }
  function Owner() {
    const [value, setValue] = React.useState('first')
    return React.createElement(settingsControls.Input, { ...props, value, onChange: next => {
      onChange(next)
      setValue(next)
    } })
  }
  await render(Owner)
  const input = container.querySelector('input[type=search]')
  input.focus()
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  nativeValue.call(input, '预设')
  input.setSelectionRange(1, 1)
  await act(() => input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true })))
  expect(onChange).toHaveBeenCalledExactlyOnceWith('预设')
  expect(input.value).toBe('预设')
  expect(input.selectionStart).toBe(1)
  await render(settingsControls.Input, { ...props, value: '', type: 'url', autoComplete: 'off' })
  expect(container.querySelector('[data-dsh-daisyui]')).toBeNull()
  expect(container.querySelector('.dshSharedWorkspaceUi')).toBeNull()
  expect(container.querySelector('input[type=url]').autocomplete).toBe('off')
})
