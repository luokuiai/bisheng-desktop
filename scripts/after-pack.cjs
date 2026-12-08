const path = require('node:path')
const verifyPackagedPptRuntime = require('./verify-packaged-ppt-runtime.cjs')
const { afterPack: verifyOfficeRuntime } = require('./verify-office-runtime.cjs')
const { verifyAsarUnpack } = require('./verify-asar-unpack.cjs')
const { verifyPackagedHarness } = require('./verify-packaged-harness.cjs')
const { verifyPackagedWorkspace } = require('./verify-packaged-workspace.cjs')
const { workspaceFileSet } = require('./snapshot-packaged-workspace.cjs')
const { verifyPackagedOwnedUi } = require('./verify-packaged-owned-ui.cjs')

/** electron-builder afterPack: package-content gates run before signing. */
module.exports = async function afterPack(context) {
  const product = context.packager.appInfo.productFilename
  const resourcesDir = context.electronPlatformName === 'darwin' || context.electronPlatformName === 'mas'
    ? path.join(context.appOutDir, `${product}.app`, 'Contents', 'Resources')
    : path.join(context.appOutDir, 'resources')
  verifyAsarUnpack(resourcesDir)
  verifyPackagedWorkspace(resourcesDir, workspaceFileSet(context.packager.config).from)
  verifyPackagedOwnedUi(resourcesDir, context.packager.config.files.filter(entry =>
    entry !== null && typeof entry === 'object' && typeof entry.to === 'string' && ((entry.to.startsWith('node_modules/@deepseek-ai/dsh-client-ui-') && entry.filter?.includes('build-inputs.json')) || entry.to === 'node_modules/@deepseek-ai/dsh-web-frontend/dist')))
  await verifyPackagedHarness(context)
  await verifyPackagedPptRuntime(context)
  await verifyOfficeRuntime(context)
}
