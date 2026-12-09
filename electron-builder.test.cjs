const build = require('./electron-builder.dev.cjs')
const { desktopArtifactPrefix } = require('./scripts/desktop-artifacts.cjs')

const prefix = `${desktopArtifactPrefix()}-delivery-test`

module.exports = {
  ...build,
  artifactName: `${prefix}-\${os}-\${arch}.\${ext}`,
  directories: { ...build.directories, output: 'dist-test' },
  nsis: { ...build.nsis, artifactName: `${prefix}-windows-\${arch}-setup.\${ext}` }
}
