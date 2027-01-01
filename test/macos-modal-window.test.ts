// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from 'vitest'
import { syncMacosModalWindowButtons } from '../packages/dsh-desktop-enterprise/desktop/preload/macos-modal-window'

let dispose: (() => void) | undefined
let calls: Array<[string, ...args: unknown[]]>
let invoke: (channel: string, ...args: unknown[]) => Promise<{ ok: boolean }>

beforeEach(() => {
  document.body.innerHTML = '<main id="root"></main>'
  document.documentElement.removeAttribute('data-dsh-modal-open')
  calls = []
  invoke = async (channel, ...args) => {
    calls.push([channel, ...args])
    return { ok: true }
  }
})

afterEach(() => {
  dispose?.()
  dispose = undefined
})

async function flush() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

it('hides and restores the native macOS buttons as the last modal opens and closes', async () => {
  dispose = syncMacosModalWindowButtons(document, { invoke })
  await flush()
  expect(calls.at(-1)).toEqual(['desktop-titlebar:set-modal-open', false])

  const dialog = document.createElement('dialog')
  dialog.className = 'dig-overlay'
  document.body.appendChild(dialog)
  dialog.setAttribute('open', '')
  await flush()
  expect(calls.at(-1)).toEqual(['desktop-titlebar:set-modal-open', true])
  expect(document.documentElement.hasAttribute('data-dsh-modal-open')).toBe(true)

  const confirmation = document.createElement('div')
  confirmation.setAttribute('role', 'alertdialog')
  confirmation.setAttribute('aria-modal', 'true')
  document.body.appendChild(confirmation)
  await flush()
  expect(calls.filter(([, open]) => open === true)).toHaveLength(1)

  dialog.removeAttribute('open')
  await flush()
  expect(calls.at(-1)).toEqual(['desktop-titlebar:set-modal-open', true])

  confirmation.remove()
  await flush()
  expect(calls.at(-1)).toEqual(['desktop-titlebar:set-modal-open', false])
  expect(document.documentElement.hasAttribute('data-dsh-modal-open')).toBe(false)
})

it('ignores hidden and nonmodal dialogs and restores the buttons when disposed', async () => {
  dispose = syncMacosModalWindowButtons(document, { invoke })
  await flush()

  const hidden = document.createElement('div')
  hidden.setAttribute('role', 'dialog')
  hidden.setAttribute('aria-modal', 'true')
  hidden.hidden = true
  document.body.appendChild(hidden)
  const popover = document.createElement('div')
  popover.setAttribute('role', 'dialog')
  popover.setAttribute('aria-modal', 'false')
  document.body.appendChild(popover)
  await flush()
  expect(calls.at(-1)).toEqual(['desktop-titlebar:set-modal-open', false])

  const modal = document.createElement('div')
  modal.setAttribute('role', 'dialog')
  modal.setAttribute('aria-modal', 'true')
  document.body.appendChild(modal)
  await flush()
  expect(calls.at(-1)).toEqual(['desktop-titlebar:set-modal-open', true])

  dispose()
  await flush()
  expect(calls.at(-1)).toEqual(['desktop-titlebar:set-modal-open', false])
  expect(document.documentElement.hasAttribute('data-dsh-modal-open')).toBe(false)
})
