import { resolve } from 'node:path'
import type { Plugin } from 'rollup'
import { adaptUpdateUi } from './bisheng-update-ui'

// Rollup/Vite normalize module ids to POSIX separators, while node:path
// returns backslashes on Windows. Normalize both sides so product aliases and
// transforms apply identically on Windows and macOS/Linux.
const sourcePath = (file: string): string => resolve(file).replaceAll('\\', '/')
const normalizeId = (id: string | undefined): string => (id ?? '').replaceAll('\\', '/')

// Select only the product inputs used by the desktop entry. The adapters
// delegate to the original shell, so imports from the adapters must not alias.
const shell = sourcePath('src/main/shell/app.ts')
const mobileWindow = sourcePath('src/main/shell/mobile-window.ts')
const updateManager = sourcePath('src/main/update/update-manager.ts')
const enterpriseChat = sourcePath('packages/dsh-desktop-enterprise/desktop/chat-view.ts')
const productIdentity = sourcePath('packages/dtt-desktop-enterprise/desktop/product-identity.ts')
const modules = new Map([
  ['./product-patch', 'product-overlay'],
  ['./safe-mode-manager', 'safe-mode-manager'],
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
      if (importerId === enterpriseChat && id === './settings-view') {
        return desktopModule('message-settings-view')
      }
      if (importerId === mobileWindow && id === './mobile-pairing') {
        return desktopModule('mobile-pairing')
      }
      if (importerId === updateManager && id === './update-state') {
        return desktopModule('update-consent')
      }
      if (importerId === shell && id === './product-identity') return productIdentity
      const product = importerId === shell ? modules.get(id) : undefined
      return product ? desktopModule(product) : null
    },
    transform(source, id) {
      const file = normalizeId(id)
      // Windows checkouts can carry CRLF; match transforms on LF-normalized text.
      const text = source.replace(/\r\n?/gu, '\n')
      if (file === updateManager) {
        // Keep the lock and transfer in the upstream manager. The product
        // reducer needs its actual token, including during cancellation.
        const seams = [
          ['status = reduceUpdateStatus(status, event)', 'status = reduceUpdateStatus(status, event, activeDownload)'],
          ["autoUpdater.on('update-downloaded', (info) => {", `autoUpdater.on('update-downloaded', (info) => {
    if (!activeDownload || activeDownload.cancelled || status.phase !== 'downloading') return`],
          ['if (downloading || (!manual', `if (manual && downloading && activeDownload?.cancelled) return recheckAfterDownload(() => checkForUpdates(true, reason))
  if (downloading || (!manual`],
          ['    downloading = false\n', '    downloading = false\n    finishDownload()\n'],
          ['  skippedVersion = version\n', '  if (status.availableVersion && status.availableVersion !== version) return getUpdateStatus()\n  skippedVersion = version\n']
        ] as const
        let code = text
        for (const [anchor, replacement] of seams) {
          if (code.split(anchor).length !== 2) this.error('Recheck the update lifecycle in the desktop manager.')
          code = code.replace(anchor, replacement)
        }
        return { code: "import { finishDownload, recheckAfterDownload } from './update-state'\n" + code, map: null }
      }
      if (file === sourcePath('src/main/web-import-view.ts')) {
        return { code: text.replaceAll('DeepSeek Harness ', '').replace('Web Harness data', 'Web data'), map: null }
      }
      if (copyFiles.has(file)) {
        // Locale dictionaries only. Keep identifiers, file names and IPC untouched.
        return { code: text.replace(/\b(?:DSH Desktop|Harness)\b/gu, 'TanTan-AI'), map: null }
      }
      if (file === sourcePath('src/preload/app.ts')) {
        const imports = [
          "import { createFileActionsBridge } from '../../packages/dtt-desktop-enterprise/desktop/preload/file-actions'",
          "import { installRendererStartup } from '../../packages/dtt-desktop-enterprise/desktop/preload/renderer-startup'"
        ]
        const anchor = "contextBridge.exposeInMainWorld('dshDesktop', desktopBridge)"
        if (text.split(anchor).length !== 2) this.error('Recheck the desktop preload bridge in the desktop entry.')
        const setup = [
          'if (appDocument && process.isMainFrame && !isSafeModeRenderer(process.argv)) installRendererStartup()',
          'if (appDocument) Object.assign(desktopBridge, { fileActions: createFileActionsBridge() })',
          anchor
        ]
        return {
          code: [...imports, text.replace(anchor, setup.join('\n'))].join('\n'),
          map: null
        }
      }
      if (file === sourcePath('src/preload/desktop-update-ui.ts')) {
        // Keep version switching and its keyboard focus management in the stock dialog.
        const details = /version\.textContent = `v\$\{info\.desktopVersion\} [^\n]*Harness [^\n]*\n  const hint = button\('', 'info'\)\n(?:  (?:hint|const tooltip|tooltip)\b[^\n]*\n)+  version\.append\(hint, document\.createTextNode\('\)'\)\)\n  card\.appendChild\(version\)/u
        if (!details.test(text)) this.error('Recheck the product version label in About.')
        return { code: adaptUpdateUi(text.replace(details, 'version.textContent = `v${info.desktopVersion}`\n  card.appendChild(version)')), map: null }
      }
      if (file === shell) {
        // Only the primary desktop window owns the native editing menu.
        const primary = '  desktopWindow = window\n'
        if (text.split(primary).length !== 2 || text.includes('installContextMenu')) this.error('Recheck native context menu registration in the desktop entry.')
        const contextMenu = "import { installContextMenu } from '../context-menu'\n"
        const safeMode = 'void runSafeModeManager({'
        if (!text.includes(safeMode)) this.error('Recheck the Safe Mode manager in the desktop entry.')
        const detail = "const detail = (saved ? 'The desktop host stopped. A recovery report was saved.' : 'The desktop host stopped.') + crashNote"
        const localized = "const detail = (chinese ? (saved ? 'TanTan-AI 已停止运行，恢复报告已保存。' : 'TanTan-AI 已停止运行。') : (saved ? 'TanTan-AI stopped. A recovery report was saved.' : 'TanTan-AI stopped.')) + crashNote"
        if (!text.includes(detail)) this.error('Recheck the recovery copy in the desktop entry.')
        return {
          code: contextMenu + text.replace(detail, localized)
            .replace(primary, primary + '  installContextMenu(window, () => legacyLocale(menuLocale))\n')
            .replace(safeMode, 'void runSafeModeManager(window.webContents, {')
            .replaceAll(/desktopFileUrl\((pagePath|splashPage), \{ productName: app.getName\(\) \}\)/gu,
              "desktopFileUrl($1, { productName: app.getName(), theme: nativeTheme.shouldUseDarkColors ? 'dark' : 'light', locale: app.getLocale().toLowerCase().startsWith('zh') ? 'zh' : 'en' })")
            .replace('aboutDetail(desktopVersion, harnessVersion, locale, app.getName())', 'app.getName() + " v" + desktopVersion'),
          map: null
        }
      }
    }
  }
}
