// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ThemeRuntime } from '../packages/dsh-client-ui-source/ui-theme/src/client/index'
import { installThemeStyles } from '../packages/dsh-client-ui-source/ui-theme/src/client/styles'
import { accentRampFor } from '../packages/dsh-client-ui-source/ui-theme/src/accent-settings'

// Runtime/state tests do not render the settings rows. Actual primitive
// rendering is covered by the shipped-frontend tests and Electron matrix.
vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  IconChevronDownOutlineRegular: () => null, IconChevronUpOutlineRegular: () => null,
  IconDarkOutlineMedium: () => null, IconFollowsystemOutlineMedium: () => null, IconLightOutlineMedium: () => null,
  Input: () => null,
}))

let disposers, ctx, host, media, change, adopt, value
beforeEach(() => {
  disposers = []
  value = undefined
  media = { matches: false, addEventListener: vi.fn((event, listener) => { change = listener }), removeEventListener: vi.fn() }
  vi.stubGlobal('matchMedia', () => media)
  ctx = { emit: vi.fn(), inject: vi.fn(), effect: callback => { const stop = callback(); if (stop) disposers.push(stop) } }
  host = { getSnapshot: () => ({ value }), subscribe: listener => { adopt = listener; return vi.fn() },
    set: vi.fn().mockResolvedValue(true), mutate: vi.fn().mockResolvedValue(true) }
})
afterEach(() => {
  for (const stop of disposers.reverse()) stop()
  vi.unstubAllGlobals()
})
it('follows system palette, preserves explicit choices and releases media/settings subscriptions', async () => {
  const theme = new ThemeRuntime(ctx, host)
  expect(theme.getTheme().active.id).toBe('light')
  media.matches = true
  change()
  expect(theme.getTheme().active.id).toBe('dark')
  theme.setTheme('light')
  media.matches = true
  change()
  expect(theme.getTheme().active.id).toBe('light')
  expect(host.set).toHaveBeenCalledWith('preference', 'light')
  expect(() => theme.setTheme('unknown')).toThrow('not registered')
  await Promise.resolve()
  for (const stop of disposers.splice(0).reverse()) stop()
  expect(media.removeEventListener).toHaveBeenCalledWith('change', change)
})
it('composes override layers for both palettes and does not let an old disposer remove a replacement', () => {
  const theme = new ThemeRuntime(ctx, host)
  const old = theme.overrideTokens('desktop', { '--dsw-alias-bg-base': { light: 'old-light', dark: 'old-dark' } })
  const replacement = theme.overrideTokens('desktop', { '--dsw-alias-bg-base': { light: 'new-light', dark: 'new-dark' } })
  old()
  expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('new-light')
  theme.setTheme('dark')
  expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('new-dark')
  expect(() => theme.overrideTokens('invalid', { '--dsw-alias-bg-base': 'single-color' })).toThrow('bare string')
  replacement()
  expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBeUndefined()
})
it('projects the configured accent into both palettes from the first snapshot', () => {
  const theme = new ThemeRuntime(ctx, host)
  const accent = () => theme.getTheme().active.tokens['--dsw-alias-state-business-primary']
  expect(accent()).toBe(accentRampFor('deep-teal')[600])
  value = { preference: 'dark', accent: '#168470', fontSize: 14, codeFontSize: 14, terminalFontSize: 14,
    textFontFamily: '', codeFontFamily: '', terminalFontFamily: '' }
  adopt()
  expect(accent()).toBe(accentRampFor('#168470')[400])
})
it('writes the accent from Appearance and updates selection colors before the host echo', () => {
  const theme = new ThemeRuntime(ctx, host)
  theme.setAccent('orange')
  expect(host.set).toHaveBeenCalledExactlyOnceWith('accent', 'orange')
  expect(theme.getTheme().accent).toBe('orange')
  expect(theme.getTheme().active.tokens['--dsw-alias-link']).toBe(accentRampFor('orange')[700])
  theme.setTheme('dark')
  expect(theme.getTheme().active.tokens['--dsw-alias-link']).toBe(accentRampFor('orange')[300])
})
it('restores a valid preference when a registered active theme is removed', () => {
  const theme = new ThemeRuntime(ctx, host)
  const remove = theme.register({ id: 'custom', colorScheme: 'dark', tokens: { '--dsw-alias-bg-base': 'custom-color' } })
  theme.setTheme('custom')
  expect(theme.getTheme().active.id).toBe('custom')
  expect(() => theme.register({ id: 'custom', colorScheme: 'dark', tokens: {} })).toThrow('already registered')
  remove()
  expect(theme.getTheme().active.id).toBe('light')
})
it('validates font writes and adopts later durable settings without echoing a write', async () => {
  const theme = new ThemeRuntime(ctx, host)
  expect(() => theme.setFontSize('text', 9)).toThrow('outside')
  expect(() => theme.setFontSize('text', 14.5)).toThrow('outside')
  theme.setFontSize('text', 18)
  expect(host.set).toHaveBeenCalledExactlyOnceWith('fontSize', 18)
  await Promise.resolve()
  value = { preference: 'dark', fontSize: 16, codeFontSize: 12, terminalFontSize: 15, textFontFamily: '', codeFontFamily: '', terminalFontFamily: '' }
  adopt()
  expect(theme.getTheme().active.id).toBe('dark')
  expect(theme.getTheme().fontSizes).toEqual({ text: 16, code: 12, terminal: 15 })
  expect(host.set).toHaveBeenCalledTimes(1)
})
it('mounts all token styles for the plugin lifetime and leaves no duplicate styles after reactivation', () => {
  installThemeStyles(ctx)
  const tags = () => document.querySelectorAll('style[data-plugin="@deepseek-ai/dsh-client-ui-theme"]')
  expect(tags()).toHaveLength(8)
  // Vitest stubs CSS imports here. Byte integrity and visible token application
  // are verified against the generated client and the real Electron build.
  for (const stop of disposers.splice(0).reverse()) stop()
  expect(tags()).toHaveLength(0)
  installThemeStyles(ctx)
  expect(tags()).toHaveLength(8)
})
