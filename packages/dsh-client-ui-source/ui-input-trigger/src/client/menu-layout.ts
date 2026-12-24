import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, RefObject } from 'react'

const MAX_HEIGHT = 400
type MenuLayout = CSSProperties & { '--dsh-trigger-menu-shift'?: string }

/** Fit in the real clipping ancestors, including scaled and short Work panes. */
export function useMenuLayout(ref: RefObject<HTMLDivElement | null>, state: unknown): MenuLayout {
  const [layout, setLayout] = useState<MenuLayout>({ maxHeight: MAX_HEIGHT })
  useLayoutEffect(() => {
    const menu = ref.current
    if (!state || menu === null) return
    const ancestors: HTMLElement[] = []
    for (let parent = menu.parentElement; parent; parent = parent.parentElement) ancestors.push(parent)
    const fit = (): void => {
      const anchor = menu.offsetParent instanceof HTMLElement ? menu.offsetParent : menu.parentElement
      if (anchor === null) return
      const bounds = anchor.getBoundingClientRect()
      const scale = anchor.offsetWidth > 0 && bounds.width > 0 ? bounds.width / anchor.offsetWidth : 1
      const anchorBottom = bounds.top + anchor.clientTop * scale - 4 * scale
      let top = window.visualViewport?.offsetTop ?? 0
      let bottom = top + (window.visualViewport?.height ?? window.innerHeight)
      for (const parent of ancestors) {
        if (/^(auto|scroll|hidden|clip)$/.test(getComputedStyle(parent).overflowY)) {
          const rect = parent.getBoundingClientRect()
          const parentScale = parent.offsetHeight > 0 ? rect.height / parent.offsetHeight : 1
          top = Math.max(top, rect.top + parent.clientTop * parentScale)
          bottom = Math.min(bottom, rect.top + (parent.clientTop + parent.clientHeight) * parentScale)
        }
      }
      const row = menu.querySelector<HTMLElement>('[role="option"]')
      const lineHeight = row ? Number.parseFloat(getComputedStyle(row).lineHeight) : 20
      const cap = MAX_HEIGHT * (Number.isFinite(lineHeight) ? lineHeight / 20 : 1)
      const rowHeight = row ? row.offsetHeight || row.getBoundingClientRect().height / scale : 34
      const crumbsHeight = [...menu.querySelectorAll('nav')].reduce((sum, nav) => sum + nav.offsetHeight, 0)
      const minimum = Math.min(cap, rowHeight * 2 + crumbsHeight + 40)
      const fittedBottom = Math.min(bottom - 8 * scale, Math.max(anchorBottom, top + (minimum + 8) * scale))
      const maxHeight = Math.floor(Math.min(cap, Math.max(0, (fittedBottom - top) / scale - 8)) * 64) / 64
      const shift = `${Math.round((fittedBottom - anchorBottom) / scale * 64) / 64}px`
      setLayout(previous => previous.maxHeight === maxHeight && previous['--dsh-trigger-menu-shift'] === shift
        ? previous : { maxHeight, '--dsh-trigger-menu-shift': shift })
    }
    fit()
    const observer = new ResizeObserver(fit)
    for (const element of [...ancestors, menu, ...menu.querySelectorAll('[role="option"], nav')]) observer.observe(element)
    window.addEventListener('resize', fit)
    window.addEventListener('scroll', fit, true)
    window.visualViewport?.addEventListener('resize', fit)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', fit)
      window.removeEventListener('scroll', fit, true)
      window.visualViewport?.removeEventListener('resize', fit)
    }
  }, [ref, state])
  return layout
}

/** Preserve the last menu snapshot for exit animations while disabling interaction. */
export function useMenuPresence<Snapshot, Headers>(open: boolean, snapshot: Snapshot, headers: Headers, ref: RefObject<HTMLDivElement | null>) {
  const previous = useRef<{ snapshot: Snapshot; headers: Headers } | null>(null)
  const [present, setPresent] = useState(false)
  const exiting = present && !open
  useLayoutEffect(() => {
    if (!open) return
    previous.current = { snapshot, headers }
    if (!present) setPresent(true)
  }, [open, snapshot, headers, present])
  useLayoutEffect(() => {
    if (!exiting) return
    const surface = ref.current
    if (surface) surface.inert = true
    const animations = surface?.getAnimations?.().filter(animation => animation.playState === 'running')
    const finish = (): void => {
      previous.current = null
      setPresent(false)
    }
    if (!animations?.length) {
      finish()
      if (surface) surface.inert = false
      return
    }
    let current = true
    void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (current) finish()
    })
    return () => {
      current = false
      if (surface) surface.inert = false
    }
  }, [exiting, ref])
  return { exiting, snapshot: open ? snapshot : previous.current?.snapshot, headers: open ? headers : previous.current?.headers }
}
