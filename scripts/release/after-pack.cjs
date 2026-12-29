const fs = require('node:fs')
const path = require('node:path')
const { writeRuntimeManifest } = require('./runtime-manifest.cjs')
const { runtimeRequirements } = require('./runtime-requirements.cjs')
const { Arch } = require('builder-util')
const verifyPackagedPptRuntime = require('../verify/verify-packaged-ppt-runtime.cjs')
const { afterPack: verifyOfficeRuntime } = require('../verify/verify-office-runtime.cjs')
const { verifyAsarUnpack } = require('../verify/verify-asar-unpack.cjs')
const { verifyPackagedHarness } = require('../verify/verify-packaged-harness.cjs')
const { verifyPackagedWorkspace } = require('../verify/verify-packaged-workspace.cjs')
const { verifyPackagedOwnedUi } = require('../verify/verify-packaged-owned-ui.cjs')
const { workspaceFileSet } = require('../snapshot-packaged-workspace.cjs')

/** Directory builds never get electron-builder's app-update.yml: on macOS it is written only for zip/dmg. */
function writeAppUpdateConfig(context, resourcesDir) {
  const target = path.join(resourcesDir, 'app-update.yml')
  if (fs.existsSync(target)) return
  const publish = context.packager.config.publish
  const configured = Array.isArray(publish)
    ? publish.find(item => item && item.provider === 'generic' && typeof item.url === 'string')
    : null
  const url = configured?.url ?? ''
  const cacheDir = context.packager.appInfo.updaterCacheDirName
  fs.writeFileSync(target, `provider: generic\nurl: ${url}\nupdaterCacheDirName: ${cacheDir}\n`)
}

/** electron-builder afterPack: package-content gates run before signing. */
module.exports = async function afterPack(context) {
  const product = context.packager.appInfo.productFilename
  const resourcesDir = context.electronPlatformName === 'darwin' || context.electronPlatformName === 'mas'
    ? path.join(context.appOutDir, `${product}.app`, 'Contents', 'Resources')
    : path.join(context.appOutDir, 'resources')
  const target = { platform: context.electronPlatformName, arch: Arch[context.arch], stage: 'assembled' }
  // Signed native files may change later. This embedded descriptor records assembly only.
  writeRuntimeManifest(resourcesDir, runtimeRequirements(context.packager.projectDir, target.platform, target.arch), target)
  verifyAsarUnpack(resourcesDir)
  verifyPackagedWorkspace(resourcesDir, workspaceFileSet(context.packager.config).from)
  verifyPackagedOwnedUi(resourcesDir, context.packager.config.files.filter(entry =>
    entry !== null && typeof entry === 'object' && typeof entry.to === 'string' &&
    ((entry.to.startsWith('node_modules/@deepseek-ai/dsh-client-ui-') && Array.isArray(entry.filter) && entry.filter.includes('build-inputs.json')) || entry.to === 'node_modules/@deepseek-ai/dsh-web-frontend/dist')))
  await verifyPackagedHarness(context)
  await verifyPackagedPptRuntime(context)
  await verifyOfficeRuntime(context)
  writeAppUpdateConfig(context, resourcesDir)
}
