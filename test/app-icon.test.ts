// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { createAppIcon, mountAppIconTheme } from '../src/preload/app-icon'
import lightArtwork from '../build/app-icon.svg?raw'
import darkArtwork from '../build/app-icon-dark.svg?raw'

const svgFor = (artwork: string) => new DOMParser().parseFromString(artwork, 'image/svg+xml').documentElement

const disposers: Array<() => void> = []

afterEach(() => {
  disposers.splice(0).forEach(dispose => dispose())
  document.body.replaceChildren()
  document.documentElement.removeAttribute('style')
})

it.each([
  ['light', lightArtwork],
  ['dark', darkArtwork]
])('creates the %s artwork from the resolved application theme', (colorScheme, artwork) => {
  document.documentElement.style.colorScheme = colorScheme
  const icon = createAppIcon(document)
  expect(icon.getAttribute('aria-hidden')).toBe('true')
  expect(icon.querySelector('title')?.textContent).toContain('TanTan-AI')
  expect(icon.querySelector('svg')?.isEqualNode(svgFor(artwork))).toBe(true)
})

it('updates only owned icons on theme changes and preserves progress and cleanup', async () => {
  document.documentElement.style.colorScheme = 'light'
  const notification = document.createElement('div')
  const about = document.createElement('div')
  const notificationRoot = notification.attachShadow({ mode: 'open' })
  const aboutRoot = about.attachShadow({ mode: 'open' })
  const outside = createAppIcon(document)
  const icon = createAppIcon(document)
  const spinner = document.createElement('span')
  spinner.className = 'spinner'
  icon.append(spinner)
  notificationRoot.append(icon)
  aboutRoot.append(createAppIcon(document))
  document.body.append(notification, about, outside)
  const dispose = mountAppIconTheme(document, () => [notificationRoot, aboutRoot])
  disposers.push(dispose)
  const originalSvg = icon.querySelector('svg')
  document.documentElement.style.setProperty('--layout-width', '300px')
  await Promise.resolve()
  expect(icon.querySelector('svg')).toBe(originalSvg)
  document.documentElement.style.colorScheme = 'dark'
  await Promise.resolve()
  expect(icon.querySelector('svg')?.isEqualNode(svgFor(darkArtwork))).toBe(true)
  expect(aboutRoot.querySelector('svg')?.isEqualNode(svgFor(darkArtwork))).toBe(true)
  expect(icon.querySelector('svg')).not.toBe(originalSvg)
  expect(outside.querySelector('svg')?.isEqualNode(svgFor(lightArtwork))).toBe(true)
  expect(icon.querySelector('.spinner')).toBe(spinner)
  document.documentElement.style.colorScheme = 'light'
  await Promise.resolve()
  expect(icon.querySelector('svg')?.isEqualNode(svgFor(lightArtwork))).toBe(true)
  dispose()
  document.documentElement.style.colorScheme = 'dark'
  await Promise.resolve()
  expect(icon.querySelector('svg')?.isEqualNode(svgFor(lightArtwork))).toBe(true)
})
