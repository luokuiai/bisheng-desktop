import { app, autoUpdater as nativeUpdater } from 'electron'
import { once } from 'node:events'
import electronUpdater from 'electron-updater'
import type { DownloadUpdateOptions } from 'electron-updater/out/AppUpdater'

export class MacUpdater extends electronUpdater.MacUpdater {
  constructor() {
    super()
    this.netSession.webRequest.onBeforeRequest(({ url }, callback) => {
      callback({ cancel: !url.startsWith('https://') })
    })
  }

  protected override async doDownloadUpdate(options: DownloadUpdateOptions): Promise<string[]> {
    const { info, provider } = options.updateInfoAndProvider
    const architecture = app.runningUnderARM64Translation ? 'arm64' : process.arch
    const archives = provider.resolveFiles(info).filter(file => /\.zip$/iu.test(file.url.pathname))
    const matching = archives.filter(file => file.url.pathname.toLowerCase().endsWith(`-${architecture}.zip`))
    if (matching.length !== 1 || archives.some(file =>
      !/-mac-(arm64|x64)\.zip$/u.test(file.url.pathname) ||
      file.url.protocol !== 'https:' || !file.url.href.startsWith(`${file.url.origin}/`) ||
      file.packageInfo || !/^[A-Za-z0-9+/]{86}==$/u.test(file.info.sha512) ||
      (file.info.size !== undefined && (!Number.isSafeInteger(file.info.size) || file.info.size <= 0))
    )) {
      throw new Error(`The macOS update feed must offer an HTTPS ${architecture} ZIP with a SHA-512 digest.`)
    }

    const staging = new AbortController()
    const onUnavailable = () => staging.abort(new Error('The macOS updater did not stage the downloaded ZIP.'))
    const staged = once(nativeUpdater, 'update-downloaded', { signal: staging.signal }).catch(error => {
      throw staging.signal.aborted ? staging.signal.reason : error
    })
    nativeUpdater.once('update-not-available', onUnavailable)
    try {
      const [files] = await Promise.all([super.doDownloadUpdate(options), staged])
      return files
    } finally {
      nativeUpdater.removeListener('update-not-available', onUnavailable)
      staging.abort()
    }
  }
}
