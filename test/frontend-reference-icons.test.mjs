import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { JSDOM, VirtualConsole } from 'jsdom'
import { expect, it, vi } from 'vitest'

const frontend = new URL('../node_modules/@deepseek-ai/dsh-web-frontend/dist/', import.meta.url)
const frontendSource = new URL('../packages/dsh-web-frontend-source/', import.meta.url)
const frontendSourceDir = fileURLToPath(frontendSource)
const html = readFileSync(new URL('index.html', frontend), 'utf8')
const entry = new URL(html.match(/<script[^>]*src="([^"?]+)/)[1], frontend)
const primitivesClientDir = new URL('../node_modules/@deepseek-ai/dsh-client-ui-primitives/lib/', import.meta.url)
const primitives = readFileSync(new URL('client.js', primitivesClientDir), 'utf8')
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

async function loadSharedModules() {
  // Execute the complete shipped web entry + vendor graph. Capture the exact
  // staticModules handed to Harness's loader, rather than mocking primitives.
  const built = await build({ entryPoints: [fileURLToPath(entry)], bundle: true, format: 'iife', write: false, logLevel: 'silent' })
  const dom = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only', url: 'http://localhost', virtualConsole: new VirtualConsole() })
  let rawStaticModules, boot
  dom.window.__ModuleLoader__ = { create: options => {
    rawStaticModules = options.staticModules
    const spinner = dom.window.document.querySelector('[data-dsh-boot-spinner]')
    boot = { brand: spinner?.previousElementSibling?.textContent, status: spinner?.nextElementSibling?.textContent }
    throw new Error('Test: shared modules captured')
  } }
  dom.window.eval(built.outputFiles[0].text)
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(rawStaticModules).toBeDefined()
  const modules = {}
  if (Array.isArray(rawStaticModules)) {
    for (const item of rawStaticModules) {
      modules[item.id] = item.factory ? item.factory(id => modules[id]) : item.exports
    }
  } else {
    Object.assign(modules, rawStaticModules)
  }
  modules['./client.rolldown-runtime.js'] = { n: m => () => m?.default ?? m, t: m => m }
  dom.window.__ModuleLoader__.load = registration => {
    const key = registration.chunk ? `./${registration.chunk}` : registration.id
    modules[key] = registration.factory(id => modules[id] ?? {})
  }
  dom.window.eval(primitives)
  const React = modules.react
  const root = modules['react-dom/client'].createRoot(dom.window.document.getElementById('root'))
  const render = element => modules['react-dom'].flushSync(() => root.render(element))
  return { dom, modules, React, render, boot, close() { root.unmount(); dom.window.close() } }
}

it('shows the desktop wordmark and Chinese loading status before activating plugins', async () => {
  const { boot, close } = await loadSharedModules()
  try {
    expect(boot).toEqual({ brand: 'TanTan-AI', status: '正在加载插件…' })
  } finally { close() }
})

it('loads the actual frontend shared module and renders every reference icon', async () => {
  const { dom, modules, React, render, close } = await loadSharedModules()
  try {
    render(React.createElement('div', {},
      ...['skill', 'tool', 'folder', 'file', 'session'].map(kind => React.createElement('span', { key: kind, 'data-kind': kind },
        React.createElement(modules['@deepseek-ai/dsh-client-ui-primitives'].ReferenceIconRegular, { kind, size: 14, className: 'reference-icon' })))))
    for (const kind of ['skill', 'tool', 'folder', 'file', 'session']) {
      const svg = dom.window.document.querySelector(`[data-kind="${kind}"] svg`)
      expect(svg, `${kind} must render from the shipped shared module`).not.toBeNull()
      expect(svg.getAttribute('width')).toBe('14')
      expect(svg.getAttribute('class')).toBe('reference-icon')
      expect(svg.querySelector('path')).not.toBeNull()
    }
  } finally { close() }
})

it('keeps the shipped menu inert while exiting and cancels removal when reopened', async () => {
  const { dom, modules, React, render, close } = await loadSharedModules()
  const { Menu } = modules['@deepseek-ai/dsh-client-ui-primitives']
  const anchor = React.createElement('button', { type: 'button' }, 'Account')
  const renderMenu = (open, exiting) => render(React.createElement(Menu, { open, exiting, anchor, onClose() {} }))
  const findMenu = () => dom.window.document.querySelector('[role="menu"]')
  try {
    renderMenu(true)
    const menu = findMenu()
    expect(menu).not.toBeNull()
    renderMenu(true, 'dismiss')
    expect(menu.isConnected).toBe(true)
    expect(menu.getAttribute('aria-hidden')).toBe('true')

    renderMenu(true)
    expect(findMenu()).toBe(menu)
    expect(menu.hasAttribute('aria-hidden')).toBe(false)

    renderMenu(false)
    expect(findMenu()).toBeNull()
  } finally { close() }
})

it('marks only the default close button of a shipped Harness modal and preserves its close action', async () => {
  const { dom, modules, React, render, close } = await loadSharedModules()
  const { Modal } = modules['@deepseek-ai/dsh-client-ui-primitives']
  const onClose = vi.fn()
  const renderModal = headless => render(React.createElement(Modal, { open: true, title: 'Modal', closeLabel: 'Dismiss', onClose, headless },
    React.createElement('button', { 'aria-label': 'Another action' }, 'Action')))
  try {
    renderModal(false)
    const dialog = dom.window.document.querySelector('[role="dialog"]')
    const button = dialog.querySelector('button[data-dsh-modal-close]')
    expect(button.getAttribute('aria-label')).toBe('Dismiss')
    expect(dialog.querySelector('[aria-label="Another action"]').hasAttribute('data-dsh-modal-close')).toBe(false)
    button.click()
    expect(onClose).toHaveBeenCalledOnce()
    renderModal(true)
    expect(dialog.querySelector('[data-dsh-modal-close]')).toBeNull()
  } finally { close() }
})

it('keeps the frontend build manifest consistent with its owned sources and shipped files', () => {
  const manifest = JSON.parse(readFileSync(new URL('desktop-source-build.json', frontend), 'utf8'))
  expect(manifest).toMatchObject({
    inputs: expect.any(Object),
    theme: expect.any(Object),
    files: expect.any(Object)
  })
  expect(Object.keys(manifest.files)).toEqual(expect.arrayContaining(['index.html', 'manifest.webmanifest']))
  expect(Object.keys(manifest.files).some(name => /^assets\/index-[^/]+\.js$/.test(name))).toBe(true)
  expect(Object.keys(manifest.files).some(name => /^assets\/index-[^/]+\.css$/.test(name))).toBe(true)
  for (const [name, hash] of Object.entries(manifest.files)) {
    expect(sha256(readFileSync(new URL(name, frontend))), `files:${name}`).toBe(hash)
  }
  for (const [name, hash] of Object.entries(manifest.inputs)) {
    expect(sha256(readFileSync(new URL(name, frontendSource))), `inputs:${name}`).toBe(hash)
  }
  const sourceFiles = readdirSync(frontendSourceDir, { recursive: true })
    .map(name => String(name).replaceAll('\\', '/'))
    .filter(name => /\.(?:ts|css|html|json|webmanifest)$/.test(name))
    .sort()
  expect(Object.keys(manifest.inputs).sort()).toEqual(sourceFiles)

  const primitivesSource = new URL('../packages/dsh-client-ui-source/ui-primitives/src/client/', import.meta.url)
  const referenceIcons = readFileSync(new URL('ReferenceIcon.tsx', primitivesSource), 'utf8')
  expect(referenceIcons).toContain("export type ReferenceIconKind = 'session' | 'file' | 'folder' | 'skill' | 'tool'")
  expect(referenceIcons).toContain('function SkillReferenceArtwork')
  expect(referenceIcons).toContain('function HammerReferenceArtwork')
  expect(referenceIcons).toMatch(/case 'skill': return <SkillReferenceArtwork/)
  expect(referenceIcons).toMatch(/case 'tool': return <HammerReferenceArtwork/)

  const modalSource = readFileSync(new URL('Modal.tsx', primitivesSource), 'utf8')
  expect(modalSource).toContain('data-dsh-modal-close=""')
  expect(modalSource).toContain('aria-label={closeLabel}')
  const menuSource = readFileSync(new URL('Menu.tsx', primitivesSource), 'utf8')
  expect(menuSource).toMatch(/exiting\?: 'dismiss' \| 'replace' \| undefined/)
  expect(menuSource).toContain('data-exiting=')
  const menuExitSource = readFileSync(new URL('useMenuExit.ts', primitivesSource), 'utf8')
  expect(menuExitSource).toContain('surface.inert = true')

  const bootPage = readFileSync(new URL('shell/src/boot-page.ts', frontendSource), 'utf8')
  expect(bootPage).toContain("this.wordmark = div(css.wordmark, 'TanTan-AI')")
  expect(bootPage).toContain("this.hint = div(css.hint, '正在加载插件…')")
})
