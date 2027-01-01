// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { SettingsAppearance } from '../packages/dtt-desktop-ui/workspace/components/application/desktop-settings/settings-appearance'

vi.mock('@luokui/ui/components/base/select/select.tsx', () => ({
  Select: ({ selectedKey, onSelectionChange, 'aria-label': label }) =>
    React.createElement('button', { 'aria-label': label, onClick: () => onSelectionChange('17') }, selectedKey),
  SelectItem: () => null
}))
vi.mock('../packages/dtt-desktop-ui/workspace/components/application/theme/custom-color-picker', () => ({
  AccentColorPickerWell: () => null
}))

let root
afterEach(async () => {
  await act(async () => root?.unmount())
  localStorage.removeItem('luokui-ai:theme-preference')
  localStorage.removeItem('luokui-ai:font-sizes')
  vi.unstubAllGlobals()
})

it('takes the desktop theme and font sizes from the host and requests durable changes', async () => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.setItem('luokui-ai:theme-preference', 'dark')
  localStorage.setItem('luokui-ai:font-sizes', JSON.stringify({ text: '12' }))
  const host = document.createElement('main')
  root = createRoot(host)
  const requests = []
  window.addEventListener('dsh-desktop:set-theme', event => requests.push(event.detail), { once: true })
  window.addEventListener('dsh-desktop:set-font-size', event => requests.push(event.detail), { once: true })
  const theme = { preference: 'light', fontSizes: { text: 16, code: 13, terminal: 15 } }
  await act(async () => root.render(React.createElement(SettingsAppearance, { theme })))
  const find = label => [...host.querySelectorAll('button')].find(button => button.textContent === label)
  expect(find('浅色').getAttribute('aria-pressed')).toBe('true')
  const size = host.querySelector('[aria-label="字号大小"]')
  expect(size.textContent).toBe('16')
  await act(async () => { find('跟随系统').click(); size.click() })
  expect(requests).toEqual([{ mode: 'system' }, { role: 'text', px: 17 }])
  expect(localStorage.getItem('luokui-ai:theme-preference')).toBe('dark')
  expect(JSON.parse(localStorage.getItem('luokui-ai:font-sizes'))).toEqual({ text: '12' })
})
