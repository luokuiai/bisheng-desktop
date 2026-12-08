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
    if (frontend || manifest.outputs) {
      for (const [name, expected] of Object.entries(frontend ? manifest.files : manifest.outputs)) {
        const bytes = asar.extractFile(archive, path.join(files.to, name))
        if (createHash('sha256').update(bytes).digest('hex') !== expected) {
          throw new Error(`Packaged owned UI differs from its source build: ${files.to}/${name}`)
        }
      }
      if (frontend) {
        for (const library of [manifest.primitives, ...manifest.libraries]) {
          for (const [name, expected] of Object.entries(library.outputs)) {
            const bytes = asar.extractFile(archive, path.join('node_modules', library.package, name))
            if (createHash('sha256').update(bytes).digest('hex') !== expected) {
              throw new Error(`Packaged owned UI differs from its source build: frontend generation mismatch ${library.package}/${name}`)
            }
          }
        }
      }
      continue
    }
    const name = path.join(files.to, 'lib/client.js')
    const bytes = asar.extractFile(archive, name)
    if (createHash('sha256').update(bytes).digest('hex') !== manifest.clientSha256) {
      throw new Error(`Packaged owned UI differs from its source build: ${manifest.package}`)
    }
    for (const [name, expected] of Object.entries(manifest.assetSha256 ?? {})) {
      const asset = asar.extractFile(archive, path.join(files.to, name))
      if (createHash('sha256').update(asset).digest('hex') !== expected) {
        throw new Error(`Packaged owned UI differs from its source build: ${manifest.package}/${name}`)
      }
    }
    const packaged = JSON.parse(asar.extractFile(archive, path.join(files.to, 'package.json')).toString())
    if (packaged.name !== manifest.package || packaged.version !== manifest.version) {
      throw new Error(`Packaged owned UI manifest mismatch: ${manifest.package}`)
    }
  }
}

module.exports = { verifyPackagedOwnedUi }
