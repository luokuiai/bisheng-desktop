import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  WindowStateManager
} from '../packages/dtt-desktop-enterprise/desktop/window-state'

describe('DTT desktop window state', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'dtt-window-state-test-'))
  })

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('keeps the desktop window at least 1080px wide while preserving the upstream height floor', () => {
    writeFileSync(join(tempDir, 'window-state.json'), JSON.stringify({ width: 600, height: 700 }), 'utf8')
    const manager = new WindowStateManager(tempDir)
    const bounds = manager.validateBounds(manager.getState())
    expect(MIN_WINDOW_WIDTH).toBe(1080)
    expect(MIN_WINDOW_HEIGHT).toBe(600)
    expect(bounds.width).toBe(1080)
    expect(bounds.height).toBe(700)
    expect(manager.validateBounds({ width: 400, height: 300, zoomLevel: 0 })).toMatchObject({ width: 1080, height: 600 })
  })
})
