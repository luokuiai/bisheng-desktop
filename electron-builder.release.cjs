const { build } = require('./package.json')
const { desktopArtifactPrefix } = require('./scripts/desktop-artifacts.cjs')

const prefix = desktopArtifactPrefix()

module.exports = prefix === 'luokui-ai' ? build : {
  ...build,
  artifactName: build.artifactName.replace(/^luokui-ai-/, `${prefix}-`),
  nsis: {
    ...build.nsis,
    artifactName: build.nsis.artifactName.replace(/^luokui-ai-/, `${prefix}-`)
  }
}
