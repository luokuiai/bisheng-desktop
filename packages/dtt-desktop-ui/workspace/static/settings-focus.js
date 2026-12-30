const isVisible = el =>
  !el.closest('[hidden], [inert], [aria-hidden="true"]') && el.checkVisibility?.() !== false

export function retainSettingsFocus(document) {
  const lifetime = new AbortController()
  const accountTriggers = new WeakMap()
  const topDialog = () => Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]')).findLast(isVisible)

  const onFocus = event => {
    const target = event.target
    const previous = event.relatedTarget
    // The portaled account menu disappears before the modal can restore its invoking item.
    if (previous?.matches?.('.dshAccountMenu [role="menuitem"]')) {
      const settings = target.closest?.('[data-shortcut-modal="settings"]')
      const trigger = document.querySelector('[data-dsh-account-launcher] .dshAccountTrigger')
      if (settings && trigger) accountTriggers.set(settings, trigger)
    }

    // Let Files open, but keep subsequent typing in the foreground control.
    if (!target.matches?.('[data-rightbar-col] [data-files-search], [data-rightbar-col] [data-dockkit-content]')) return
    const dialog = topDialog()
    if (!dialog || !['settings', 'shortcuts'].includes(dialog.dataset.shortcutModal) || dialog.contains(target)) return

    // Menu items can live in a portal beside the dialog.
    if (previous?.isConnected && (dialog.contains(previous) || previous.closest?.('[data-menu-popup], [role="menu"]'))) {
      previous.focus({ preventScroll: true })
    }
    if (document.activeElement === target) dialog.focus({ preventScroll: true })
  }
  const onBlur = event => {
    if (event.relatedTarget) return
    const settings = event.target.closest?.('[data-shortcut-modal="settings"]')
    const trigger = accountTriggers.get(settings)
    if (!trigger) return
    // Wait for DOM removal and the owner's synchronous choice of a new focus target.
    queueMicrotask(() => {
      if (lifetime.signal.aborted || settings.isConnected || document.activeElement !== document.body) return
      if (trigger.isConnected && isVisible(trigger) && !topDialog()) trigger.focus({ preventScroll: true })
    })
  }
  document.addEventListener('focusin', onFocus, { capture: true, signal: lifetime.signal })
  document.addEventListener('focusout', onBlur, { capture: true, signal: lifetime.signal })
  return () => lifetime.abort()
}
