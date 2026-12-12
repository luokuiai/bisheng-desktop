import { app } from 'electron'
import electronUpdater from 'electron-updater'
import type { DownloadUpdateOptions } from 'electron-updater/out/AppUpdater'
import { UpdateHttpExecutor } from './http-executor'
import { prepareMacUpdate, launchMacUpdateInstaller } from './mac-update-installer'
import { retryUpdateDownload } from './download-retry'
import { downloadUpdateHttp1 } from './http1-download'

export class MacUpdater extends electronUpdater.AppUpdater {
  private readonly downloader = new UpdateHttpExecutor(undefined, (info, callback) => this.emit('login', info, callback))
  private downloaded?: { path: string; version: string; sha512: string }

  constructor() {
    super(null)
    this.netSession.webRequest.onBeforeRequest(({ url }, callback) => {
      callback({ cancel: !url.startsWith('https://') })
    })
  }

  quitAndInstall(): void {
    void this.installDownloadedUpdate(() => false).catch(error => this.dispatchError(error))
  }

  async installDownloadedUpdate(isAuthorized: () => boolean): Promise<void> {
    if (!isAuthorized()) throw new Error('The macOS update offer is no longer authorized.')
    if (!this.downloaded) throw new Error('No downloaded macOS installer is ready.')
    const staging = await prepareMacUpdate(this.downloaded, process.execPath, process.resourcesPath, app.getVersion())
    await launchMacUpdateInstaller(staging, app.getPath('logs'), app, isAuthorized)
    app.quit()
  }

  protected override async doDownloadUpdate(options: DownloadUpdateOptions): Promise<string[]> {
    this.downloaded = undefined
    const { info, provider } = options.updateInfoAndProvider
    const architecture = app.runningUnderARM64Translation ? 'arm64' : process.arch
    const images = provider.resolveFiles(info).filter(file => /\.dmg$/iu.test(file.url.pathname))
    const matching = images.filter(file => file.url.pathname.endsWith(`-mac-${architecture}.dmg`))
    const [file] = matching
    if (matching.length !== 1 || !file || images.some(file =>
      !/-mac-(arm64|x64)\.dmg$/u.test(file.url.pathname) ||
      file.url.protocol !== 'https:' || !file.url.href.startsWith(`${file.url.origin}/`) ||
      file.packageInfo || !/^[A-Za-z0-9+/]{86}==$/u.test(file.info.sha512) ||
      (file.info.size !== undefined && (!Number.isSafeInteger(file.info.size) || file.info.size <= 0))
    )) {
      throw new Error(`The macOS update feed must offer an HTTPS ${architecture} DMG with a SHA-512 digest.`)
    }

    return retryUpdateDownload(retry => this.executeDownload({
      fileExtension: 'dmg',
      fileInfo: file,
      downloadUpdateOptions: options,
      task: (destination, downloadOptions) => retry
        ? downloadUpdateHttp1(file.url, destination, downloadOptions, this.netSession,
          () => this.logger?.warn('Resuming the update download after a network stream interruption.'))
        : this.downloader.download(file.url, destination, downloadOptions),
      done: async event => {
        this.downloaded = { path: event.downloadedFile, version: info.version, sha512: file.info.sha512 }
        this.dispatchUpdateDownloaded(event)
      }
    }), {
      cancelled: () => options.cancellationToken.cancelled,
      closeConnections: () => this.netSession.closeAllConnections(),
      retrying: () => this.logger?.warn('Retrying the update download over HTTP/1.1 after a network stream failure.')
    })
  }
}
