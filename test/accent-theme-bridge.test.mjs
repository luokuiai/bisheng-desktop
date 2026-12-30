// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { ACCENT_SHADES, accentRampFor } from '../packages/dsh-client-ui-source/ui-theme/src/accent-settings.ts'
import { bootThemeInjections } from '../packages/dsh-client-ui-source/ui-theme/src/boot-theme.ts'
import {
  ACCENT_CHANGE_EVENT,
  ACCENT_STORAGE_KEY,
  TAILWIND_RAMPS,
  applyAccent,
} from '../packages/dtt-desktop-ui/workspace/components/application/theme/accent.ts'
import { ENTERPRISE_ACCENT_SHADES, parseChatPresentation } from '../packages/dsh-desktop-enterprise/desktop/shared/enterprise-chat-view.ts'
import { ENTERPRISE_ACCENT_CSS_VARIABLES, moduleThemeScript } from '../packages/dsh-desktop-enterprise/desktop/chat-module-theme.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives/client', () => ({
  ICON_SYMBOLS: {},
  IconDarkOutlineMedium: () => null,
  IconFollowsystemOutlineMedium: () => null,
  IconLightOutlineMedium: () => null,
}))

const { ThemeRuntime } = await import('../packages/dsh-client-ui-source/ui-theme/src/client/index.ts')

const WORKSPACE_ACCENT_FALLBACKS = {
  50: '#eef8f7',
  100: '#d9f0ee',
  200: '#b5e2de',
  300: '#7ed0cb',
  400: '#28b5b8',
  500: '#14848f',
  600: '#0f6d77',
  700: '#135862',
  800: '#1a4852',
  900: '#163b44',
  950: '#14353d',
}

const WORKSPACE_ACCENT_ALIASES = {
  '--color-accent-500': '--dsh-accent-500',
  '--color-accent-600': '--dsh-accent-600',
  '--color-accent-800': '--dsh-accent-800',
}

function workspaceThemeRuntime() {
  const ctx = {
    effect: (_fn) => undefined,
    on: () => undefined,
    inject: () => undefined,
    emit: () => undefined,
  }
  const host = {
    subscribe: () => () => {},
    getSnapshot: () => ({ value: undefined }),
    set: async () => true,
  }
  return { ctx, host }
}

describe('accent theme bridge', () => {

  it('delivers the desktop accent ramp to the embedded web document', () => {
    const accent = Object.fromEntries(ENTERPRISE_ACCENT_SHADES.map(shade => [shade, shade === 600 ? [15, 17, 21] : [1, 2, 3]]))
    const script = moduleThemeScript('light', undefined, undefined, 'darwin', '/workspace', accent)
    expect(script).toContain('"--brand-600":"15 17 21"')
    expect(script).toContain('"--brand-500":"1 2 3"')
    expect(script).toContain('"--dsw-alias-state-business-primary":"rgb(15 17 21)"')
    expect(script).toContain('"--primary":')
    for (const name of ENTERPRISE_ACCENT_CSS_VARIABLES) {
      expect(script).toContain(JSON.stringify(name))
    }
    const presentation = parseChatPresentation({
      visible: true,
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      theme: 'light',
      accent,
    })
    expect(presentation.accent).toEqual(accent)
    expect(() => parseChatPresentation({
      visible: true,
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      theme: 'light',
      accent: { ...accent, 600: [300, 0, 0] },
    })).toThrow('Invalid Chat accent.')
  })
  it('projects the durable accent into workspace variables before first paint', () => {
    const [, script] = bootThemeInjections('light', 'orange')
    const ramp = accentRampFor('orange')
    expect(script.text).toBeDefined()
    for (const shade of ACCENT_SHADES) {
      expect(script.text).toContain(`document.documentElement.style.setProperty("--color-accent-${shade}", ${JSON.stringify(ramp[shade])})`)
      expect(script.text).toContain(`document.documentElement.style.setProperty("--dsh-accent-${shade}", ${JSON.stringify(ramp[shade])})`)
    }
  })

  it('updates both Harness aliases and workspace accent inputs at runtime', () => {
    const { ctx, host } = workspaceThemeRuntime()
    const theme = new ThemeRuntime(ctx, host)
    theme.setAccent('orange')
    const tokens = theme.getTheme().active.tokens
    const ramp = accentRampFor('orange')
    for (const shade of ACCENT_SHADES) {
      expect(tokens[`--color-accent-${shade}`]).toBe(ramp[shade])
      expect(tokens[`--dsh-accent-${shade}`]).toBe(ramp[shade])
    }
    expect(tokens['--dsw-alias-state-business-primary']).toBe(ramp[600])
  })

  it('projects workspace accent choices onto both roots and notifies the host bridge', () => {
    const root = document.documentElement
    const body = document.body
    const bridgeEvents = []
    const changeEvents = []
    const onBridge = event => bridgeEvents.push(event.detail)
    const onChange = event => changeEvents.push(event.detail)
    window.addEventListener('dsh-desktop:set-accent', onBridge)
    window.addEventListener(ACCENT_CHANGE_EVENT, onChange)
    try {
      applyAccent({ kind: 'preset', hue: 'violet' }, 'docs_picker')
      const ramp = TAILWIND_RAMPS.violet
      for (const shade of ACCENT_SHADES) {
        expect(root.style.getPropertyValue(`--color-accent-${shade}`)).toBe(ramp[shade])
        expect(root.style.getPropertyValue(`--dsh-accent-${shade}`)).toBe(ramp[shade])
        expect(body.style.getPropertyValue(`--color-accent-${shade}`)).toBe(ramp[shade])
        expect(body.style.getPropertyValue(`--dsh-accent-${shade}`)).toBe(ramp[shade])
      }
      expect(root.getAttribute('data-accent')).toBe('violet')
      expect(JSON.parse(localStorage.getItem(ACCENT_STORAGE_KEY)).selection).toEqual({ kind: 'preset', hue: 'violet' })
      expect(changeEvents.at(-1)).toEqual({ kind: 'preset', hue: 'violet' })
      expect(bridgeEvents.at(-1)).toMatchObject({ accent: 'violet' })

      applyAccent(null, 'docs_picker')
      expect(root.getAttribute('data-accent')).toBeNull()
      expect(root.style.getPropertyValue('--dsh-accent-600')).toBe('')
      expect(body.style.getPropertyValue('--dsh-accent-600')).toBe('')
      expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBeNull()
      expect(changeEvents.at(-1)).toBeNull()
      expect(bridgeEvents.at(-1)).toMatchObject({ accent: 'deep-teal', ramp: null })
    } finally {
      window.removeEventListener('dsh-desktop:set-accent', onBridge)
      window.removeEventListener(ACCENT_CHANGE_EVENT, onChange)
      applyAccent(null, 'docs_picker')
    }
  })

  it('drives profile activity visuals from the active accent instead of a fixed purple', async () => {
    const globals = await readFile('packages/dtt-desktop-ui/workspace/styles/globals.css', 'utf8')
    const themeCss = await readFile('packages/dtt-desktop-ui/workspace/styles/theme.css', 'utf8')
    const tokens = await readFile('packages/dtt-desktop-ui/workspace/components/application/ai-profile/tokens-chart-card.tsx', 'utf8')
    const contributions = await readFile('packages/dtt-desktop-ui/workspace/components/application/dashboard/contributions-card.tsx', 'utf8')
    expect(globals).toContain('.contributions-grid[data-accent="theme"]')
    expect(globals).toContain('--contribution-tier-2: var(--color-accent-400)')
    expect(themeCss).toContain('--color-chart-agents-bar:        var(--color-accent-300)')
    expect(themeCss).toContain('--color-chart-agents-bar-active: var(--color-accent-400)')
    expect(tokens).not.toContain('var(--color-purple-')
    expect(tokens).toContain('var(--color-accent-400)')
    expect(tokens).toContain('color="accent"')
    expect(contributions).toContain('accent = "theme"')
  })

  it('keeps the appearance settings palette aligned with the demo presets and custom picker', async () => {
    const source = await readFile('packages/dtt-desktop-ui/workspace/components/application/desktop-settings/settings-appearance.tsx', 'utf8')
    for (const label of ['深海青（默认）', '碧海青', '清透青', '科技蓝', '暮靛蓝', '暮紫', '翠玉绿', '暖杏橙']) {
      expect(source).toContain(label)
    }
    expect(source).toContain('AccentColorPickerWell')
    expect(source).toContain('TAILWIND_RAMPS[hue][500]')
    expect(source).toContain('恢复默认深海青')
  })

  it('lets workspace token aliases inherit the desktop accent while retaining defaults', async () => {
    const css = await readFile('packages/dtt-desktop-ui/workspace/styles/theme.css', 'utf8')
    for (const shade of ACCENT_SHADES) {
      const fallback = WORKSPACE_ACCENT_FALLBACKS[shade]
      const escaped = fallback.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
      expect(css).toMatch(new RegExp(`--color-accent-${shade}:\\s*var\\(--dsh-accent-${shade}, ${escaped}\\);`, 'u'))
    }
    for (const [property, source] of Object.entries(WORKSPACE_ACCENT_ALIASES)) {
      expect(css).toMatch(new RegExp(`${property}:\\s*var\\(${source}, #[0-9a-f]{6}\\);`, 'u'))
    }
  })

  it('keeps the built workspace and shared UI sheets wired to the inherited accent', async () => {
    const workspace = await readFile('node_modules/@deepseek-ai/dsh-web-frontend/dist/desktop-workspace/workspace.css', 'utf8')
    const shared = await readFile('node_modules/@deepseek-ai/dsh-web-frontend/dist/desktop-workspace/shared-ui/workspace.css', 'utf8')
    expect(workspace).toMatch(/--color-accent-50:\s*var\(--dsh-accent-50, #eef8f7\)/u)
    expect(workspace).toMatch(/--color-accent-500:\s*var\(--dsh-accent-500, #14848f\)/u)
    expect(shared).toMatch(/--color-accent-50:var\(--dsh-accent-50, var\(--color-blue-50\)\)/u)
    expect(shared).toMatch(/--color-accent-500:var\(--dsh-accent-500,/u)
  })
})
