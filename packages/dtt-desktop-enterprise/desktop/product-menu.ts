import { Menu, webContents } from 'electron'
import { buildDarwinDesktopMenu as shellMenu } from '../../../src/main/shell/enterprise-menu'

export * from '../../../src/main/shell/enterprise-menu'

// Lexical keeps its own history. After undo Chromium can have an empty redo
// stack and skip beforeinput entirely, even though the editor can still redo.
const EDIT_WORLD = 1041
const redoComposer = `(() => {
  if (!document.hasFocus() || !location.href.startsWith('dsh-app://app/')) return null
  const field = document.activeElement
  if (!field?.matches('[data-composer-input][data-lexical-editor="true"][contenteditable="true"]')) return false
  field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'historyRedo', bubbles: true, cancelable: true }))
  return true
})()`

async function redo(): Promise<void> {
  const contents = webContents.getFocusedWebContents()
  if (!contents || contents.focusedFrame !== contents.mainFrame ||
    !/^dsh-app:\/\/app\/(?:index\.html)?(?:[?#]|$)/u.test(contents.getURL())) {
    Menu.sendActionToFirstResponder('redo:')
    return
  }
  const frame = contents.mainFrame
  try {
    const handled: unknown = await contents.executeJavaScriptInIsolatedWorld(EDIT_WORLD, [{ code: redoComposer }])
    if (handled === false && !contents.isDestroyed() && webContents.getFocusedWebContents() === contents &&
      contents.focusedFrame === frame) Menu.sendActionToFirstResponder('redo:')
  } catch (error) {
    // A closing or navigating page must not forward the edit to its replacement.
    if (!contents.isDestroyed()) console.error('[desktop menu] Could not dispatch redo', error)
  }
}

// The upstream sales page is unrelated to this installation's enterprise.
export const buildDarwinDesktopMenu: typeof shellMenu = options => {
  const menu = shellMenu(options)
  const application = menu[0]
  if (application?.submenu) application.submenu = application.submenu.filter(item => item.click !== options.openEnterprise)
  for (const group of menu) {
    const item = group.submenu?.find(entry => entry.role === 'redo')
    if (!item) continue
    // AppKit gives a native role precedence over a custom click handler.
    delete item.role
    item.accelerator = 'Shift+CommandOrControl+Z'
    item.click = redo
  }
  return menu
}
