import { contextBridge, ipcRenderer } from 'electron'
import { applyChatBrand } from '../../../dtt-desktop-enterprise/desktop/chat-brand'
import { enterpriseChatPathname } from '../shared/enterprise-chat-path'
import { observeEnterpriseModals } from './enterprise-modal'

const basePath = decodeURIComponent(process.argv.find(value => value.startsWith('--dsh-enterprise-base-path='))?.slice('--dsh-enterprise-base-path='.length) ?? '/')
const pathname = (): string => enterpriseChatPathname(window.location.pathname, basePath)

// The parser has run brand-runtime.js at interactive, before deferred modules.
// A DOMContentLoaded listener would race the web client's i18n initialization.
if (process.isMainFrame && /^\/workspace(?:\/|$)/u.test(pathname())) {
  document.addEventListener('readystatechange', () => {
    if (document.readyState !== 'interactive' || !/^\/workspace(?:\/|$)/u.test(pathname())) return
    try {
      contextBridge.executeInMainWorld({ func: applyChatBrand })
    } catch {
      console.warn('[enterprise-chat] brand_bridge_failed')
    }
  }, { once: true })
}

let modals: ReturnType<typeof observeEnterpriseModals> | undefined
let navigationToggle: HTMLButtonElement | undefined
const chatDraftListeners = new Set<(prompt: string) => void>()
let pendingChatDraft: string | undefined
const receiveChatDraft = (prompt: unknown): void => {
  if (typeof prompt !== 'string' || !prompt.trim()) return
  if (chatDraftListeners.size === 0) { pendingChatDraft = prompt; return }
  for (const listener of [...chatDraftListeners]) {
    try { listener(prompt) } catch { /* A page listener must not break the preload bridge. */ }
  }
}
ipcRenderer.on('enterprise-chat:chat-draft', (_event, prompt: unknown) => receiveChatDraft(prompt))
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
      if (event.isTrusted && !navigationToggle?.hidden) ipcRenderer.send('enterprise-chat:expand-workspace-navigation', { path: pathname() })
    })
    document.body.append(navigationToggle)
    ipcRenderer.on('enterprise-chat:navigation-toggle', showNavigationToggle)
  }
  modals = observeEnterpriseModals(
    open => ipcRenderer.send('enterprise-chat:modal', { open, path: pathname() }),
    closing => ipcRenderer.send('enterprise-chat:modal-motion', { closing, path: pathname() })
  )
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
  onProfileChanged(listener: unknown): () => void {
    if (typeof listener !== 'function') throw new TypeError('Profile listener must be a function.')
    const receive = (): void => { (listener as () => void)() }
    ipcRenderer.on('enterprise-chat:profile-changed', receive)
    return () => { ipcRenderer.removeListener('enterprise-chat:profile-changed', receive) }
  },
  onProjectsChanged(listener: unknown): () => void {
    if (typeof listener !== 'function') throw new TypeError('Project listener must be a function.')
    const receive = (): void => { listener() }
    ipcRenderer.on('enterprise-chat:projects-changed', receive)
    return () => ipcRenderer.removeListener('enterprise-chat:projects-changed', receive)
  },
  onConversationRenamed(listener: unknown): () => void {
    if (typeof listener !== 'function') throw new TypeError('Rename listener must be a function.')
    const receive = (_event: Electron.IpcRendererEvent, detail: unknown): void => {
      const id = detail && typeof detail === 'object' ? (detail as { conversationId?: unknown }).conversationId : undefined
      if (typeof id === 'string') listener(id)
    }
    ipcRenderer.on('enterprise-chat:conversation-renamed', receive)
    return () => ipcRenderer.removeListener('enterprise-chat:conversation-renamed', receive)
  },
  /** Conversations whose replies or tasks are still running in this document. */
  reportRunning(ids: unknown): void {
    ipcRenderer.send('enterprise-chat:running', { ids, path: pathname() })
  },
  openWorkDraft(prompt: unknown): void {
    if (typeof prompt === 'string' && prompt.trim()) ipcRenderer.send('enterprise-chat:open-work-draft', { prompt, path: pathname() })
  },
  /** Return to the host's Chat workspace without replacing this document's route. */
  openHostChat(): void {
    ipcRenderer.send('enterprise-chat:open-host-chat', { path: pathname() })
  },
  onChatDraft(listener: unknown): () => void {
    if (typeof listener !== 'function') throw new TypeError('Chat draft listener must be a function.')
    const receive = (prompt: string): void => { (listener as (prompt: string) => void)(prompt) }
    chatDraftListeners.add(receive)
    if (pendingChatDraft !== undefined) {
      const prompt = pendingChatDraft
      pendingChatDraft = undefined
      queueMicrotask(() => { if (chatDraftListeners.has(receive)) receive(prompt) })
    }
    return () => { chatDraftListeners.delete(receive) }
  },
  reportProjectConversationCreated(creation: unknown): void {
    ipcRenderer.send('enterprise-chat:project-conversation-created', { creation, path: window.location.pathname })
  },
  reportNavigation(navigation: unknown): void {
    ipcRenderer.send('enterprise-chat:navigation', { navigation, path: pathname() })
  },
  reportKnowledgeDialog(open: unknown): void {
    if (typeof open === 'boolean') refreshModals()
  },
  reportLanding(landing: unknown): void {
    if (typeof landing === 'boolean') ipcRenderer.send('enterprise-chat:landing', { landing, path: pathname() })
  },
  reportWorkspaceDock(open: unknown): void {
    if (typeof open === 'boolean') ipcRenderer.send('enterprise-chat:workspace-dock', { open, path: pathname() })
  },
  reportSettings(section: unknown): void {
    ipcRenderer.send('enterprise-chat:settings-ready', { section, path: pathname() })
  },
  requestSettingsClose(): void {
    ipcRenderer.send('enterprise-chat:settings-close', { path: pathname() })
  },
  requestSettingsFocus(direction: unknown): void {
    if (direction === 'previous' || direction === 'next') ipcRenderer.send('enterprise-chat:settings-focus', { direction, path: pathname() })
  }
}))
