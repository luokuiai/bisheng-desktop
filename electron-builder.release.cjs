const { build } = require('./package.json')
const { desktopArtifactPrefix } = require('./scripts/desktop-artifacts.cjs')
const { getWindowsSigningConfig } = require('./scripts/windows-signing.cjs')

const prefix = desktopArtifactPrefix()
const base = prefix === 'luokui-ai' ? build : {
  ...build,
  artifactName: build.artifactName.replace(/^luokui-ai-/, `${prefix}-`),
  nsis: {
    ...build.nsis,
    artifactName: build.nsis.artifactName.replace(/^luokui-ai-/, `${prefix}-`)
  }
}

module.exports = {
  ...base,
  win: {
    ...base.win,
    ...getWindowsSigningConfig()
  }
}
