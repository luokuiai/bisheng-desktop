/**
 * Sidebar viewport and section-scroller refs. The two lists scroll independently:
 * the browser scrolls whichever container is under the pointer, and
 * `overscroll-behavior: contain` stops a gesture at that container's edge.
 * Do not reintroduce a wheel listener that writes the other element's scrollTop.
 */
import type { RefCallback } from 'react'
import type { SectionScroller, UseSectionScroller } from './contract/slots.ts'

/** Sidebar-owned refs for the two independent scrollers. */
export interface ScrollHandoff {
  /** Ref callback for the sidebar grid. The grid does not scroll; each list scrolls inside its own row. */
  readonly bindViewportRef: RefCallback<HTMLElement>
  /** Hook handed to the `sidebar.workspaces` occupant through the slot's hookContext. */
  readonly useSectionScroller: UseSectionScroller
}

/**
 * Create the independent scroll refs for one sidebar render tree.
 * @returns The viewport ref callback and the occupant hook; both keep their identity.
 */
export function createScrollHandoff(): ScrollHandoff {
  const sectionScroller: SectionScroller = { bindScrollerRef: () => {} }
  return {
    bindViewportRef: () => {},
    useSectionScroller: () => sectionScroller,
  }
}
