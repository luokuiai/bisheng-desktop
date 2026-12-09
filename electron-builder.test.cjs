const build = require('./electron-builder.dev.cjs')

module.exports = {
  ...build,
  artifactName: build.artifactName.replace('-${os}', '-delivery-test-${os}'),
  directories: { ...build.directories, output: 'dist-test' },
  nsis: { ...build.nsis, artifactName: build.nsis.artifactName.replace('-windows-', '-delivery-test-windows-') }
}
