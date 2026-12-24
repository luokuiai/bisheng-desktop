const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const asar = require('@electron/asar')

/** Verify the installed module bytes, not just the existence of build outputs. */
function verifyPackagedOwnedUi(resources, fileSets) {
  const archive = path.join(resources, 'app.asar')
  for (const files of fileSets) {
    const frontend = files.to === 'node_modules/@deepseek-ai/dsh-web-frontend/dist'
    const manifest = JSON.parse(fs.readFileSync(path.join(files.from, frontend ? 'desktop-source-build.json' : 'build-inputs.json'), 'utf8'))
    if (frontend) {
      for (const [name, expected] of Object.entries(manifest.files)) {
        const bytes = asar.extractFile(archive, path.join(files.to, name))
        if (createHash('sha256').update(bytes).digest('hex') !== expected) {
          throw new Error(`Packaged owned UI differs from its source build: ${files.to}/${name}`)
        }
      }
      continue
    }
    const name = path.join(files.to, 'lib/client.js')
    const bytes = asar.extractFile(archive, name)
    if (createHash('sha256').update(bytes).digest('hex') !== manifest.clientSha256) {
      throw new Error(`Packaged owned UI differs from its source build: ${manifest.package}`)
    }
    for (const [assetName, expected] of Object.entries(manifest.assetSha256 ?? {})) {
      const asset = asar.extractFile(archive, path.join(files.to, assetName))
      if (createHash('sha256').update(asset).digest('hex') !== expected) {
        throw new Error(`Packaged owned UI differs from its source build: ${manifest.package}/${assetName}`)
      }
    }
    const packaged = JSON.parse(asar.extractFile(archive, path.join(files.to, 'package.json')).toString())
    if (packaged.name !== manifest.package || packaged.version !== manifest.version) {
      throw new Error(`Packaged owned UI manifest mismatch: ${manifest.package}`)
    }
  }
}

module.exports = { verifyPackagedOwnedUi }
