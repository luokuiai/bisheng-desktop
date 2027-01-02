const DIALOG_SELECTOR = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]'

/** Body portals belong to the native window; the application root keeps its content bounds. */
export function observeEnterpriseModals(report: (open: boolean) => void, onClosing?: (closing: boolean) => void): { refresh: () => void; dispose: () => void } {
  const portals = new Map<Element, MutationObserver>()
  const active = new WeakSet<Element>()
  const root = document.getElementById('root')
  let frame = 0
  let disposed = false
  let previous: string | undefined
  let previousClosing = false
  const visibleDialog = (element: Element): boolean => {
    if (element.getAttribute('aria-modal') === 'false') return false
    if (element instanceof HTMLDialogElement && !element.open) return false
    if (!element.checkVisibility({ checkVisibilityCSS: true })) return false
    // The Chat knowledge picker is a modal even when its portal does not hide #root.
    const knowledgePicker = element.matches('[role="dialog"].dsh-knowledge-dialog')
    // Radix modal dialogs hide the application root; nonmodal popovers also use role=dialog.
    const modal = knowledgePicker || element.getAttribute('aria-modal') === 'true' || element.matches(':modal') ||
      root?.inert || root?.getAttribute('aria-hidden') === 'true'
    if (modal) active.add(element)
    // Keep the native window through the portal's exit animation.
    return Boolean(modal || (active.has(element) && element.getAttribute('data-state') === 'closed'))
  }
  const scan = (): void => {
    frame = 0
    if (disposed || document.hidden) return
    const children = new Set([...document.body.children].filter(element => element.id !== 'root' && !element.matches('script, style, link')))
    for (const [element, observer] of portals) {
      if (children.has(element)) continue
      observer.disconnect()
      portals.delete(element)
    }
    for (const element of children) {
      if (portals.has(element)) continue
      const observer = new MutationObserver(records => {
        for (const record of records) {
          if (record.type !== 'attributes' || record.attributeName !== 'data-state') continue
          const target = record.target as Element
          if (!target || typeof target.matches !== 'function' || !target.matches(DIALOG_SELECTOR)) continue
          const state = target.getAttribute('data-state')
          if (state === 'closed' && !previousClosing) {
            previousClosing = true
            onClosing?.(true)
          } else if (state === 'open' && previousClosing) {
            previousClosing = false
            onClosing?.(false)
          }
        }
        refresh()
      })
      observer.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ['role', 'aria-modal', 'open', 'hidden', 'style', 'class', 'data-state'] })
      portals.set(element, observer)
    }
    const dialogs = [...children].flatMap(element => [
      ...(element.matches(DIALOG_SELECTOR) ? [element] : []), ...element.querySelectorAll(DIALOG_SELECTOR)
    ])
    const visible = dialogs.filter(visibleDialog)
    const open = visible.length > 0
    const closing = open && visible.every(element => element.getAttribute('data-state') === 'closed')
    if (open && closing !== previousClosing) {
      previousClosing = closing
      onClosing?.(closing)
    } else if (!open) previousClosing = false
    // Set this before IPC and before paint so portals wait for the full native viewport.
    if (open) document.documentElement.dataset.dshModalOpen = ''
    else delete document.documentElement.dataset.dshModalOpen
    const key = `${location.pathname}:${open}`
    if (key === previous) return
    previous = key
    report(open)
  }
  function refresh(): void {
    if (disposed || frame || document.hidden) return
    frame = requestAnimationFrame(scan)
  }
  const bodyObserver = new MutationObserver(records => {
    const portalChanged = records.some(record =>
      [...record.addedNodes, ...record.removedNodes].some(node => {
        const element = node as Element
        return typeof element.matches === 'function' &&
          (element.matches(DIALOG_SELECTOR) || element.querySelector(DIALOG_SELECTOR) !== null)
      })
    )
    if (!portalChanged) { refresh(); return }
    if (frame) { cancelAnimationFrame(frame); frame = 0 }
    scan()
  })
  bodyObserver.observe(document.body, { childList: true })
  const rootObserver = new MutationObserver(refresh)
  if (root) rootObserver.observe(root, { attributes: true, attributeFilter: ['inert', 'aria-hidden'] })
  document.addEventListener('visibilitychange', refresh)
  refresh()
  return {
    // A navigation can reset native bounds while retaining the same DOM portals.
    refresh: () => { previous = undefined; refresh() },
    dispose: () => {
      disposed = true
      delete document.documentElement.dataset.dshModalOpen
      cancelAnimationFrame(frame)
      bodyObserver.disconnect()
      rootObserver.disconnect()
      for (const observer of portals.values()) observer.disconnect()
      portals.clear()
      document.removeEventListener('visibilitychange', refresh)
    }
  }
}
