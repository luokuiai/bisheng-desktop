const packageJson = require('./package.json')
const build = packageJson.build
const { desktopArtifactPrefix } = require('./scripts/desktop-artifacts.cjs')
const { getWindowsSigningConfig } = require('./scripts/windows-signing.cjs')
const prefix = desktopArtifactPrefix(process.env.DESKTOP_ARTIFACT_PREFIX ?? 'tantan-ai')

module.exports = {
  ...build,
  directories: {
    ...build.directories,
    output: 'dist-dev'
  },
  extraMetadata: {
    ...build.extraMetadata,
    dshDesktopUpdatesEnabled: true,
    dshDesktopUpdateSource: 'enterprise'
  },
  artifactName: prefix + '-${os}-${arch}.${ext}',
  nsis: {
    ...build.nsis,
    artifactName: prefix + '-windows-${arch}-setup.${ext}'
  },
  win: { ...build.win, ...getWindowsSigningConfig() },
  publish: [{ provider: 'generic', url: '' }]
}
