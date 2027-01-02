import type { IpcRenderer } from 'electron'

const DIALOG_SELECTOR = 'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"], [aria-modal="true"]'

/**
 * The macOS traffic lights are native window chrome above the web contents.
 * A modal mask cannot cover them from the DOM, so hide the buttons while a
 * modal is open and restore them as the last modal closes. The host document
 * also publishes the modal state so workspace drag regions release while a
 * dialog is on screen.
 */
export function syncMacosModalWindowButtons(
  doc: Document,
  ipc: Pick<IpcRenderer, 'invoke'>
): () => void {
  let reported: boolean | undefined
  let scheduled = false
  let disposed = false
  const visible = (element: Element): boolean => {
    if (element.getAttribute('aria-modal') === 'false') return false
    if (element.closest('[hidden], [aria-hidden="true"]')) return false
    const dialog = element.tagName === 'DIALOG'
    if (dialog && !element.hasAttribute('open')) return false
    const check = (element as Element & { checkVisibility?: (options?: { checkVisibilityCSS?: boolean }) => boolean }).checkVisibility
    if (typeof check === 'function' && !check.call(element, { checkVisibilityCSS: true })) return false
    return dialog ||
      element.getAttribute('aria-modal') === 'true' ||
      element.getAttribute('role') === 'alertdialog' ||
      element.getAttribute('role') === 'dialog'
  }
  const scan = (): void => {
    if (disposed) return
    const open = [...doc.querySelectorAll(DIALOG_SELECTOR)].some(visible)
    doc.documentElement?.toggleAttribute('data-dsh-modal-open', open)
    if (open === reported) return
    reported = open
    void ipc.invoke('desktop-titlebar:set-modal-open', open).catch(() => {
      if (reported === open) reported = undefined
    })
  }
  const schedule = (): void => {
    if (disposed || scheduled) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      scan()
    })
  }
  let observer: MutationObserver | undefined
  let rootObserver: MutationObserver | undefined
  const attach = (): boolean => {
    const root = doc.documentElement
    if (!root) return false
    observer = new MutationObserver(schedule)
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'aria-modal', 'role', 'hidden', 'aria-hidden', 'style', 'class']
    })
    scan()
    return true
  }
  if (!attach()) {
    rootObserver = new MutationObserver(() => {
      if (!attach()) return
      rootObserver?.disconnect()
      rootObserver = undefined
    })
    rootObserver.observe(doc, { childList: true })
  }
  return () => {
    if (disposed) return
    disposed = true
    observer?.disconnect()
    rootObserver?.disconnect()
    doc.documentElement?.removeAttribute('data-dsh-modal-open')
    if (reported === true) {
      reported = false
      void ipc.invoke('desktop-titlebar:set-modal-open', false).catch(() => {})
    }
  }
}
