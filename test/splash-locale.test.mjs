import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'

const html = readFileSync(new URL('../build/splash.html', import.meta.url), 'utf8')

function page(productName) {
  const query = new URLSearchParams()
  if (productName !== undefined) query.set('productName', productName)
  return new JSDOM(html, {
    url: `file:///desktop/splash.html?${query}`,
    runScripts: 'dangerously'
  })
}

describe('startup splash page', () => {
  it('uses the default DSH Desktop label when productName is omitted', () => {
    const dom = page(undefined)
    try {
      const doc = dom.window.document
      expect(doc.title).toBe('DSH Desktop')
      expect(doc.querySelector('main')?.getAttribute('aria-label')).toBe('DSH Desktop')
      expect(doc.querySelector('img.mark')?.getAttribute('src')).toBe('startup-whale.gif')
    } finally { dom.window.close() }
  })

  it('applies the productName query parameter to title and main aria-label', () => {
    const dom = page('TanTan-AI')
    try {
      const doc = dom.window.document
      expect(doc.title).toBe('TanTan-AI')
      expect(doc.querySelector('main')?.getAttribute('aria-label')).toBe('TanTan-AI')
    } finally { dom.window.close() }
  })

  it('passes the active Desktop locale from the splash navigation entry', () => {
    const main = readFileSync(new URL('../src/main/index.ts', import.meta.url), 'utf8')
    expect(/loadDesktopResource\(window, desktopResourcePath\('splash\.html'\),\s*\{\s*query:\s*\{[^}]*locale:\s*harnessLocale\(\)/u.test(main)).toBe(true)
  })

  it('registers the synchronous storage handler before any startup window can load', () => {
    const main = readFileSync(new URL('../src/main/index.ts', import.meta.url), 'utf8')
    const bootstrap = main.slice(main.indexOf('async function bootstrap()'))
    expect(main).toMatch(/function registerHarnessHandlers\(\)[\s\S]*?ipcMain\.on\('dsh:storage-load-sync'/u)
    expect(bootstrap).toMatch(/registerHarnessHandlers\(\)\s+createWindow\(\)\s+try\s*\{\s*enterpriseDesktop = await startEnterpriseDesktop/u)
  })
})
