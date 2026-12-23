import { resolve } from 'node:path'
import type { Plugin } from 'rollup'

// Rollup/Vite normalize module ids to POSIX separators, while node:path
// returns backslashes on Windows. Normalize both sides so product aliases and
// transforms apply identically on Windows and macOS/Linux.
const sourcePath = (file: string): string => resolve(file).replaceAll('\\', '/')
const normalizeId = (id: string | undefined): string => (id ?? '').replaceAll('\\', '/')

// Select only the product inputs used by the desktop entry. The adapters
// delegate to the original shell, so imports from the adapters must not alias.
const shell = sourcePath('src/main/shell/app.ts')
const productIdentity = sourcePath('packages/dtt-desktop-enterprise/desktop/product-identity.ts')
const modules = new Map([
  ['./product-patch', 'product-overlay'],
  ['./window/web-document', 'product-document'],
  ['./window/window-state', 'window-state'],
  ['./enterprise-menu', 'product-menu'],
  ['../desktop-service', 'product-diagnostics']
])
const desktopModule = (name: string): string => sourcePath(`packages/dtt-desktop-enterprise/desktop/${name}.ts`)

const copyFiles = new Set([
  'src/main/shell/menu-messages.ts',
  'src/shared/desktop-daily-messages.ts',
  'src/shared/desktop-update-messages.ts'
].map(file => sourcePath(file)))

export function desktopProduct(): Plugin & { enforce: 'pre' } {
  return {
    name: 'tantan-product',
    enforce: 'pre',
    resolveId(id, importer) {
      const importerId = normalizeId(importer)
      if (importerId === shell && id === './product-identity') return productIdentity
      const product = importerId === shell ? modules.get(id) : undefined
      return product ? desktopModule(product) : null
    },
    transform(source, id) {
      const file = normalizeId(id)
      // Windows checkouts can carry CRLF; match transforms on LF-normalized text.
      const text = source.replace(/\r\n?/gu, '\n')
      if (file === sourcePath('src/main/web-import-view.ts')) {
        return { code: text.replaceAll('DeepSeek Harness ', '').replace('Web Harness data', 'Web data'), map: null }
      }
      if (copyFiles.has(file)) {
        // Locale dictionaries only. Keep identifiers, file names and IPC untouched.
        return { code: text.replace(/\b(?:DSH Desktop|Harness)\b/gu, 'TanTan-AI'), map: null }
      }
      if (file === sourcePath('src/preload/app.ts')) {
        const importLine = "import { createFileActionsBridge } from '../../packages/dtt-desktop-enterprise/desktop/preload/file-actions'\n"
        const anchor = "contextBridge.exposeInMainWorld('dshDesktop', desktopBridge)"
        if (!text.includes(anchor)) this.error('Recheck the desktop preload bridge in the desktop entry.')
        return {
          code: importLine + text.replace(anchor, "if (appDocument) Object.assign(desktopBridge, { fileActions: createFileActionsBridge() })\n" + anchor),
          map: null
        }
      }
      if (file === sourcePath('src/preload/desktop-update-ui.ts')) {
        // Keep version switching and its keyboard focus management in the stock dialog.
        const details = /version\.textContent = `v\$\{info\.desktopVersion\} [^\n]*Harness [^\n]*\n  const hint = button\('', 'info'\)\n(?:  (?:hint|const tooltip|tooltip)\b[^\n]*\n)+  version\.append\(hint, document\.createTextNode\('\)'\)\)\n  card\.appendChild\(version\)/u
        if (!details.test(text)) this.error('Recheck the product version label in About.')
        return { code: text.replace(details, 'version.textContent = `v${info.desktopVersion}`\n  card.appendChild(version)'), map: null }
      }
      if (file === shell) {
        const detail = "const detail = (saved ? 'The desktop host stopped. A recovery report was saved.' : 'The desktop host stopped.') + crashNote"
        const localized = "const detail = (chinese ? (saved ? 'TanTan-AI 已停止运行，恢复报告已保存。' : 'TanTan-AI 已停止运行。') : (saved ? 'TanTan-AI stopped. A recovery report was saved.' : 'TanTan-AI stopped.')) + crashNote"
        if (!text.includes(detail)) this.error('Recheck the recovery copy in the desktop entry.')
        return {
          code: text.replace(detail, localized)
            .replaceAll(/desktopFileUrl\((pagePath|splashPage), \{ productName: app.getName\(\) \}\)/gu,
              "desktopFileUrl($1, { productName: app.getName(), theme: nativeTheme.shouldUseDarkColors ? 'dark' : 'light', locale: app.getLocale().toLowerCase().startsWith('zh') ? 'zh' : 'en' })")
            .replace('aboutDetail(desktopVersion, harnessVersion, locale, app.getName())', 'app.getName() + " v" + desktopVersion'),
          map: null
        }
      }
    }
  }
}
