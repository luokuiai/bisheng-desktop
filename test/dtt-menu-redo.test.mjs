// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildDarwinDesktopMenu, buildWindowsApplicationMenu } from '../packages/dtt-desktop-enterprise/desktop/product-menu'

const electron = vi.hoisted(() => ({
  Menu: { sendActionToFirstResponder: vi.fn() },
  webContents: { getFocusedWebContents: vi.fn() }
}))
vi.mock('electron', () => electron)

const items = build => build({ locale: 'zh', appName: 'Desktop' }).flatMap(menu => menu.submenu ?? [])
const redo = () => items(buildDarwinDesktopMenu).find(item => item.label === '重做')
const native = electron.Menu.sendActionToFirstResponder
let contents
beforeEach(() => {
  document.body.innerHTML = '<div data-composer-input data-lexical-editor="true" contenteditable="true" tabindex="0"></div><input>'
  document.querySelector('div').focus()
  const frame = {}
  contents = {
    mainFrame: frame, focusedFrame: frame, isDestroyed: () => false, isFocused: () => true,
    getURL: () => 'dsh-app://app/',
    executeJavaScriptInIsolatedWorld: vi.fn(async (_, [{ code }]) =>
      Function('document', 'location', 'InputEvent', 'return ' + code)(document, { href: contents.getURL() }, InputEvent))
  }
  electron.webContents.getFocusedWebContents.mockReturnValue(contents)
})
afterEach(() => {
  document.body.replaceChildren()
  vi.clearAllMocks()
})

it('delivers one cancellable redo to the focused work composer without duplicating the native action', async () => {
  const command = redo()
  const events = []
  document.activeElement.addEventListener('beforeinput', event => {
    event.preventDefault()
    events.push([event.inputType, event.defaultPrevented])
  })
  await command.click()
  expect(events).toEqual([['historyRedo', true]])
  expect(native).not.toHaveBeenCalled()
  expect(command.accelerator).toBe('Shift+CommandOrControl+Z')
  expect(command.role).toBeUndefined()
  expect(items(buildWindowsApplicationMenu).some(item => item.role === 'redo')).toBe(true)
})

it('preserves native redo in standard fields and does not inject into a guest or iframe', async () => {
  document.querySelector('input').focus()
  const command = redo()
  await command.click()
  contents.focusedFrame = {}
  await command.click()
  contents.focusedFrame = contents.mainFrame
  contents.getURL = () => 'https://app.example.org/'
  await command.click()
  expect(contents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledTimes(1)
  expect(native.mock.calls).toEqual([['redo:'], ['redo:'], ['redo:']])
})

it('never replays a delayed fallback into a different focused window', async () => {
  document.querySelector('input').focus()
  const task = redo().click()
  electron.webContents.getFocusedWebContents.mockReturnValue(null)
  await task
  expect(native).not.toHaveBeenCalled()
})

it('restores an undone work draft from the Lexical history stack', async () => {
  // Lexical uses this API to detect beforeinput support. jsdom lacks the
  // range accessor even though it dispatches the event.
  const missing = !('getTargetRanges' in InputEvent.prototype)
  if (missing) InputEvent.prototype.getTargetRanges = () => []
  const { createEditor, $createParagraphNode, $createTextNode, $getRoot, HISTORY_PUSH_TAG } = await import('lexical')
  const { createEmptyHistoryState, registerHistory } = await import('@lexical/history')
  const { registerPlainText } = await import('@lexical/plain-text')
  const editor = createEditor({ onError: error => { throw error } })
  const field = document.querySelector('div')
  const stopPlain = registerPlainText(editor)
  const stopHistory = registerHistory(editor, createEmptyHistoryState(), 300)
  try {
    editor.setRootElement(field)
    editor.update(() => $getRoot().append($createParagraphNode()), { discrete: true })
    editor.update(() => $getRoot().getFirstChild().append($createTextNode('Draft')), { discrete: true, tag: HISTORY_PUSH_TAG })
    field.focus()
    expect(field.textContent).toBe('Draft')
    field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'historyUndo', bubbles: true, cancelable: true }))
    await vi.waitFor(() => expect(field.textContent).toBe(''))
    await redo().click()
    await vi.waitFor(() => expect(field.textContent).toBe('Draft'))
    expect(native).not.toHaveBeenCalled()
  } finally {
    editor.setRootElement(null)
    stopHistory()
    stopPlain()
    if (missing) delete InputEvent.prototype.getTargetRanges
  }
})
