// @vitest-environment jsdom
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import vm from 'node:vm'
import React, { act, forwardRef } from 'react'
import * as ReactDOM from 'react-dom'
import { createRoot } from 'react-dom/client'
import * as jsxRuntime from 'react/jsx-runtime'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'

const harnessRequire = createRequire(import.meta.url)
const workspace = resolve('packages/dtt-desktop-ui/workspace')
const { createElement: element } = React
let managerPage, idleInstall, settingsControls, container, root
globalThis.IS_REACT_ACT_ENVIRONMENT = true

beforeAll(async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    '-e',
    `const { buildSync } = require('esbuild')
    const workspace = process.argv[1]
    process.stdout.write(buildSync({
      entryPoints: [require('node:path').join(workspace, 'settings-controls.tsx')],
      alias: { '@': workspace }, bundle: true, platform: 'node', format: 'cjs',
      jsx: 'automatic', packages: 'bundle',
      external: ['react', 'react-dom', 'react/*', 'react-dom/*'], write: false
    }).outputFiles[0].text)`,
    workspace
  ])
  const module = { exports: {} }
  vm.runInThisContext(`(function (module, require) {${stdout}\n})`)(module, harnessRequire)
  settingsControls = module.exports.settingsControls

  const location = harnessRequire.resolve('@deepseek-ai/dsh-client-ui-plugin-manager/package.json')
  const source = await readFile(location.replace('package.json', 'lib/client.js'), 'utf8')
  const span = ({ children }) => element('span', null, children)
  const iconNames = [...new Set(source.match(/\b(?:Icon|PluginArtwork)[A-Z]\w*/g) ?? [])]
  const primitives = {
    ...Object.fromEntries(iconNames.map(name => [name, span])),
    Button: forwardRef(({ variant, size, icon, children, ...props }, ref) =>
      element('button', { ...props, ref }, icon, children)),
    Switch: ({ checked, disabled, label, title, onChange }) =>
      element('button', { role: 'switch', 'aria-checked': checked, 'aria-label': label, disabled, title,
        onClick: () => onChange(!checked) }),
    Menu: ({ anchor, open, children }) => element(React.Fragment, null, anchor, open ? element('div', { role: 'menu' }, children) : null),
    MenuItemButton: ({ children, onSelect }) => element('button', { role: 'menuitem', onClick: onSelect }, children),
    Modal: ({ open, children }) => open ? children : null,
    Tooltip: ({ children }) => children,
    StateDot: span,
    DetailDocument: span,
    Tag: span,
    SegmentedTabs: () => null,
    Toast: () => null,
    TerminalBlock: () => null,
    Checkbox: () => null,
    Input: span,
    pointerModality: () => false,
    useAnchoredPosition: () => null,
    useDetailDocumentLabels: () => ({}),
    detailDocumentState: () => ({}),
    useDismissOnOutsidePointer() {}
  }
  const modules = {
    react: React, 'react/jsx-runtime': jsxRuntime, 'react-dom': ReactDOM,
    '@deepseek-ai/dsh-client-ui-primitives': primitives,
    '@deepseek-ai/dsh-client-ui-primitives/client': primitives,
    '@deepseek-ai/dsh-client-ui-slots': { resolveSlotLabel: value => value },
    '@deepseek-ai/dsh-client-ui-slots/client': { resolveSlotLabel: value => value },
    '@deepseek-ai/dsh-client-store': {}
  }
  const previousLoader = window.__ModuleLoader__
  window.__ModuleLoader__ = { load({ factory }) { ({ managerPage, idleInstall } = factory(id => modules[id])) } }
  try {
    vm.runInThisContext(source.replace(
      'return module.exports}})',
      'return Object.assign({}, module.exports, { managerPage: PluginManagerWithControls, idleInstall: IDLE_INSTALL })}})'
    ))
  } finally {
    if (previousLoader === undefined) delete window.__ModuleLoader__
    else window.__ModuleLoader__ = previousLoader
  }
})

beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

const experimental = '@deepseek-ai/dsh-experimental-agent-team-profile'
const optional = '@deepseek-ai/dsh-experimental-inspector-profile'

function managerFixture(board) {
  const install = vi.fn(), refresh = vi.fn(), setEnabled = vi.fn()
  const state = {
    status: 'ready', refreshStatus: 'idle', busy: [], notice: null, highlight: null, confirm: null, update: null,
    install: idleInstall, versions: {},
    packages: [
      { name: experimental, official: true, enabled: false, availability: 'present', rows: [] },
      { name: optional, official: true, enabled: true, availability: 'present', rows: [] }
    ]
  }
  let view = { kind: 'list' }
  function render() {
    return act(async () => root.render(element(managerPage, {
      t: (key, values) => values?.name ? `${key} ${values.name}` : key, ensure() {}, resolveText: text => text,
      renderSlot: (name, props, options) => name === 'plugins.controls' ? board ? props.render(settingsControls) : options.fallback : null,
      useConfigurations: select => select({}), usePluginManager: select => select(state),
      useConfigLedger: select => select({ items: [], rows: new Set(), bundles: new Set(), sections: [] }),
      useStore: select => select({ view, tab: 'installed' }), usePluginTabs: select => select([]),
      actions: { setView: next => { view = next }, setTab() {} },
      useDocumentPortal: () => ({ children }) => children,
      useBundleDetails: select => select({ status: 'idle', data: null }),
      useLocale: select => select('en'),
      createHeaderRef: () => () => {},
      clearHighlight() {},
      configForm: {},
      useClientSync: select => select({ syncing: false, failures: [] }),
      setRowEnabled() {}, retryClient() {}, installFrom() {}, openGitUpdate() {}, dismissNotice() {},
      loadBundleDetails() {}, loadDetail() {}, retryDetail() {}, detailImage: undefined,
      renderFactorySlot: () => null,
      openInstall: install, refresh, setEnabled
    })))
  }
  return { state, render, install, refresh, setEnabled, openPackage: name => { view = { kind: 'package', name } } }
}

const labelled = label => container.querySelector(`[aria-label="${label}"]`)
const button = label => [...container.querySelectorAll('button')].find(node => node.textContent.trim() === label)
const toggle = (id = experimental) => container.querySelector(`[data-plugin-package="${id}"] [role="switch"]`)

it('keeps the installed list from shrinking the sticky plugin toolbar', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  document.body.dataset.dshWorkspaceScene = 'workspace'
  try {
    style.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
    const page = managerFixture(false)
    page.state.packages.push(...Array.from({ length: 40 }, (_, i) => ({
      name: `@fixture/installed-${i}`, installed: true, enabled: true, availability: 'profile', rows: []
    })))
    await page.render()
    const panel = container.querySelector('[data-plugin-panel]')
    const heading = panel.querySelector(':scope > header') ?? panel.firstElementChild
    expect(getComputedStyle(heading).position).toBe('sticky')
    for (const child of panel.children) expect(getComputedStyle(child).flexShrink).toBe('0')
    expect(container.querySelectorAll('[data-plugin-package]').length).toBeGreaterThanOrEqual(40)
    await act(async () => button('addPlugin').click())
    labelled('refresh').click()
    expect(page.install).toHaveBeenCalledOnce()
    expect(page.refresh).toHaveBeenCalledOnce()
  } finally {
    style.remove()
    delete document.body.dataset.dshWorkspaceScene
  }
})

it('uses Board UI for the plugin list actions and keeps the add menu reachable by keyboard', async () => {
  const page = managerFixture(true)
  await page.render()
  const add = button('addPlugin')
  const more = labelled('chooseAddMethod')
  const refresh = labelled('refresh')
  expect(add.classList.contains('bg-button-primary')).toBe(true)
  expect(more.classList.contains('bg-button-primary')).toBe(true)
  expect(refresh.classList.contains('border-border-button-default')).toBe(true)
  expect(button('moreAction').classList.contains('bg-button-ghost-background')).toBe(true)
  await act(async () => add.click())
  refresh.click()
  expect(page.install).toHaveBeenCalledOnce()
  expect(page.refresh).toHaveBeenCalledOnce()
  await act(async () => more.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })))
  expect(more.getAttribute('aria-expanded')).toBe('true')
  await act(async () => document.querySelector('[role="menuitem"]').click())
  expect(page.install).toHaveBeenCalledTimes(2)
  expect(more.getAttribute('aria-expanded')).toBe('false')
  page.state.refreshStatus = 'refreshing'
  await page.render()
  expect(refresh.disabled).toBe(true)
  expect(refresh.getAttribute('aria-busy')).toBe('true')
})

it('keeps plugin switches controlled and blocks interaction while busy or locked', async () => {
  const page = managerFixture(true)
  await page.render()
  let control = toggle()
  expect(control.closest('.dshSharedWorkspaceUi')).not.toBeNull()
  expect(control.checked).toBe(false)
  await act(async () => control.click())
  expect(page.setEnabled).toHaveBeenCalledWith(experimental, true)
  expect(control.checked).toBe(false)

  page.state.packages[0].enabled = true
  page.state.busy = [experimental]
  page.state.packages[1].readOnlyReason = 'management-required'
  await page.render()
  control = toggle()
  expect(control.checked).toBe(true)
  expect(control.disabled).toBe(true)
  control.click()
  expect(page.setEnabled).toHaveBeenCalledOnce()
  await act(async () => button('moreAction').click())
  await page.render()
  expect(toggle(optional).disabled).toBe(true)
  expect(toggle(optional).closest('[title]').title).toBe('reasonManagementRequired')
})

it('keeps the Board UI experimental-list back button at its own height on macOS', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const platform = document.documentElement.dataset.platform
  document.documentElement.dataset.platform = 'darwin'
  document.body.dataset.dshWorkspaceScene = 'workspace'
  container.classList.add('dshWorkContent')
  try {
    style.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    const page = managerFixture(true)
    await page.render()
    await act(async () => button('moreAction').click())
    await page.render()
    const back = container.querySelector('[data-plugin-more-head] [aria-label="backToList"]')
    expect(back).not.toBeNull()
    expect(back.closest('.dshSettingsControl').style.display).toBe('contents')
    expect(getComputedStyle(back).height).not.toBe('100%')
    await act(async () => back.click())
    await page.render()
    expect(button('addPlugin')).not.toBeUndefined()
    expect(container.querySelector('[data-plugin-more-head]')).toBeNull()
  } finally {
    style.remove()
    delete document.body.dataset.dshWorkspaceScene
    if (platform === undefined) delete document.documentElement.dataset.platform
    else document.documentElement.dataset.platform = platform
  }
})

it('keeps the visible detail switch clickable inside the draggable header', async () => {
  const page = managerFixture(true)
  const name = `enterprise:${'a'.repeat(64)}:${'b'.repeat(32)}`
  page.state.packages.push({ name, installed: true, removable: true, enabled: true, availability: 'profile', rows: [] })
  page.openPackage(name)
  await page.render()
  const control = container.querySelector('[data-plugin-detail] [role="switch"]')
  const label = control.closest('label')
  expect(label.closest('[data-window-drag]')).not.toBeNull()
  expect(label.hasAttribute('data-window-drag-recall')).toBe(true)
  expect(control.checked).toBe(true)
  await act(async () => control.click())
  expect(page.setEnabled).toHaveBeenNthCalledWith(1, name, false)
  expect(control.checked).toBe(true)

  page.state.packages[2].enabled = false
  await page.render()
  expect(control.checked).toBe(false)
  await act(async () => control.click())
  expect(page.setEnabled).toHaveBeenNthCalledWith(2, name, true)
})

it('places the detail back control beside the desktop collapse control', async () => {
  const page = managerFixture(true)
  page.openPackage(experimental)
  await page.render()
  const crumb = container.querySelector('[data-plugin-detail] button[aria-label="backToList"]')
  expect(crumb).not.toBeNull()
  expect(crumb.closest('[data-plugin-detail-top]')).not.toBeNull()
  expect(crumb.hasAttribute('data-plugin-detail-back')).toBe(true)
  expect(crumb.closest('[data-plugin-detail] > header[data-window-drag]')).not.toBeNull()
  expect(crumb.style.height).toBe('28px')
  expect(crumb.style.display).toBe('inline-flex')
  expect(crumb.style.alignItems).toBe('center')
  expect(crumb.style.color).toBe('var(--dsw-alias-label-primary)')
  expect(crumb.style.fontWeight).toBe('bold')
  expect(crumb.style.fontSize).toBe('var(--dsh-module-title)')
  expect(crumb.style.transform).toBe('')
  expect(container.querySelector('[data-plugin-detail] [data-window-drag]').style.paddingTop).toBe('')
  expect(crumb.style.position).toBe('')
  expect(crumb.style.left).toBe('')
  expect(crumb.style.top).toBe('')
  expect(container.querySelector('[data-plugin-detail] [data-window-drag] > div').style.marginTop).toBe('')
})


it('keeps the Harness controls usable without the optional Board UI renderer', async () => {
  const page = managerFixture(false)
  await page.render()
  expect(button('addPlugin').closest('.dshSettingsControl')).toBeNull()
  expect(toggle().closest('.dshSettingsControl')).toBeNull()
  expect(toggle().closest('.dshSharedWorkspaceUi')).toBeNull()
  await act(async () => toggle().click())
  labelled('refresh').click()
  expect(page.setEnabled).toHaveBeenCalledWith(experimental, true)
  expect(page.refresh).toHaveBeenCalledOnce()
})
