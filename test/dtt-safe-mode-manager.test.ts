import { EventEmitter } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { runSafeModeManager } from '../packages/dtt-desktop-enterprise/desktop/safe-mode-manager'
import type { SafeModeManagerOptions } from '../src/main/shell/safe-mode-manager'

vi.mock('electron', () => ({ protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() } }))

class Contents extends EventEmitter {
  url = 'dsh-app://app/'
  destroyed = false
  getURL() { return this.url }
  isDestroyed() { return this.destroyed }
  load(url: string) {
    this.url = url
    this.emit('did-finish-load')
  }
}

const temporary: string[] = []
afterEach(async () => {
  await Promise.all(temporary.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

async function fixture() {
  const dshHome = await mkdtemp(join(tmpdir(), 'dtt-safe-mode-'))
  temporary.push(dshHome)
  const contents = new Contents()
  const show = vi.fn<(url: string) => void>()
  const options: SafeModeManagerOptions = {
    dshHome, profile: 'desktop', locale: 'en', theme: 'light', show,
    nextAction: async () => ({ action: 'quit', selection: {} }),
    quit: vi.fn(), exitSafeMode: vi.fn(), isQuitting: () => false
  }
  return { contents, show, options }
}

it('keeps the pending recovery page across reloads and a Host restart, then steps aside for repair', async () => {
  const { contents, show, options } = await fixture()
  const nextAction = vi.fn(async () => {
    expect(show).toHaveBeenCalledOnce()
    contents.load('dsh-app://app/')
    contents.load('file:///splash.html')
    contents.load('dsh-app://app/other')
    contents.load('dsh-app://app.example.com/')
    expect(show).toHaveBeenCalledTimes(2)
    contents.load('dsh-app://app/index.html?restart=1')
    expect(show).toHaveBeenCalledTimes(3)
    expect(new Set(show.mock.calls.map(([url]) => url)).size).toBe(1)
    return { action: 'agent', selection: { prompt: 'Review this diagnosis' } }
  })
  const openAgent = vi.fn(async () => {
    contents.load('dsh-app://app/')
    return { ok: true }
  })
  await runSafeModeManager(contents, { ...options, nextAction, openAgent })
  expect(nextAction).toHaveBeenCalledOnce()
  expect(openAgent).toHaveBeenCalledExactlyOnceWith('Review this diagnosis')
  contents.load('dsh-app://app/')
  expect(show).toHaveBeenCalledTimes(3)
  expect(contents.listenerCount('did-finish-load')).toBe(0)
})

it('replays only the updated page after a failed repair and stops on quit', async () => {
  const { contents, show, options } = await fixture()
  let attempt = 0
  await runSafeModeManager(contents, {
    ...options,
    openAgent: async () => ({ ok: false, error: 'Could not open repair' }),
    nextAction: async () => {
      if (++attempt === 1) return { action: 'agent', selection: {} }
      contents.load('dsh-app://app/')
      return { action: 'quit', selection: {} }
    }
  })
  expect(show.mock.calls.map(([url]) => new URL(url).searchParams.get('seq'))).toEqual(['1', '2', '2'])
  expect(options.quit).toHaveBeenCalledOnce()
  expect(contents.listenerCount('did-finish-load')).toBe(0)
})

it('ignores a destroyed window and detaches on action failure', async () => {
  const { contents, show, options } = await fixture()
  await expect(runSafeModeManager(contents, {
    ...options,
    nextAction: async () => {
      contents.destroyed = true
      contents.load('dsh-app://app/')
      throw new Error('Action cancelled')
    }
  })).rejects.toThrow('Action cancelled')
  expect(show).toHaveBeenCalledOnce()
  expect(contents.listenerCount('did-finish-load')).toBe(0)
})
