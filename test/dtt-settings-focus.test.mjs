// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createWorkspaceChrome } from '../packages/dtt-desktop-ui/workspace/static/workspace-chrome.js'

let root, settings, pane, search
const dialog = (name) => {
  const el = document.createElement('div')
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.dataset.shortcutModal = name
  el.tabIndex = -1
  el.innerHTML = '<input type="search"><button>Close</button>'
  return document.body.appendChild(el)
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  document.body.innerHTML = `
    <div data-rightbar-col>
      <section data-dockkit-content tabindex="-1">
        <aside data-files-navigator><input type="search" data-files-search></aside>
      </section>
    </div>`
  search = document.querySelector('[data-files-search]')
  pane = document.querySelector('[data-dockkit-content]')
  root = createRoot(document.body.appendChild(document.createElement('div')))
  const state = { mode: 'work', nativeWork: true }
  const navigation = { snapshot: () => state, navigate: vi.fn() }
  await act(async () => root.render(React.createElement(createWorkspaceChrome(React), {
    path: '/chat', navigation, t: key => key
  })))
  settings = dialog('settings')
})

afterEach(async () => {
  if (root) await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

it('keeps the active settings field when Files opens its pane and then focuses search', () => {
  const field = settings.querySelector('input')
  field.focus()
  pane.focus()
  expect(document.activeElement).toBe(field)
  search.focus()
  expect(document.activeElement).toBe(field)
  settings.remove()
  search.focus()
  expect(document.activeElement).toBe(search)
})

it('protects the foreground shortcuts dialog without taking focus from a nested control or popup', () => {
  const shortcuts = dialog('shortcuts')
  const recording = shortcuts.querySelector('button')
  recording.focus()
  search.focus()
  expect(document.activeElement).toBe(recording)
  const menu = document.body.appendChild(document.createElement('div'))
  menu.setAttribute('role', 'menu')
  const item = menu.appendChild(document.createElement('button'))
  item.focus()
  expect(document.activeElement).toBe(item)
  search.focus()
  expect(document.activeElement).toBe(item)
  menu.remove()
  search.focus()
  expect(document.activeElement).toBe(shortcuts)
  shortcuts.remove()
  search.focus()
  expect(document.activeElement).toBe(settings)
})

it('uses the visible settings layer when a closing shortcut dialog is hidden', () => {
  const shortcuts = dialog('shortcuts')
  shortcuts.setAttribute('aria-hidden', 'true')
  settings.focus()
  search.focus()
  expect(document.activeElement).toBe(settings)
  const otherField = document.body.appendChild(document.createElement('input'))
  otherField.focus()
  expect(document.activeElement).toBe(otherField)
})

it('leaves unrelated overlays, hidden settings and files after unmount alone', async () => {
  const other = dialog('confirm')
  other.focus()
  search.focus()
  expect(document.activeElement).toBe(search)
  other.remove()
  settings.hidden = true
  pane.focus()
  expect(document.activeElement).toBe(pane)
  settings.hidden = false
  settings.focus()
  await act(async () => root.unmount())
  root = undefined
  search.focus()
  expect(document.activeElement).toBe(search)
})

function openFromMenu(className = 'dshAccountMenu') {
  document.body.insertAdjacentHTML('beforeend', `
    <div data-dsh-account-launcher><button class="dshAccountTrigger">Account</button></div>
    <div class="${className}"><button role="menuitem">Settings</button></div>`)
  const item = document.querySelector('[role="menuitem"]')
  item.focus()
  settings.querySelector('input').focus()
  item.parentElement.remove()
  return document.querySelector('.dshAccountTrigger')
}

function detachSettings() {
  // Chromium blurs a focused descendant during removal. jsdom only resets activeElement.
  document.activeElement.blur()
  settings.remove()
}

it('returns to the account trigger after the invoking menu item disappears, including nested settings', async () => {
  const trigger = openFromMenu()
  const shortcuts = dialog('shortcuts')
  shortcuts.focus()
  settings.querySelector('button').focus()
  shortcuts.remove()
  detachSettings()
  await Promise.resolve()
  expect(document.activeElement).toBe(trigger)
})

it('leaves focus alone while settings remain open or another control takes focus during close', async () => {
  openFromMenu()
  document.activeElement.blur()
  await Promise.resolve()
  expect(document.activeElement).toBe(document.body)
  settings.focus()
  detachSettings()
  search.focus()
  await Promise.resolve()
  expect(document.activeElement).toBe(search)
})

it.each(['other menu', 'other dialog', 'hidden trigger', 'unmounted extension'])(
  'skips account focus restoration for %s', async scenario => {
    const trigger = openFromMenu(scenario === 'other menu' ? 'otherMenu' : undefined)
    if (scenario === 'hidden trigger') trigger.parentElement.hidden = true
    if (scenario === 'other dialog') dialog('confirm')
    if (scenario === 'unmounted extension') {
      await act(async () => root.unmount())
      root = undefined
    }
    detachSettings()
    await Promise.resolve()
    expect(document.activeElement).toBe(document.body)
  })
