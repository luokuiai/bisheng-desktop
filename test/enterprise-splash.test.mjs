import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { loadConfigFromFile } from 'electron-vite'
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'

const html = readFileSync(new URL('../build/bisheng-splash.html', import.meta.url), 'utf8')

describe('TanTan-AI startup page', () => {
  it('uses the branded source in development and the mapped resource when packaged', async () => {
    const { config } = await loadConfigFromFile({ command: 'build', mode: 'production' })
    const plugin = config.main.plugins.find(entry => entry.name === 'enterprise-splash')
    const shell = fileURLToPath(new URL('../src/main/shell/app.ts', import.meta.url))
    const source = readFileSync(shell, 'utf8')
    const { code } = plugin.transform(source, shell)
    const declaration = code.match(/^\s*const splashPage = .+$/m)[0]
    const { build } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    const resource = build.extraResources.find(entry => entry.to === 'splash.html')
    for (const isPackaged of [false, true]) {
      const page = runInNewContext(`${declaration}\nsplashPage`, {
        app: { isPackaged },
        packagedPagePath: name => isPackaged ? name : `build/${name}`
      })
      expect(page).toBe(isPackaged ? resource.to : resource.from)
    }
  })

  it.each([
    ['zh', 'light', 'zh-CN', '正在启动 TanTan-AI'],
    ['en', 'dark', 'en', 'Starting TanTan-AI']
  ])('renders the branding and status in %s with the %s theme', (locale, theme, lang, copy) => {
    const { window } = new JSDOM(html, {
      url: `file:///resources/splash.html?locale=${locale}&theme=${theme}&productName=TanTan-AI%20Dev`,
      runScripts: 'dangerously'
    })
    try {
      const { document } = window
      expect(document.title).toBe('TanTan-AI Dev')
      expect(document.documentElement.lang).toBe(lang)
      expect(document.documentElement.dataset.theme).toBe(theme)
      expect(document.querySelector('h1')?.textContent).toBe(copy + ' Dev')
      window.dispatchEvent(new window.Event('tantan-keychain'))
      expect(document.getElementById('status').textContent).toContain(locale === 'zh' ? '钥匙串' : 'Keychain')
      expect(document.querySelector('img')?.src).toBe('file:///resources/icon.png')
    } finally {
      window.close()
    }
  })
})
