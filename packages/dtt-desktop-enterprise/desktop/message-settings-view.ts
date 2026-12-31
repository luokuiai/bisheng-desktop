import { EnterpriseSettingsView as SettingsView } from '../../dsh-desktop-enterprise/desktop/settings-view'
import type { EnterpriseSettingsSection } from '../../dsh-desktop-enterprise/desktop/shared/enterprise-chat-view'

const messages = new Set<EnterpriseSettingsSection>(['my-tasks', 'my-requests', 'notifications'])

/** Only switch between message tabs inside one already authenticated settings document.
 * The original host owns cold starts, retries, permission changes and readiness checks. */
export class EnterpriseSettingsView extends SettingsView {
  private pending?: NodeJS.Timeout
  private readonly refresh: () => void

  constructor(...options: ConstructorParameters<typeof SettingsView>) {
    super(...options)
    this.refresh = options[5]
    const contents = this.view.webContents
    contents.on('ipc-message', (event, channel, report: unknown) => {
      if (!this.pending || channel !== 'enterprise-chat:settings-ready' || event.senderFrame !== contents.mainFrame) return
      if (!report || typeof report !== 'object' || !('section' in report) || report.section !== this.section ||
          !('path' in report) || report.path !== `/workspace/settings/${this.section}` || !super.isReady()) return
      this.cancelSwitch()
      this.refresh()
    })
  }

  override isReady(): boolean {
    return !this.pending && super.isReady()
  }

  override load(section: EnterpriseSettingsSection, url: string): void {
    const previous = this.section
    if (!previous || !messages.has(previous) || !messages.has(section) || previous === section ||
        this.failure || !this.isReady()) {
      this.cancelSwitch()
      super.load(section, url)
      return
    }

    const contents = this.view.webContents
    const fallback = () => {
      if (this.pending !== timer) return
      this.cancelSwitch()
      if (!contents.isDestroyed()) super.load(section, url)
    }
    const timer = setTimeout(fallback, 1500)
    this.pending = timer
    this.section = section
    this.view.setVisible(false)
    this.refresh()

    // Acknowledging the event only means that a router exists. Wait for its
    // matching main-frame ready IPC before showing any content to the user.
    const path = `/settings/${section}?dshSettings=1`
    void contents.executeJavaScript(`!window.dispatchEvent(new CustomEvent('dsh:navigate', {
      cancelable: true, detail: { path: ${JSON.stringify(path)} }
    }))`).then(handled => {
      if (handled !== true) fallback()
    }, fallback)
  }

  private cancelSwitch(): void {
    clearTimeout(this.pending)
    this.pending = undefined
  }

  override dispose(): void {
    this.cancelSwitch()
    super.dispose()
  }
}
