// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { ACCENT_SHADES, accentRampFor } from '../packages/dsh-client-ui-source/ui-theme/src/accent-settings.ts'
import { bootThemeInjections } from '../packages/dsh-client-ui-source/ui-theme/src/boot-theme.ts'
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
