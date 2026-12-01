// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import {
  colorIsDark,
  documentThemeIsDark,
  readDocumentThemeSignals,
  type DocumentThemeSignals
} from '../src/shared/window-theme'

function signals(overrides: Partial<DocumentThemeSignals> = {}): DocumentThemeSignals {
  return {
    htmlDarkClass: false,
    htmlDarkAttribute: false,
    bodyDarkAttribute: false,
    themeSource: '',
    colorScheme: '',
    backgrounds: [],
    prefersDark: false,
    ...overrides
  }
}

afterEach(() => {
  document.documentElement.className = ''
  document.documentElement.removeAttribute('data-ds-theme-source')
  document.body.removeAttribute('data-ds-dark-theme')
})

describe('caption overlay colour sampling', () => {
  it('reads oklab backgrounds as the palette they paint, not as sRGB channels', () => {
    // Regression: a white page resolves to oklab(); reading 0.955/-0.0004/-0.0011
    // as sRGB made the light theme look dark, so the caption glyphs were light.
    expect(colorIsDark('oklab(0.955023 -0.000427868 -0.00113777)')).toBe(false)
    expect(colorIsDark('oklab(0.24 0 0)')).toBe(true)
    expect(colorIsDark('oklch(98% 0 0)')).toBe(false)
    expect(colorIsDark('oklch(0.2 0 0)')).toBe(true)
  })

  it('keeps supporting legacy colour functions and hex', () => {
    expect(colorIsDark('rgb(255, 255, 255)')).toBe(false)
    expect(colorIsDark('rgb(21, 21, 23)')).toBe(true)
    expect(colorIsDark('hsl(0 0% 100%)')).toBe(false)
    expect(colorIsDark('hsl(0 0% 10%)')).toBe(true)
    expect(colorIsDark('#fff')).toBe(false)
    expect(colorIsDark('#151517')).toBe(true)
    expect(colorIsDark('color(srgb 1 1 1)')).toBe(false)
  })

  it('refuses to guess for transparent or unparseable colours', () => {
    expect(colorIsDark('rgba(0, 0, 0, 0)')).toBeUndefined()
    expect(colorIsDark('rgb(255 255 255 / 0)')).toBeUndefined()
    expect(colorIsDark('#ffffff00')).toBeUndefined()
    expect(colorIsDark('transparent')).toBeUndefined()
    expect(colorIsDark('var(--color-background-full)')).toBeUndefined()
    expect(colorIsDark('')).toBeUndefined()
  })
})

describe('document theme resolution', () => {
  it('treats an explicit palette marker as authoritative', () => {
    expect(documentThemeIsDark(signals({
      htmlDarkClass: true,
      colorScheme: 'light',
      backgrounds: ['rgb(255, 255, 255)']
    }))).toBe(true)
    expect(documentThemeIsDark(signals({ bodyDarkAttribute: true }))).toBe(true)
    expect(documentThemeIsDark(signals({ htmlDarkAttribute: true }))).toBe(true)
  })

  it('follows the Harness theme source before sampling colours', () => {
    expect(documentThemeIsDark(signals({
      themeSource: 'dark',
      backgrounds: ['rgb(255, 255, 255)']
    }))).toBe(true)
    expect(documentThemeIsDark(signals({
      themeSource: 'light',
      backgrounds: ['rgb(0, 0, 0)']
    }))).toBe(false)
  })

  it('uses color-scheme only when it names a single appearance', () => {
    expect(documentThemeIsDark(signals({ colorScheme: 'dark' }))).toBe(true)
    expect(documentThemeIsDark(signals({ colorScheme: 'light' }))).toBe(false)
    expect(documentThemeIsDark(signals({
      colorScheme: 'light dark',
      backgrounds: ['rgb(255, 255, 255)']
    }))).toBe(false)
  })

  it('skips transparent surfaces and falls back to the system preference', () => {
    expect(documentThemeIsDark(signals({
      backgrounds: ['rgba(0, 0, 0, 0)', 'rgb(0, 0, 0)']
    }))).toBe(true)
    expect(documentThemeIsDark(signals({ prefersDark: true }))).toBe(true)
    expect(documentThemeIsDark(signals())).toBe(false)
  })
})

describe('reading theme signals from the document', () => {
  it('reports the markers the workspace and Harness publish', () => {
    document.documentElement.className = 'dark'
    document.documentElement.setAttribute('data-ds-theme-source', 'dark')
    document.body.setAttribute('data-ds-dark-theme', '')

    const read = readDocumentThemeSignals(document)
    expect(read.htmlDarkClass).toBe(true)
    expect(read.themeSource).toBe('dark')
    expect(read.bodyDarkAttribute).toBe(true)
    expect(documentThemeIsDark(read)).toBe(true)
  })

  it('reports a light workspace without mistaking it for dark', () => {
    const read = readDocumentThemeSignals(document)
    expect(read.htmlDarkClass).toBe(false)
    expect(read.bodyDarkAttribute).toBe(false)
    expect(documentThemeIsDark(read)).toBe(false)
  })
})
