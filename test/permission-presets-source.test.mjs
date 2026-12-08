// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PermissionRow } from '../packages/dsh-client-ui-source/ui-permission-presets/src/client/PermissionRow'
import { en } from '../packages/dsh-client-ui-source/ui-permission-presets/src/client/locales'
import { daisySettingsControls } from '../packages/dsh-desktop-client-ui/workspace/settings-controls'

const h = React.createElement
vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  IconChevronDownOutlineRegular: () => null,
  Menu: ({ open, anchor, items, onSelect }) => h(React.Fragment, null, anchor,
    open && items.map(item => h('button', { key: item.id, onClick: () => onSelect(item.id) }, item.label))),
  RiskConfirmation: props => props.open && h('div', { role: 'dialog' },
    h('input', { type: 'checkbox', checked: props.acknowledged, onChange: event => props.onAcknowledgedChange(event.target.checked) }),
    h('button', { onClick: props.onCancel }, props.cancelLabel),
    h('button', { disabled: props.disabled || !props.acknowledged, onClick: props.onConfirm }, props.confirmLabel)),
}))

let container, root, snapshot, select, load
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  select = vi.fn().mockResolvedValue(undefined)
  load = vi.fn().mockResolvedValue(undefined)
  snapshot = { status: 'ready', writable: true, currentValue: 'read-only', error: null,
    options: [{ id: 'read-only', label: 'Read Only' }, { id: 'workspace-write', label: 'Workspace Write' },
      { id: 'danger-full-access', label: 'Full access' }] }
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})
async function render(controls = { Select: daisySettingsControls.WorkStepsSelect }) {
  await act(async () => root.render(h(PermissionRow, { load, select, controls,
    usePermission: selector => selector(snapshot), t: key => en[key] ?? key })))
}
async function choose(value) {
  const input = container.querySelector('select')
  await act(async () => { input.value = value; input.dispatchEvent(new Event('change', { bubbles: true })) })
}
const button = text => [...container.querySelectorAll('button')].find(node => node.textContent === text)

it('loads once and sends only a changed advertised ordinary preset to the owner', async () => {
  await render()
  await choose('read-only')
  expect(select).not.toHaveBeenCalled()
  await choose('workspace-write')
  expect(select).toHaveBeenCalledExactlyOnceWith('workspace-write')
  expect(load).toHaveBeenCalledOnce()
})
it('gates full access, supports cancel, and persists only after acknowledgement', async () => {
  await render()
  await choose('danger-full-access')
  expect(button('Enable Full access').disabled).toBe(true)
  expect(select).not.toHaveBeenCalled()
  await act(async () => button('Cancel').click())
  expect(container.querySelector('[role=dialog]')).toBeNull()
  expect(select).not.toHaveBeenCalled()
  await choose('danger-full-access')
  await act(async () => container.querySelector('input[type=checkbox]').click())
  await act(async () => button('Enable Full access').click())
  expect(select).toHaveBeenCalledExactlyOnceWith('danger-full-access')
})
it('dismisses a pending risk gate when write access is withdrawn', async () => {
  await render()
  await choose('danger-full-access')
  snapshot = { ...snapshot, writable: false }
  await render()
  expect(container.querySelector('[role=dialog]')).toBeNull()
  expect(container.querySelector('select').disabled).toBe(true)
  expect(select).not.toHaveBeenCalled()
})
it('preserves the native-menu fallback and ordinary selection callback', async () => {
  await render(undefined)
  // Explicit empty controls select the upstream primitive path.
  await render({})
  await act(async () => container.querySelector('button[aria-haspopup=menu]').click())
  await act(async () => button('Workspace Write').click())
  expect(select).toHaveBeenCalledExactlyOnceWith('workspace-write')
})
it('hides unavailable settings and shows Host errors without enabling writes', async () => {
  snapshot = { ...snapshot, status: 'unavailable' }
  await render()
  expect(container.textContent).toBe('')
  snapshot = { ...snapshot, status: 'ready', writable: false, error: 'Host unavailable' }
  await render()
  expect(container.querySelector('[role=alert]').textContent).toBe('Host unavailable')
  expect(container.querySelector('select').disabled).toBe(true)
})
