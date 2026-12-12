const packageJson = require('./package.json')
const build = packageJson.build
const { desktopArtifactPrefix } = require('./scripts/desktop-artifacts.cjs')
const { getWindowsSigningConfig } = require('./scripts/windows-signing.cjs')
const prefix = desktopArtifactPrefix(process.env.DESKTOP_ARTIFACT_PREFIX ?? 'tantan-ai')

module.exports = {
  ...build,
  appId: 'com.tantanai.eai.dev',
  productName: 'TanTan-AI Dev',
  protocols: [{ name: 'TanTan-AI Dev Enterprise Login', schemes: ['tantanai-dev'] }],
  directories: {
    ...packageJson.build.directories,
    output: 'dist-dev'
  },
  extraMetadata: {
    ...build.extraMetadata,
    dshDesktopUpdatesEnabled: true,
    dshDesktopUpdateSource: 'enterprise',
    name: 'tantan-ai-dev',
    productName: 'TanTan-AI Dev',
    dshDesktopChannel: 'development'
  },
  artifactName: prefix + '-${os}-${arch}.${ext}',
  linux: {
    ...packageJson.build.linux,
    executableName: 'tantan-ai-dev',
    artifactName: 'tantan-ai-dev-linux-${arch}-${version}.${ext}'
  },
  deb: { ...packageJson.build.deb, packageName: 'tantan-ai-dev' },
  nsis: {
    ...packageJson.build.nsis,
    artifactName: prefix + '-windows-${arch}-setup.${ext}'
  },
  win: { ...build.win, ...getWindowsSigningConfig() },
  publish: [{ provider: 'generic', url: '' }]
}
