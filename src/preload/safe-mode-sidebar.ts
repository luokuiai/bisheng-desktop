export function workspaceSafeModeSeat(document: Document): HTMLElement | null {
  return document.getElementById('dsh-workspace-safe-mode-seat')
}

export function placeSafeModeBanner(
  host: HTMLElement,
  settingsArea: HTMLElement | undefined,
  sidebarRoot: HTMLElement | undefined
): void {
  const seat = workspaceSafeModeSeat(host.ownerDocument)
  const compact = seat ? seat.dataset.compact === 'true' : sidebarRoot?.dataset.dshSidebarWide === 'false'
  let margin = compact ? '0 auto 8px' : '0 14px 8px'

  if (seat) {
    if (host.parentElement !== seat) seat.append(host)
    if (!compact) margin = '0 0 8px'
  } else {
    const parent = settingsArea?.parentElement
    if (!settingsArea || !parent) return
    if (host.parentElement !== parent || host.nextElementSibling !== settingsArea) {
      parent.insertBefore(host, settingsArea)
    }
    if (!compact && sidebarRoot) {
      const parentStyle = getComputedStyle(parent)
      const sidebarRect = sidebarRoot.getBoundingClientRect()
      const parentRect = parent.getBoundingClientRect()
      const left = Math.round(14 - (parentRect.left + parseFloat(parentStyle.paddingLeft) - sidebarRect.left))
      const right = Math.round(14 - (sidebarRect.right - (parentRect.right - parseFloat(parentStyle.paddingRight))))
      margin = `0 ${right}px 8px ${left}px`
    }
  }

  if (host.dataset.compact !== String(compact)) host.dataset.compact = String(compact)
  if (host.style.margin !== margin) host.style.margin = margin
}
