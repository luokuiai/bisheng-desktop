import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'

/** Keep the existing surface mounted until its owned exit animations settle. */
export function useMenuExit(open: boolean, enabled: boolean, ref: RefObject<HTMLDivElement | null>): boolean {
  const [wasOpen, setWasOpen] = useState(false)
  const exiting = enabled && wasOpen && !open
  useLayoutEffect(() => {
    if (!enabled || open) {
      setWasOpen(enabled && open)
      return
    }
    if (!exiting) return
    const surface = ref.current
    if (surface) surface.inert = true
    const animations = surface?.getAnimations?.().filter(animation => animation.playState === 'running')
    if (!animations?.length) {
      setWasOpen(false)
      if (surface) surface.inert = false
      return
    }
    let active = true
    void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (active) setWasOpen(false)
    })
    return () => {
      active = false
      if (surface) surface.inert = false
    }
  }, [enabled, open, exiting, ref])
  return exiting
}
