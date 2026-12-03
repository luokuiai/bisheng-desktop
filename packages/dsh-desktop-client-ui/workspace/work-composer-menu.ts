const menuSelector = '[data-trigger-menu="/"], [data-dsh-command-popup]'
const menuPlacementProperties = ['--dsh-work-menu-edge', '--dsh-work-menu-height'] as const

export function observeWorkComposerMenu(card: HTMLElement): () => void {
  let frame = 0
  let openedFromButton = false
  const placed = new Set<HTMLElement>()
  const ancestors: HTMLElement[] = []
  for (let parent = card.parentElement; parent; parent = parent.parentElement) ancestors.push(parent)

  const clear = (menu: HTMLElement) => {
    menu.removeAttribute('data-dsh-work-menu-side')
    for (const property of menuPlacementProperties) menu.style.removeProperty(property)
    placed.delete(menu)
  }

  const update = () => {
    frame = 0
    const menus = [...card.querySelectorAll<HTMLElement>(menuSelector)]
    for (const menu of placed) if (!menus.includes(menu)) clear(menu)
    const rootMenu = menus.find(menu => menu.matches('[data-trigger-menu]:not([data-exiting])'))
    const button = card.querySelector<HTMLElement>('.uV2eYG_add')
    if (rootMenu) openedFromButton = button?.getAttribute('aria-expanded') === 'true'
    else if (!menus.length) openedFromButton = false
    if (!openedFromButton || !button || !card.querySelector('.uV2eYG_promptRow[data-dsh-multiline]')) {
      for (const menu of placed) clear(menu)
      return
    }

    const trigger = button.getBoundingClientRect()
    const viewport = window.visualViewport
    let top = viewport?.offsetTop ?? 0
    let bottom = top + (viewport?.height ?? window.innerHeight)
    for (const parent of ancestors) {
      if (!/^(auto|scroll|hidden|clip)$/u.test(getComputedStyle(parent).overflowY)) continue
      const rect = parent.getBoundingClientRect()
      const scale = parent.offsetHeight > 0 ? rect.height / parent.offsetHeight : 1
      const innerTop = rect.top + parent.clientTop * scale
      top = Math.max(top, innerTop)
      bottom = Math.min(bottom, innerTop + parent.clientHeight * scale)
    }

    for (const menu of menus) {
      const anchor = menu.offsetParent
      if (!(anchor instanceof HTMLElement)) continue
      const bounds = anchor.getBoundingClientRect()
      const scale = anchor.offsetWidth > 0 ? bounds.width / anchor.offsetWidth : 1
      const origin = bounds.top + anchor.clientTop * scale
      const gap = 8 * scale
      const below = (bottom - trigger.bottom - 2 * gap) / scale
      const above = (trigger.top - top - 2 * gap) / scale
      const opensBelow = below >= 120 || below >= above
      const edge = opensBelow ? trigger.bottom + gap : trigger.top - gap
      menu.style.setProperty('--dsh-work-menu-edge', `${(edge - origin) / scale}px`)
      menu.style.setProperty('--dsh-work-menu-height', `${Math.max(0, Math.floor(opensBelow ? below : above))}px`)
      menu.dataset.dshWorkMenuSide = opensBelow ? 'bottom' : 'top'
      placed.add(menu)
    }
  }

  const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
  const recordAffectsMenu = (record: MutationRecord): boolean => {
    if (record.type === 'attributes' || placed.size > 0) return true
    for (const node of [...record.addedNodes, ...record.removedNodes]) {
      if (node instanceof Element && (node.matches(menuSelector) || node.querySelector(menuSelector) !== null)) {
        return true
      }
    }
    return false
  }
  const mutations = new MutationObserver(records => {
    if (records.some(recordAffectsMenu)) schedule()
  })
  mutations.observe(card, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['aria-expanded', 'data-dsh-multiline', 'data-exiting', 'data-trigger-menu']
  })
  const resize = new ResizeObserver(schedule)
  resize.observe(card)
  for (const parent of ancestors) resize.observe(parent)
  window.addEventListener('scroll', schedule, true)
  window.visualViewport?.addEventListener('resize', schedule)
  schedule()
  return () => {
    cancelAnimationFrame(frame)
    mutations.disconnect()
    resize.disconnect()
    window.removeEventListener('scroll', schedule, true)
    window.visualViewport?.removeEventListener('resize', schedule)
    for (const menu of placed) clear(menu)
  }
}
