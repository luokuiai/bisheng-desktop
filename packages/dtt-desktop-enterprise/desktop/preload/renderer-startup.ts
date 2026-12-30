import { ipcRenderer } from 'electron'
import { isSafeModeRenderer } from '../../../../src/main/shell/mobile-pairing'
import { DESKTOP_IPC } from '../../../../src/main/shell/window/ipc'
import { preloadProductName } from '../../../../src/preload/product-name'
import { effectiveNativeLocale, preferredDesktopLocale, type DesktopLocale } from '../../../../src/shared/desktop-locale'
import { updateText } from '../../../../src/shared/desktop-update-messages'

const installed = new WeakSet<Document>()
const loadFailure: Record<DesktopLocale, string> = {
  zh: '无法加载工作区', en: 'Could not load the workspace', ja: 'ワークスペースを読み込めませんでした',
  es: 'No se pudo cargar el espacio de trabajo', fr: 'Impossible de charger l’espace de travail',
  de: 'Der Arbeitsbereich konnte nicht geladen werden', ru: 'Не удалось загрузить рабочую область',
  pt: 'Não foi possível carregar o espaço de trabalho'
}

async function readLocale(): Promise<DesktopLocale> {
  const value: unknown = await ipcRenderer.invoke(DESKTOP_IPC.localeBootstrap)
  if (value && typeof value === 'object' && 'languages' in value && Array.isArray(value.languages)) {
    const preference = 'preference' in value && typeof value.preference === 'string' ? value.preference : undefined
    return effectiveNativeLocale(preference, value.languages.filter(lang => typeof lang === 'string')) ?? 'en'
  }
  return preferredDesktopLocale(window.navigator.languages)
}

// A missing entry script cannot mount a slot, report boot failure or finish DOMContentLoaded.
// Leave the normal frontend and its own diagnostics in charge as soon as #root has content.
export function installRendererStartup(): void {
  if (!process.isMainFrame || isSafeModeRenderer(process.argv) || installed.has(document)) return
  if (location.protocol !== 'dsh-app:' || location.host !== 'app' || !['/', '/index.html'].includes(location.pathname)) return
  installed.add(document)

  let phase: 'starting' | 'stalled' | 'failed' = 'starting'
  let locale = preferredDesktopLocale(window.navigator.languages)
  let panel: HTMLElement | undefined
  const observer = new MutationObserver(sync)
  const delay = setTimeout(sync, 1000)
  const stall = setTimeout(() => {
    phase = 'stalled'
    sync()
  }, 20000)
  window.addEventListener('pagehide', dispose, { once: true })
  window.addEventListener('error', onError, true)

  function dispose(): void {
    clearTimeout(delay)
    clearTimeout(stall)
    window.removeEventListener('pagehide', dispose)
    window.removeEventListener('error', onError, true)
    observer.disconnect()
    panel?.remove()
    panel = undefined
  }

  function onError(event: Event): void {
    const script = event.target
    if (!(script instanceof HTMLScriptElement) || script.type !== 'module' || script.parentElement !== document.head) return
    if (!/^dsh-app:\/\/app\/assets\/index-[\w-]+\.js(?:[?#].*)?$/u.test(script.src)) return
    clearTimeout(delay)
    clearTimeout(stall)
    phase = 'failed'
    sync()
  }

  function sync(): void {
    const root = document.getElementById('root')
    if (!root || !document.body) {
      observer.observe(document, { childList: true, subtree: true })
      return
    }
    if (root.firstElementChild || root.textContent?.trim()) return dispose()
    if (!panel) {
      observer.disconnect()
      observer.observe(root, { childList: true })
      panel = document.createElement('section')
      panel.id = 'dtt-renderer-startup'
      panel.setAttribute('role', 'status')
      panel.setAttribute('aria-live', 'polite')
      panel.style.cssText = 'position:fixed;inset:0;display:grid;place-content:center;justify-items:center;gap:18px;padding:32px;text-align:center;font:500 16px system-ui;color-scheme:light dark;color:CanvasText;background:Canvas'
      document.body.appendChild(panel)
      void readLocale().then(value => {
        locale = value
        render()
      }).catch(error => console.warn('[desktop-startup] Could not read language preference', error))
    }
    render()
  }

  function render(): void {
    if (!panel) return
    panel.textContent = phase === 'failed' ? loadFailure[locale] : updateText(locale, phase, { app: preloadProductName(process.argv) })
    if (phase === 'starting') return
    const retry = document.createElement('button')
    retry.type = 'button'
    retry.style.cssText = 'padding:7px 22px;border-radius:8px;font:inherit;cursor:pointer;-webkit-app-region:no-drag'
    retry.textContent = updateText(locale, 'retry')
    retry.addEventListener('click', () => {
      retry.disabled = true
      location.reload()
    }, { once: true })
    panel.appendChild(retry)
  }
}
