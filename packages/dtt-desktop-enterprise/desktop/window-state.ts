import {
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH as UPSTREAM_MIN_WINDOW_WIDTH,
  WindowStateManager as UpstreamWindowStateManager,
  type WindowState
} from '../../../src/main/shell/window/window-state'

export { MIN_WINDOW_HEIGHT }

// Harness switches its sidebar to the icon-only rail below 1024px. Leave room
// for the 80px shell rail and session labels before that breakpoint collapses.
export const MIN_WINDOW_WIDTH = 1080

export class WindowStateManager extends UpstreamWindowStateManager {
  public override validateBounds(state: WindowState): { x?: number; y?: number; width: number; height: number } {
    const bounds = super.validateBounds(state)
    const width = Math.max(bounds.width, MIN_WINDOW_WIDTH, UPSTREAM_MIN_WINDOW_WIDTH)
    return width === bounds.width ? bounds : { ...bounds, width }
  }
}
