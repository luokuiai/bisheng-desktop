/** The update card lives outside Settings in a closed shadow root. Consume
 * Escape during capture only while a foreground dialog owns the key. */
export function takeUpdateEscape(event: KeyboardEvent, dialogOpen: boolean): boolean {
  if (!dialogOpen || event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return false
  event.preventDefault()
  event.stopImmediatePropagation()
  return true
}

// The version list and locale can arrive after the user has moved focus.
// Restore the control active at replacement time, only inside this About card.
export function replaceAboutCard(overlay: HTMLElement, card: HTMLElement): void {
  const root = overlay.getRootNode()
  const previous = root instanceof ShadowRoot ? root.activeElement : null
  const ownedFocus = previous instanceof HTMLElement && overlay.contains(previous)
  overlay.replaceChildren(card)
  if (!ownedFocus) return

  const match = Array.from(card.querySelectorAll<HTMLButtonElement>('button:enabled')).find(button =>
    button.className === previous.className &&
    (!button.classList.contains('version-tag-btn') || button.textContent === previous.textContent))
  const target = match ?? card
  target.focus()
}
