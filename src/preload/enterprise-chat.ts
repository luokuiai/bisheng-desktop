import { contextBridge, ipcRenderer } from 'electron'
import { observeEnterpriseModals } from './enterprise-modal'
import { ENTERPRISE_PLUGIN_CENTER_CHANNEL, WORKSPACE_PLUGIN_CATALOG_CHANGED, type EnterprisePluginAction } from '../shared/enterprise-plugin-center'

let modals: ReturnType<typeof observeEnterpriseModals> | undefined
const refreshModals = (): void => modals?.refresh()
window.addEventListener('DOMContentLoaded', () => {
  if (process.platform === 'darwin') {
    const captionDrag = document.createElement('div')
    captionDrag.id = 'dsh-module-caption-drag'
    captionDrag.hidden = true
    captionDrag.setAttribute('aria-hidden', 'true')
    document.body.prepend(captionDrag)
  }
  modals = observeEnterpriseModals(open => ipcRenderer.send('enterprise-chat:modal', { open, path: window.location.pathname }))
  ipcRenderer.on('enterprise-chat:sync-modal', refreshModals)
}, { once: true })
window.addEventListener('pagehide', () => {
  modals?.dispose()
  ipcRenderer.removeListener('enterprise-chat:sync-modal', refreshModals)
}, { once: true })

/** The guest gets presentation and scoped enterprise plugin controls. */
contextBridge.exposeInMainWorld('dshChatPresentation', Object.freeze({
  readPluginCatalog: () => ipcRenderer.invoke(ENTERPRISE_PLUGIN_CENTER_CHANNEL),
  changePlugin: (id: string, action: EnterprisePluginAction, options?: { versionId?: string, confirmed?: boolean }) =>
    ipcRenderer.invoke(ENTERPRISE_PLUGIN_CENTER_CHANNEL, {
      id, action,
      ...(options?.versionId !== undefined ? { versionId: options.versionId } : {}),
      ...(options?.confirmed !== undefined ? { confirmed: options.confirmed } : {}),
    }),
  onPluginCatalogChanged: (listener: () => void): (() => void) => {
    if (typeof listener !== 'function') throw new TypeError('Plugin catalog listener must be a function.')
    const receive = (): void => listener()
    ipcRenderer.on(WORKSPACE_PLUGIN_CATALOG_CHANGED, receive)
    return () => { ipcRenderer.removeListener(WORKSPACE_PLUGIN_CATALOG_CHANGED, receive) }
  },
  reportNavigation(navigation: unknown): void {
    ipcRenderer.send('enterprise-chat:navigation', { navigation, path: window.location.pathname })
  },
  requestHostWork(request: unknown): void {
    if (!request || typeof request !== 'object') return
    const value = request as Record<string, unknown>
    if (typeof value.prompt !== 'string' || !value.prompt.trim()) return
    const prompt = value.prompt.trim().slice(0, 20000)
    if (!prompt) return
    ipcRenderer.send('enterprise-chat:guest-open-work', {
      path: window.location.pathname,
      prompt,
      send: value.send !== false,
    })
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
