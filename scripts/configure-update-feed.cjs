/** Resolve the public update directory before builder writes app-update.yml. */
module.exports = function configureUpdateFeed(context) {
  const config = context.packager.config
  const value = config.publish === null ? '' : process.env.DTT_UPDATE_URL?.trim()
  const enterpriseFeed = config.publish !== null && !value
  config.extraMetadata = {
    ...config.extraMetadata,
    dshDesktopUpdatesEnabled: Boolean(value) || enterpriseFeed,
    dshDesktopUpdateSource: value ? 'packaged' : enterpriseFeed ? 'enterprise' : 'disabled'
  }
  delete config.extraMetadata.dshDesktopUpdates
  if (config.publish === null) return

  if (!value) {
    config.publish = [{ provider: 'generic', url: '' }]
    return
  }
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('DTT_UPDATE_URL must be an absolute HTTP(S) directory URL.')
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || /\.ya?ml\/?$/i.test(url.pathname)) {
    throw new Error('DTT_UPDATE_URL must be an HTTP(S) directory URL without credentials, query or fragment.')
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  if (url.protocol !== 'https:') {
    throw new Error('DTT_UPDATE_URL must use HTTPS for in-app updates.')
  }
  config.extraMetadata.dshDesktopUpdates = { updatesBaseUrl: url.href, strategy: 'feed' }
  config.publish = [{ provider: 'generic', url: url.href }]
}
