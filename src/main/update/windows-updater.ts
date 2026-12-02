import electronUpdater from 'electron-updater'
import type { DownloadUpdateOptions } from 'electron-updater/out/AppUpdater'

export class WindowsUpdater extends electronUpdater.NsisUpdater {
  constructor() {
    super()
    this.disableWebInstaller = true
    this.netSession.webRequest.onBeforeRequest(({ url }, callback) => {
      callback({ cancel: !url.startsWith('https://') })
    })
  }

  protected override async doDownloadUpdate(options: DownloadUpdateOptions): Promise<string[]> {
    const { info, provider } = options.updateInfoAndProvider
    const files = provider.resolveFiles(info)
    const [file] = files
    if (files.length !== 1 || !file || !file.url.href.startsWith(`${file.url.origin}/`) ||
        file.url.protocol !== 'https:' || !/-x64-setup\.exe$/iu.test(file.url.pathname) || file.packageInfo ||
        !/^[A-Za-z0-9+/]{86}==$/u.test(file.info.sha512)) {
      throw new Error('The Windows update feed must offer one HTTPS x64 installer with a SHA-512 digest.')
    }
    return super.doDownloadUpdate(options)
  }
}
