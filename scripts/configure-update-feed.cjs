const { desktopArtifactPrefix } = require('./desktop-artifacts.cjs')

/** Resolve the public update directory before builder writes app-update.yml. */
module.exports = function configureUpdateFeed(context) {
  const config = context.packager.config
  const updateVariable = desktopArtifactPrefix() === 'tantan-ai' ? 'DTT_UPDATE_URL' : 'BISHENG_UPDATE_URL'
  const value = config.publish === null ? '' : process.env[updateVariable]?.trim()
  config.extraMetadata = { ...config.extraMetadata, dshDesktopUpdatesEnabled: Boolean(value) }
  if (config.publish === null) return

  if (!value) {
    // Keep generating release YAML; this build's embedded policy disables all online checks.
    config.publish = [{ provider: 'generic', url: '' }]
    return
  }
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error(`${updateVariable} must be an absolute HTTP(S) directory URL.`)
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || /\.ya?ml\/?$/i.test(url.pathname)) {
    throw new Error(`${updateVariable} must be an HTTP(S) directory URL without credentials, query or fragment.`)
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  if (context.electronPlatformName === 'win32' && url.protocol !== 'https:') {
    throw new Error(`${updateVariable} must use HTTPS for Windows in-app updates.`)
  }
  config.publish = [{ provider: 'generic', url: url.href }]
}
