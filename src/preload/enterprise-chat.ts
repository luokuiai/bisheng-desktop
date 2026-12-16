import { contextBridge, ipcRenderer } from 'electron'
import { observeEnterpriseModals } from './enterprise-modal'

let modals: ReturnType<typeof observeEnterpriseModals> | undefined
let navigationToggle: HTMLButtonElement | undefined
const showNavigationToggle = (_event: Electron.IpcRendererEvent, locale: unknown): void => {
  if (!navigationToggle) return
  const label = locale === 'zh' ? '展开导航栏' : 'Expand navigation'
  if (navigationToggle.title !== label) {
    navigationToggle.title = label
    navigationToggle.setAttribute('aria-label', label)
  }
  const visible = locale === 'zh' || locale === 'en'
  navigationToggle.hidden = !visible
  document.documentElement.toggleAttribute('data-dsh-module-navigation-toggle', visible)
}
const refreshModals = (): void => modals?.refresh()
window.addEventListener('DOMContentLoaded', () => {
  if (process.platform === 'darwin') {
    const captionDrag = document.createElement('div')
    captionDrag.id = 'dsh-module-caption-drag'
    captionDrag.hidden = true
    captionDrag.setAttribute('aria-hidden', 'true')
    document.body.prepend(captionDrag)
    navigationToggle = document.createElement('button')
    navigationToggle.id = 'dsh-module-navigation-toggle'
    navigationToggle.type = 'button'
    navigationToggle.hidden = true
    navigationToggle.setAttribute('aria-expanded', 'false')
    navigationToggle.innerHTML = '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24"><path d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5ZM9 5v14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    navigationToggle.addEventListener('click', event => {
      if (event.isTrusted && !navigationToggle?.hidden) ipcRenderer.send('enterprise-chat:expand-workspace-navigation', { path: window.location.pathname })
    })
    document.body.append(navigationToggle)
    ipcRenderer.on('enterprise-chat:navigation-toggle', showNavigationToggle)
  }
  modals = observeEnterpriseModals(open => ipcRenderer.send('enterprise-chat:modal', { open, path: window.location.pathname }))
  ipcRenderer.on('enterprise-chat:sync-modal', refreshModals)
}, { once: true })
window.addEventListener('pagehide', () => {
  modals?.dispose()
  ipcRenderer.removeListener('enterprise-chat:sync-modal', refreshModals)
  ipcRenderer.removeListener('enterprise-chat:navigation-toggle', showNavigationToggle)
  navigationToggle?.remove()
}, { once: true })

/** Presentation-only channel. Remote Chat receives no local execution or account APIs. */
contextBridge.exposeInMainWorld('dshChatPresentation', Object.freeze({
  reportNavigation(navigation: unknown): void {
    ipcRenderer.send('enterprise-chat:navigation', { navigation, path: window.location.pathname })
  },
  reportKnowledgeDialog(open: unknown): void {
    if (typeof open === 'boolean') refreshModals()
  },
  reportLanding(landing: unknown): void {
    if (typeof landing === 'boolean') ipcRenderer.send('enterprise-chat:landing', { landing, path: window.location.pathname })
  },
  reportWorkspaceDock(open: unknown): void {
    if (typeof open === 'boolean') ipcRenderer.send('enterprise-chat:workspace-dock', { open, path: window.location.pathname })
  },
  reportSettings(section: unknown): void {
    ipcRenderer.send('enterprise-chat:settings-ready', { section, path: window.location.pathname })
  },
  requestSettingsClose(): void {
    ipcRenderer.send('enterprise-chat:settings-close', { path: window.location.pathname })
  },
  requestSettingsFocus(direction: unknown): void {
    if (direction === 'previous' || direction === 'next') ipcRenderer.send('enterprise-chat:settings-focus', { direction, path: window.location.pathname })
  }
}))
