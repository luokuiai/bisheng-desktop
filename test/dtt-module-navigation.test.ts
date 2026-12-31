import { runInNewContext } from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'
import { switchingModule, tryModuleNavigation } from '../packages/dtt-desktop-enterprise/desktop/module-navigation'

function browser() {
  const window = new EventTarget()
  const executeJavaScript = vi.fn(async (source: string) =>
    runInNewContext(source, { window, CustomEvent, setTimeout, clearTimeout }) as Promise<unknown>)
  const commit = (path: string) => window.dispatchEvent(new CustomEvent('dsh:module-committed', { detail: { path } }))
  const contents = { executeJavaScript }
  return { window, commit, contents }
}

afterEach(() => { vi.useRealTimers() })

it('accepts a mounted destination and ignores stale commits for other modules', async () => {
  const { window, contents, commit } = browser()
  const listener = vi.fn((event: Event) => event.preventDefault())
  window.addEventListener('dsh:open-module', listener)
  const result = tryModuleNavigation(contents, '/workspace/channel', () => '/workspace/knowledge')
  expect(listener).toHaveBeenCalledTimes(1)
  expect(switchingModule(contents)).toBe(true)
  commit('/apps')
  expect(switchingModule(contents)).toBe(true)
  const stale = tryModuleNavigation(contents, '/workspace/apps', () => undefined)
  commit('/channel')
  await expect(result).resolves.toBe(true)
  await expect(stale).resolves.toBe(false)
  expect(listener).toHaveBeenCalledTimes(1)
  expect(switchingModule(contents)).toBe(false)
})

it('does not dispatch to chat, settings, nested routes or unsupported destinations', async () => {
  const { contents } = browser()
  for (const path of ['/workspace/c/new', '/workspace/settings/account', '/workspace/apps/test', '/workspace/channel?x=1', '/']) {
    expect(await tryModuleNavigation(contents, '/workspace/channel', () => path)).toBe(false)
    expect(await tryModuleNavigation(contents, path, () => '/workspace/apps')).toBe(false)
  }
  expect(contents.executeJavaScript).not.toHaveBeenCalled()
})

it('shares one confirmation for repeated clicks and rejects a view that left the workspace', async () => {
  const { window, contents, commit } = browser()
  window.addEventListener('dsh:open-module', event => event.preventDefault())
  const first = tryModuleNavigation(contents, '/workspace/channel', () => '/workspace/apps')
  const same = tryModuleNavigation(contents, '/workspace/channel', () => '/workspace/channel/10')
  const left = tryModuleNavigation(contents, '/workspace/knowledge', () => '/workspace/settings/account')
  commit('/channel')
  expect(await Promise.all([first, same, left])).toEqual([true, true, false])
  expect(contents.executeJavaScript).toHaveBeenCalledTimes(1)
})

it('bounds the wait for a previous switch and never dispatches the expired click later', async () => {
  vi.useFakeTimers()
  const { window, contents, commit } = browser()
  window.addEventListener('dsh:open-module', event => event.preventDefault())
  const first = tryModuleNavigation(contents, '/workspace/channel', () => '/workspace/apps')
  const next = tryModuleNavigation(contents, '/workspace/knowledge', () => '/workspace/channel')
  await vi.advanceTimersByTimeAsync(250)
  expect(await next).toBe(false)
  expect(switchingModule(contents)).toBe(true)
  commit('/channel')
  expect(await first).toBe(true)
  expect(contents.executeJavaScript).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
})

it('falls back immediately on legacy clients and bounds an accepted but suspended navigation', async () => {
  vi.useFakeTimers()
  const { window, contents } = browser()
  expect(await tryModuleNavigation(contents, '/workspace/knowledge', () => '/workspace/apps')).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
  window.addEventListener('dsh:open-module', event => event.preventDefault())
  const result = tryModuleNavigation(contents, '/workspace/knowledge', () => '/workspace/apps')
  await vi.advanceTimersByTimeAsync(1500)
  expect(await result).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})

it('releases the host when rendering stalls or the old document disappears', async () => {
  vi.useFakeTimers()
  const contents = { executeJavaScript: vi.fn().mockImplementationOnce(() => new Promise(() => {}))
    .mockRejectedValueOnce(new Error('destroyed')) }
  const stalled = tryModuleNavigation(contents, '/workspace/apps', () => '/workspace/channel')
  await vi.advanceTimersByTimeAsync(1800)
  expect(await stalled).toBe(false)
  expect(switchingModule(contents)).toBe(false)
  expect(await tryModuleNavigation(contents, '/workspace/apps', () => '/workspace/channel')).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})
