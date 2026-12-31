import {
  runSafeModeManager as runShellManager,
  type SafeModeManagerOptions
} from '../../../src/main/shell/safe-mode-manager'

interface RecoveryContents {
  getURL(): string
  isDestroyed(): boolean
  on(event: 'did-finish-load', listener: () => void): void
  off(event: 'did-finish-load', listener: () => void): void
}

// A reload or Host restart replaces the preload that mounted the recovery
// frame. Keep the shell's one pending action and replay only its current page.
export function runSafeModeManager(contents: RecoveryContents, options: SafeModeManagerOptions): Promise<void> {
  let page: string | undefined
  const present = () => {
    if (!page || options.isQuitting() || contents.isDestroyed()) return
    if (/^dsh-app:\/\/app\/(?:index\.html)?(?:[?#]|$)/u.test(contents.getURL())) options.show(page)
  }
  return runShellManager({
    ...options,
    show(url) {
      page = url
      present()
    },
    async nextAction() {
      contents.on('did-finish-load', present)
      try {
        return await options.nextAction()
      } finally {
        // Opening the repair draft also reloads the document. Leave it unobstructed.
        contents.off('did-finish-load', present)
        page = undefined
      }
    }
  })
}
