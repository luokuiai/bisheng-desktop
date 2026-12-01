const packageJson = require('./package.json')
const build = require('./electron-builder.release.cjs')

module.exports = {
  ...build,
  appId: `${packageJson.build.appId}.dev`,
  protocols: [
    {
      name: packageJson.build.protocols[0].name,
      schemes: ['tantanai-dev']
    }
  ],
  directories: {
    ...packageJson.build.directories,
    output: 'dist-dev'
  },
  extraMetadata: {
    name: 'dsh-desktop-dev',
    productName: packageJson.build.productName,
    dshDesktopChannel: 'development'
  },
  publish: null
}
