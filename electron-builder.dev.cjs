const packageJson = require('./package.json')
const build = require('./electron-builder.release.cjs')

module.exports = {
  ...build,
  directories: {
    ...packageJson.build.directories,
    output: 'dist-dev'
  },
  extraMetadata: {
    productName: packageJson.build.productName
  },
  publish: [{ provider: 'generic', url: '' }]
}
