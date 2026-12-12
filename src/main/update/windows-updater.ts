import { app } from 'electron'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat } from 'node:fs/promises'
import electronUpdater from 'electron-updater'
import type { DownloadUpdateOptions } from 'electron-updater/out/AppUpdater'
import { retryUpdateDownload } from './download-retry'
import { withUpdaterHttp1Download } from './http1-download'

export class WindowsUpdater extends electronUpdater.NsisUpdater {
  constructor() {
    super()
    this.disableWebInstaller = true
    this.netSession.webRequest.onBeforeRequest(({ url }, callback) => {
      callback({ cancel: !url.startsWith('https://') })
    })
  }

  async installDownloadedUpdate(isAuthorized: () => boolean): Promise<void> {
    const installer = this.installerPath
    const digest = this.downloadedUpdateHelper?.downloadedFileInfo?.sha512
    if (!installer || !digest) throw new Error('No downloaded Windows installer is ready.')
    if (!(await lstat(installer)).isFile()) throw new Error('The downloaded Windows installer is not a regular file.')
    const hash = createHash('sha512')
    for await (const chunk of createReadStream(installer)) hash.update(chunk)
    if (hash.digest('base64') !== digest) throw new Error('The downloaded Windows update failed SHA-512 verification.')
    if (!isAuthorized()) throw new Error('The Windows update offer changed during verification.')
    app.once('quit', (_event, exitCode) => {
      if (exitCode === 0 && isAuthorized()) this.install(true, true)
    })
    app.quit()
  }

  protected override async doDownloadUpdate(options: DownloadUpdateOptions): Promise<string[]> {
    const { info, provider } = options.updateInfoAndProvider
    const files = provider.resolveFiles(info)
    const [file] = files
    if (files.length !== 1 || !file || !file.url.href.startsWith(`${file.url.origin}/`) ||
        file.url.protocol !== 'https:' || !/-x64-setup\.exe$/iu.test(file.url.pathname) || file.packageInfo ||
        !/^[A-Za-z0-9+/]{86}==$/u.test(file.info.sha512) ||
        (file.info.size !== undefined && (!Number.isSafeInteger(file.info.size) || file.info.size <= 0))) {
      throw new Error('The Windows update feed must offer one HTTPS x64 installer with a SHA-512 digest.')
    }
    return retryUpdateDownload(
      retry => retry
        ? withUpdaterHttp1Download(this, this.netSession,
          () => super.doDownloadUpdate({ ...options, disableDifferentialDownload: true }),
          () => this.logger?.warn('Resuming the update download after a network stream interruption.'))
        : super.doDownloadUpdate(options),
      {
        cancelled: () => options.cancellationToken.cancelled,
        closeConnections: () => this.netSession.closeAllConnections(),
        retrying: () => this.logger?.warn('Retrying the update download over HTTP/1.1 after a network stream failure.')
      }
    )
  }
}
