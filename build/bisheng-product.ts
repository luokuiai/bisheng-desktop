import { resolve } from 'node:path'
import type { Plugin } from 'rollup'

// Select only the product inputs used by the desktop entry. The adapters
// delegate to the original shell, so imports from the adapters must not alias.
const shell = resolve('src/main/shell/app.ts')
const productIdentity = resolve('packages/dtt-desktop-enterprise/desktop/product-identity.ts')
const modules = new Map([
  ['./product-patch', 'product-overlay'],
  ['./window/web-document', 'product-document'],
  ['./window/window-state', 'window-state'],
  ['./enterprise-menu', 'product-menu'],
  ['../desktop-service', 'product-diagnostics']
])

const copyFiles = new Set([
  'src/main/shell/menu-messages.ts',
  'src/shared/desktop-daily-messages.ts',
  'src/shared/desktop-update-messages.ts'
].map(file => resolve(file)))

export function desktopProduct(): Plugin & { enforce: 'pre' } {
  return {
    name: 'tantan-product',
    enforce: 'pre',
    resolveId(id, importer) {
      if (importer === shell && id === './product-identity') return productIdentity
      const product = importer === shell && modules.get(id)
      return product ? resolve('packages/dtt-desktop-enterprise/desktop', product + '.ts') : null
    },
    transform(source, id) {
      if (id === resolve('src/main/web-import-view.ts')) {
        return { code: source.replaceAll('DeepSeek Harness ', '').replace('Web Harness data', 'Web data'), map: null }
      }
      if (copyFiles.has(id)) {
        // Locale dictionaries only. Keep identifiers, file names and IPC untouched.
        return { code: source.replace(/\b(?:DSH Desktop|Harness)\b/gu, 'TanTan-AI'), map: null }
      }
      if (id === resolve('src/preload/desktop-update-ui.ts')) {
        // Keep version switching and its keyboard focus management in the stock dialog.
        const details = /version\.textContent = `v\$\{info\.desktopVersion\} [^\n]*Harness [^\n]*\n  const hint = button\('', 'info'\)\n(?:  (?:hint|const tooltip|tooltip)\b[^\n]*\n)+  version\.append\(hint, document\.createTextNode\('\)'\)\)\n  card\.appendChild\(version\)/u
        if (!details.test(source)) this.error('Recheck the product version label in About.')
        return { code: source.replace(details, 'version.textContent = `v${info.desktopVersion}`\n  card.appendChild(version)'), map: null }
      }
      if (id === shell) {
        const detail = "const detail = (saved ? 'The desktop host stopped. A recovery report was saved.' : 'The desktop host stopped.') + crashNote"
        const localized = "const detail = (chinese ? (saved ? 'TanTan-AI 已停止运行，恢复报告已保存。' : 'TanTan-AI 已停止运行。') : (saved ? 'TanTan-AI stopped. A recovery report was saved.' : 'TanTan-AI stopped.')) + crashNote"
        if (!source.includes(detail)) this.error('Recheck the recovery copy in the desktop entry.')
        return {
          code: source.replace(detail, localized)
            .replaceAll(/desktopFileUrl\((pagePath|splashPage), \{ productName: app.getName\(\) \}\)/gu,
              "desktopFileUrl($1, { productName: app.getName(), theme: nativeTheme.shouldUseDarkColors ? 'dark' : 'light', locale: app.getLocale().toLowerCase().startsWith('zh') ? 'zh' : 'en' })")
            .replace('aboutDetail(desktopVersion, harnessVersion, locale, app.getName())', 'app.getName() + " v" + desktopVersion'),
          map: null
        }
      }
    }
  }
}
