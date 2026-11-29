/**
 * Colour and theme evidence used by the Windows caption overlay.
 *
 * The renderer resolves its palette through CSS variables that may serialize to
 * `oklab()`/`oklch()` (Tailwind v4 and colour-mix recipes), not only `rgb()`.
 * Reading those channels as sRGB made a white page look dark, so the native
 * caption glyphs were painted light-on-light. Everything here works on plain
 * serializable data so the main process and the preload reach the same verdict.
 */

export interface DocumentThemeSignals {
  /** Tailwind-style `html.dark` marker used by the desktop workspace pages. */
  htmlDarkClass: boolean
  /** Upstream Harness palette marker, read from the root element. */
  htmlDarkAttribute: boolean
  /** Upstream Harness palette marker, read from the body element. */
  bodyDarkAttribute: boolean
  /** Harness writes its resolved preference here (`light`, `dark` or `system`). */
  themeSource: string
  /** Computed `color-scheme` of the root element (`light`, `dark`, `light dark`, ...). */
  colorScheme: string
  /** Painted document backgrounds in cascade order: body first, then root. */
  backgrounds: readonly string[]
  /** Operating-system preference, used only when the document says nothing. */
  prefersDark: boolean
}

const COLOR_NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%?/gi
const COLOR_CALL = /^([a-z-]+)\(([^)]*)\)$/

function component(token: string | undefined, fullScale: number): number | undefined {
  if (token === undefined) return undefined
  const value = Number.parseFloat(token)
  if (!Number.isFinite(value)) return undefined
  return token.endsWith('%') ? (value / 100) * fullScale : value
}

function alpha(token: string | undefined): number | undefined {
  if (token === undefined) return undefined
  const value = Number.parseFloat(token)
  if (!Number.isFinite(value)) return undefined
  return token.endsWith('%') ? value / 100 : value
}

function luminance(red: number, green: number, blue: number): number {
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function hexIsDark(value: string): boolean | undefined {
  const hex = value.slice(1)
  const channels = hex.length === 3 || hex.length === 4
    ? [...hex].map((channel) => channel + channel)
    : hex.match(/../g) ?? []
  if (channels.length !== 3 && channels.length !== 4) return undefined
  if (channels.length === 4 && Number.parseInt(channels[3] ?? '', 16) === 0) return undefined
  const [red = '', green = '', blue = ''] = channels
  const [r, g, b] = [red, green, blue].map((channel) => Number.parseInt(channel, 16))
  if (r === undefined || g === undefined || b === undefined) return undefined
  if (![r, g, b].every(Number.isFinite)) return undefined
  return luminance(r / 255, g / 255, b / 255) < 0.5
}

/**
 * Classifies a CSS colour as dark or light. Returns `undefined` when the value
 * carries no usable luminance, including fully transparent colours: those paint
 * nothing and the caller must look at the next surface in the cascade.
 */
export function colorIsDark(color: string): boolean | undefined {
  const value = color.trim().toLowerCase()
  if (value === '' || value === 'transparent' || value === 'none') return undefined
  if (value.startsWith('#')) return hexIsDark(value)

  const call = COLOR_CALL.exec(value)
  if (call === null) return undefined
  const fn = call[1] ?? ''
  const body = call[2] ?? ''
  const slash = body.indexOf('/')
  const channelText = slash === -1 ? body : body.slice(0, slash)
  const tokens = channelText.match(COLOR_NUMBER) ?? []
  // Modern syntax separates alpha with `/`; legacy `rgba(a, b, c, d)` and
  // `hsla(...)` put it in the fourth channel slot.
  const alphaToken = slash === -1 ? tokens[3] : body.slice(slash + 1)
  if (alpha(alphaToken) === 0) return undefined

  switch (fn) {
    case 'rgb':
    case 'rgba': {
      const red = component(tokens[0], 255)
      const green = component(tokens[1], 255)
      const blue = component(tokens[2], 255)
      if (red === undefined || green === undefined || blue === undefined) return undefined
      return luminance(red / 255, green / 255, blue / 255) < 0.5
    }
    case 'oklab':
    case 'oklch': {
      // Lightness is 0..1 (or a percentage).
      const lightness = component(tokens[0], 1)
      return lightness === undefined ? undefined : lightness < 0.5
    }
    case 'lab':
    case 'lch': {
      // Lightness is 0..100 (or a percentage).
      const lightness = component(tokens[0], 100)
      return lightness === undefined ? undefined : lightness < 50
    }
    case 'hsl':
    case 'hsla': {
      const lightness = component(tokens[2], 100)
      return lightness === undefined ? undefined : lightness < 50
    }
    case 'color': {
      const red = component(tokens[0], 1)
      const green = component(tokens[1], 1)
      const blue = component(tokens[2], 1)
      if (red === undefined || green === undefined || blue === undefined) return undefined
      return luminance(red, green, blue) < 0.5
    }
    default:
      return undefined
  }
}

/**
 * Decides whether the rendered document is dark.
 *
 * Explicit palette markers win over painted colours: the desktop workspace
 * mirrors the active Harness palette onto `html.dark`, and Harness publishes
 * `data-ds-dark-theme`/`data-ds-theme-source`. Colour sampling is only the
 * fallback for documents that paint a theme without publishing one.
 */
export function documentThemeIsDark(signals: DocumentThemeSignals): boolean {
  if (signals.htmlDarkClass || signals.htmlDarkAttribute || signals.bodyDarkAttribute) return true
  if (signals.themeSource === 'dark') return true
  if (signals.themeSource === 'light') return false
  if (signals.colorScheme === 'dark') return true
  if (signals.colorScheme === 'light') return false
  for (const background of signals.backgrounds) {
    const dark = colorIsDark(background)
    if (dark !== undefined) return dark
  }
  return signals.prefersDark
}

/**
 * Reads theme evidence from a live document. Kept free of imports so the main
 * process can inject it into the page through `Function.prototype.toString`.
 */
export function readDocumentThemeSignals(document: Document): DocumentThemeSignals {
  const root = document.documentElement
  const view = document.defaultView
  const body = document.body
  const rootStyle = view?.getComputedStyle(root)
  const bodyStyle = body === null || view === null ? undefined : view.getComputedStyle(body)
  return {
    htmlDarkClass: root.classList.contains('dark'),
    htmlDarkAttribute: root.hasAttribute('data-ds-dark-theme'),
    bodyDarkAttribute: body !== null && body.hasAttribute('data-ds-dark-theme'),
    themeSource: root.getAttribute('data-ds-theme-source') ?? '',
    colorScheme: rootStyle?.colorScheme ?? '',
    backgrounds: [bodyStyle?.backgroundColor ?? '', rootStyle?.backgroundColor ?? ''],
    prefersDark: view?.matchMedia?.('(prefers-color-scheme: dark)')?.matches ?? false
  }
}
