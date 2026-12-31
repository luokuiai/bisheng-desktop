import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { buildSync } from 'esbuild'
import { expect, it, onTestFinished, vi } from 'vitest'
import { adaptUpdateUi } from '../build/bisheng-update-ui'
import type { UpdateStatus } from '../src/shared/contracts'

// jsdom is a runtime dependency without declarations in this project.
const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
  JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis }
}

// Feed the same single-version About label the product transform supplies.
const source = readFileSync('src/preload/desktop-update-ui.ts', 'utf8').replace(/\r\n?/gu, '\n').replace(
  /  version\.textContent = [^\n]*Harness [\s\S]*?\n  card\.appendChild\(version\)/u,
  '  version.textContent = `v${info.desktopVersion}`\n  card.appendChild(version)'
)
const bundle = buildSync({
  stdin: { contents: adaptUpdateUi(source), resolveDir: resolve('src/preload'), loader: 'ts' },
  loader: { '.svg': 'text' }, external: ['electron'], platform: 'node', format: 'cjs', bundle: true, write: false
}).outputFiles[0]?.text

async function mount() {
  if (!bundle) throw new Error('Missing preload test bundle')
  const { window } = new JSDOM('', { url: 'https://desktop.invalid/' })
  onTestFinished(() => {
    window.dispatchEvent(new window.Event('unload'))
    window.close()
    vi.restoreAllMocks()
  })
  const { document, Element, HTMLElement, ShadowRoot, MutationObserver } = window
  const roots = new Map<string, ShadowRoot>()
  const attach = Element.prototype.attachShadow
  vi.spyOn(Element.prototype, 'attachShadow').mockImplementation(function (this: Element, init) {
    const shadow = attach.call(this, init)
    roots.set(this.id, shadow)
    return shadow
  })
  const handlers = new Map<string, (event: unknown, payload: unknown) => void>()
  const invoke = vi.fn(async (name: string): Promise<unknown> => name === 'updates:status'
    ? { phase: 'idle', currentVersion: '1.0.0', manual: false } : undefined)
  const entry: { exports: { mountDesktopUpdateUi?: () => void } } = { exports: {} }
  runInNewContext(bundle, {
    module: entry, window, document, HTMLElement, ShadowRoot, MutationObserver, process: { argv: [] },
    require(name: string) {
      if (name !== 'electron') throw new Error('Unexpected preload dependency ' + name)
      return { ipcRenderer: { on: handlers.set.bind(handlers), removeListener: handlers.delete.bind(handlers), invoke } }
    }
  })
  if (!entry.exports.mountDesktopUpdateUi) throw new Error('Missing desktop update entry')
  entry.exports.mountDesktopUpdateUi()
  await Promise.resolve()
  const update = roots.get('dsh-desktop-update-root')
  const about = roots.get('dsh-desktop-about-root')
  if (!update || !about) throw new Error('Missing update roots')
  const emit = (phase: UpdateStatus['phase'], extra: Partial<UpdateStatus> = {}) => {
    handlers.get('updates:status-changed')?.({}, { phase, currentVersion: '1.0.0', manual: true, presentationId: 1, ...extra })
  }
  function escape(target: EventTarget = document, isComposing = false) {
    const event = new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true, isComposing })
    target.dispatchEvent(event)
    return event.defaultPrevented
  }
  return { update, about, emit, invoke, handlers, window, document, escape }
}

it('leaves settings open on the first Escape and restores its check button', async () => {
  const { document, update, emit, escape } = await mount()
  const button = document.body.appendChild(document.createElement('button'))
  button.focus()
  const settings = vi.fn()
  document.addEventListener('keydown', settings)
  try {
    emit('available', { availableVersion: '1.1.0' })
    expect(update.querySelector('[role=dialog]')).toBeTruthy()
    expect(escape(update.activeElement ?? button)).toBe(true)
    expect(update.querySelector('[role=dialog]')).toBeNull()
    expect(settings).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(button)
    expect(escape(button)).toBe(false)
    expect(settings).toHaveBeenCalledOnce()
  } finally {
    document.removeEventListener('keydown', settings)
  }
})

it('preserves the product About label and releases the capture listener on unload', async () => {
  const { window, about, handlers, escape } = await mount()
  handlers.get('desktop:show-about')?.({}, { desktopVersion: '1.0.0', harnessVersion: '3.2.1', locale: 'zh' })
  expect(about.querySelector('.about-line')?.textContent).toBe('v1.0.0')
  expect(about.querySelector('.version-switch')).toBeTruthy()
  expect(escape()).toBe(true)
  expect(about.querySelector('.about-card')).toBeNull()
  handlers.get('desktop:show-about')?.({}, { desktopVersion: '1.0.0', locale: 'en' })
  window.dispatchEvent(new window.Event('unload'))
  expect(escape()).toBe(false)
})

it('keeps focus on the version switch through a failed request and a successful retry', async () => {
  const { about, handlers, invoke } = await mount()
  handlers.get('desktop:show-about')?.({}, { desktopVersion: '1.0.0', locale: 'en' })
  const toggle = () => about.querySelector<HTMLButtonElement>('.version-switch')
  invoke.mockRejectedValueOnce(new Error('offline'))
  toggle()?.click()
  expect(about.activeElement).toBe(toggle())
  await vi.waitFor(() => expect(about.querySelector('.version-status-text')?.textContent).toBe('Unable to load version list'))
  expect(about.activeElement).toBe(toggle())
  toggle()?.click()
  invoke.mockResolvedValueOnce([{ version: '0.8.0' }, { version: '0.9.0' }])
  toggle()?.click()
  await vi.waitFor(() => expect(about.querySelectorAll('.version-tag-btn')).toHaveLength(2))
  expect(about.activeElement).toBe(toggle())
  about.querySelector<HTMLButtonElement>('.version-tag-btn:last-child')?.focus()
  handlers.get('desktop:ui-locale')?.({}, 'zh')
  expect(about.activeElement?.textContent).toBe('v0.8.0')
})

it.each(['.confirm', '.dialog-close', 'outside', 'dismissed'])('respects focus moved to %s while versions load', async target => {
  const { about, document, handlers, invoke, escape } = await mount()
  const outside = document.body.appendChild(document.createElement('input'))
  outside.focus()
  handlers.get('desktop:show-about')?.({}, { desktopVersion: '1.0.0', locale: 'en' })
  invoke.mockResolvedValueOnce([])
  about.querySelector<HTMLButtonElement>('.version-switch')?.click()
  expect(about.querySelector('.version-status-text')?.textContent).toBe('Loading versions…')
  if (target === 'outside') outside.focus()
  else if (target === 'dismissed') escape()
  else about.querySelector<HTMLButtonElement>(target)?.focus()
  // Allow the IPC promise and its finally handler to finish even after dismissal.
  await new Promise<void>(resolve => setImmediate(resolve))
  if (target === 'dismissed') expect(about.querySelector('.about-card')).toBeNull()
  else expect(about.querySelector('.version-status-text')?.textContent).toBe('No older versions available to roll back to')
  if (target === 'dismissed' || target === 'outside') expect(document.activeElement).toBe(outside)
  else expect(about.activeElement?.matches(target)).toBe(true)
})

it('leaves passive notifications and input method Escape alone', async () => {
  const { update, emit, escape, document } = await mount()
  emit('available', { manual: false, availableVersion: '1.1.0' })
  expect(escape()).toBe(false)
  expect(update.querySelector('[role=status]')).toBeTruthy()
  emit('available', { availableVersion: '1.1.0', presentationId: 2 })
  expect(escape(document, true)).toBe(false)
  expect(update.querySelector('[role=dialog]')).toBeTruthy()
})

it('accepts a retry when the install error event arrives before the IPC reply', async () => {
  const { update, emit, invoke } = await mount()
  invoke.mockImplementationOnce(async () => {
    emit('error', { message: 'Temporary failure' })
    return undefined
  })
  emit('downloaded', { availableVersion: '1.1.0' })
  update.querySelector<HTMLButtonElement>('.primary')?.click()
  await Promise.resolve()
  update.querySelector<HTMLButtonElement>('.confirm')?.click()
  expect(invoke).toHaveBeenCalledWith('updates:check')
  emit('available', { availableVersion: '1.1.0', presentationId: 2 })
  expect(update.querySelector<HTMLButtonElement>('.primary')?.disabled).toBe(false)
})

it.each(['.confirm:not(:first-of-type)', '.dialog-close', 'Escape'])('unlocks %s after an install failure reported by event', async action => {
  const { update, emit, invoke, escape } = await mount()
  emit('downloaded', { availableVersion: '1.1.0', locale: 'zh' })
  const install = update.querySelector<HTMLButtonElement>('.primary')
  if (!install) throw new Error('Missing install button')
  install.click()
  await Promise.resolve()
  expect(invoke).toHaveBeenCalledWith('updates:install')
  expect(update.querySelector<HTMLButtonElement>('.primary')?.disabled).toBe(true)
  emit('error', { message: 'Installer failed', locale: 'zh' })
  expect(update.querySelector('[role=dialog]')?.textContent).toContain('重试')
  if (action === 'Escape') escape()
  else {
    const close = update.querySelector<HTMLButtonElement>(action)
    if (!close) throw new Error('Missing dismiss button')
    close.click()
  }
  expect(update.querySelector('[role=dialog]')).toBeNull()
  emit('available', { availableVersion: '1.1.0', presentationId: 2 })
  expect(update.querySelector<HTMLButtonElement>('.primary')?.disabled).toBe(false)
})

it.each(["window.addEventListener('keydown', onKeydown)", 'overlay.replaceChildren(card)'])('rejects missing or ambiguous upstream anchors for %s', anchor => {
  expect(() => adaptUpdateUi(source.replace(anchor, ''))).toThrow(/update/i)
  expect(() => adaptUpdateUi(source + '\n  ' + anchor + '\n')).toThrow(/update/i)
})
