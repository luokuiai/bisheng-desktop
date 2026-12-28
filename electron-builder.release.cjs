const { build } = require('./package.json')
const { desktopArtifactPrefix } = require('./scripts/desktop-artifacts.cjs')
const { getWindowsSigningConfig } = require('./scripts/windows-signing.cjs')

const prefix = desktopArtifactPrefix()
const base = {
  ...build,
  artifactName: `${prefix}-\${os}-\${arch}.\${ext}`,
  nsis: { ...build.nsis, artifactName: `${prefix}-windows-\${arch}-setup.\${ext}` }
}

module.exports = {
  ...base,
  win: {
    ...base.win,
    ...getWindowsSigningConfig()
  }
}
