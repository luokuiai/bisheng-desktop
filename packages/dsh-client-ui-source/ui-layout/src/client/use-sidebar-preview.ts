import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'

/** Collapsed macOS sidebar preview, including portalled account-menu ownership. */
export function useSidebarPreview(darwin: boolean, collapsed: boolean) {
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed')
  const timer = useRef(0)
  const suppressHover = useRef(false)
  const column = useRef<HTMLDivElement>(null)
  const leading = useRef<HTMLDivElement>(null)
  const visible = darwin && collapsed && phase !== 'closed'
  const clearTimer = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = 0
  }, [])
  const close = useCallback(() => {
    clearTimer()
    setPhase(current => current === 'open' ? 'closing' : current)
  }, [clearTimer])
  const keepOpen = useCallback(() => {
    clearTimer()
    setPhase(current => current === 'closing' ? 'open' : current)
  }, [clearTimer])
  const accountMenuFor = useCallback((target: EventTarget | null) => target instanceof Element
    && Boolean(target.closest('[role="menu"]')?.querySelector('[data-dsh-sidebar-account-menu]'))
    && Boolean(column.current?.querySelector('[data-dsh-account-launcher] [aria-expanded="true"]')), [])
  const contains = useCallback((target: EventTarget | null) => target instanceof Node
    && Boolean(column.current?.contains(target) || leading.current?.contains(target) || accountMenuFor(target)), [accountMenuFor])
  const leave = useCallback((event: { relatedTarget: EventTarget | null }) => {
    if (contains(event.relatedTarget)) return
    clearTimer()
    timer.current = window.setTimeout(close, 220)
  }, [contains, clearTimer, close])
  const show = useCallback((event: ReactPointerEvent) => {
    if (suppressHover.current || event.pointerType === 'touch' || document.querySelector('[data-dsh-bot-sidebar-toggle]')) return
    if (visible) { keepOpen(); return }
    if (timer.current) return
    timer.current = window.setTimeout(() => { clearTimer(); setPhase('open') }, 160)
  }, [visible, keepOpen, clearTimer])
  useEffect(() => {
    if (!collapsed) setPhase('closed')
    return clearTimer
  }, [collapsed, clearTimer])
  useEffect(() => {
    if (!darwin || !collapsed) return
    const release = (event: PointerEvent): void => {
      if (!(event.target instanceof Node) || !leading.current?.querySelector('button')?.contains(event.target)) suppressHover.current = false
    }
    document.addEventListener('pointermove', release, true)
    return () => document.removeEventListener('pointermove', release, true)
  }, [darwin, collapsed])
  useLayoutEffect(() => {
    if (!visible || phase !== 'closing') return
    const transition = column.current?.getAnimations?.().find(animation => 'transitionProperty' in animation && animation.transitionProperty === 'translate')
    if (!transition) { setPhase('closed'); return }
    let active = true
    const finish = (): void => { if (active) setPhase(current => current === 'closing' ? 'closed' : current) }
    void transition.finished.then(finish, finish)
    return () => { active = false }
  }, [visible, phase])
  useEffect(() => {
    if (!visible) return
    const outside = (event: PointerEvent): void => { if (!contains(event.target)) close() }
    const enterAccount = (event: PointerEvent): void => { if (accountMenuFor(event.target)) keepOpen() }
    const leaveAccount = (event: PointerEvent): void => { if (accountMenuFor(event.target)) leave(event) }
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (column.current?.contains(document.activeElement)) leading.current?.querySelector('button')?.focus()
      close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('pointerover', enterAccount)
    document.addEventListener('pointerout', leaveAccount)
    document.addEventListener('keydown', escape)
    window.addEventListener('blur', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('pointerover', enterAccount)
      document.removeEventListener('pointerout', leaveAccount)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('blur', close)
    }
  }, [visible, contains, close, accountMenuFor, keepOpen, leave])
  return { phase, visible, column, leading, suppressHover, clearTimer, close, keepOpen, leave, show }
}
