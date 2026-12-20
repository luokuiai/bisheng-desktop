import { BrowserWindow, type Rectangle } from 'electron'
import type { EnterpriseChatPresentation, EnterpriseRailHint } from '../../dsh-desktop-enterprise/desktop/shared/enterprise-chat-view'

// This document belongs exclusively to the desktop. No guest page receives the
// navigation label, styles or scripts, including hosted applications on another origin.
const documentUrl = 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <style>
    * { box-sizing: border-box }
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: transparent }
    body { font: 500 13px/20px system-ui, sans-serif; user-select: none }
    span { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%;
      padding: 0 8px; border: 1px solid; border-radius: 8px; overflow: hidden; white-space: nowrap }
    @keyframes rail-hint-in { from { opacity: 0; scale: .96 } }
    body.rail-hint-animating { animation: rail-hint-in 140ms ease-out both }
    @media (prefers-reduced-motion: reduce) { body.rail-hint-animating { animation: none } }
  </style><body><span></span></body>`)

export function intersectsHint(a: Rectangle, b: Rectangle): boolean {
  return a.width > 0 && a.height > 0 && b.width > 0 && b.height > 0 &&
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

export class EnterpriseRailTooltip {
  private window?: BrowserWindow
  private ready?: Promise<void>
  private revision = 0
  private signature?: string

  constructor(private readonly note: (line: string) => void) {}

  present(owner: BrowserWindow, hint: EnterpriseRailHint, bounds: Rectangle, presentation: EnterpriseChatPresentation, zoom: number): void {
    // Hover can land on a visible but inactive window; show the hint there too
    // instead of leaving the DOM tooltip clipped behind the native view. The
    // host still dismisses rail hints on blur, hide, move and resize.
    const ownerCanShow = () => owner.isVisible() && !owner.isMinimized()
    if (!ownerCanShow()) {
      this.hide()
      return
    }
    const { palette, theme } = presentation
    const dark = theme === 'dark'
    const rgb = (value: readonly number[] | undefined, fallback: string) => value ? `rgb(${value.join(',')})` : fallback
    const fill = rgb(palette?.surface, rgb(palette?.raised, dark ? '#2a2a2c' : '#f5f6f7'))
    const ink = rgb(palette?.labelPrimary, dark ? '#f9fafb' : '#24272b')
    const border = rgb(palette?.borderBase, dark ? '#41434a' : '#e5e7eb')
    const signature = JSON.stringify([hint.text, bounds, fill, ink, border, zoom])
    if (this.signature === signature) return
    this.signature = signature
    const revision = ++this.revision

    if (!this.window) {
      const child = new BrowserWindow({
        parent: owner, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
        focusable: false, skipTaskbar: true, resizable: false, movable: false,
        fullscreenable: false, minimizable: false, maximizable: false, hasShadow: false,
        roundedCorners: false, useContentSize: true, width: bounds.width, height: bounds.height,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true }
      })
      this.window = child
      child.setAlwaysOnTop?.(true, 'floating')
      child.setIgnoreMouseEvents(true)
      child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      child.once('closed', () => {
        if (this.window === child) { this.window = undefined; this.signature = undefined; this.ready = undefined }
      })
      this.ready = child.loadURL(documentUrl)
    }
    const child = this.window
    const current = () => this.window === child && revision === this.revision && !owner.isDestroyed() && !child.isDestroyed()
    // Hide the previous label while a different label or theme is being painted.
    if (child.isVisible()) child.hide()
    void this.ready?.then(async () => {
      if (!current()) return
      child.webContents.setZoomFactor(zoom)
      await child.webContents.executeJavaScript(`{
        const body = document.body;
        const label = document.querySelector('span');
        label.textContent = ${JSON.stringify(hint.text)};
        Object.assign(label.style, ${JSON.stringify({ color: ink, backgroundColor: fill, borderColor: border })});
        body.classList.remove('rail-hint-animating');
        void body.offsetWidth;
        body.classList.add('rail-hint-animating');
      } void 0`)
      if (!current()) return
      if (!ownerCanShow()) { this.hide(); return }
      child.setAlwaysOnTop?.(true, 'floating')
      const origin = owner.getContentBounds()
      child.setBounds({ ...bounds, x: origin.x + bounds.x, y: origin.y + bounds.y })
      child.showInactive()
    }).catch(() => {
      if (current()) { this.dispose(); this.note('[enterprise-chat] rail_hint_failed') }
    })
  }

  hide(): void {
    this.revision++
    this.signature = undefined
    if (this.window?.isVisible()) this.window.hide()
  }

  dispose(): void {
    this.revision++
    const child = this.window
    this.window = undefined
    this.signature = undefined
    this.ready = undefined
    if (child && !child.isDestroyed()) child.destroy()
  }
}
