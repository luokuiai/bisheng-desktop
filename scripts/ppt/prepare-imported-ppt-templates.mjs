/** Project imported, hand-reviewed PPTD template seeds into the build staging root. */
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import yaml from 'js-yaml'

const templateRoot = path.resolve(process.env.DSH_PPT_TEMPLATE_OUTPUT ?? '.build/ppt-runtime/templates')
const seedRoot = path.resolve('scripts/ppt/imported-templates')
if (process.env.DTT_INCLUDE_GROUP_PPT_TEMPLATE !== '1') throw new Error('Customer template projection requires DTT_INCLUDE_GROUP_PPT_TEMPLATE=1')

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'))
}

async function rewriteManifest(file, definition) {
  const manifest = yaml.load(await fs.readFile(file, 'utf8'))
  manifest.template = { id: definition.id, name: definition.name }
  await fs.writeFile(file, yaml.dump(manifest, { lineWidth: -1 }))
  return manifest
}

let entries
try {
  entries = await fs.readdir(seedRoot, { withFileTypes: true })
} catch (error) {
  if (error?.code === 'ENOENT') process.exit(0)
  throw error
}

for (const entry of entries) {
  if (!entry.isDirectory() || entry.name !== 'group-ppt-template') continue
  const seed = path.join(seedRoot, entry.name)
  const metadata = await readJson(path.join(seed, 'metadata.json'))
  const definition = metadata.definition
  if (typeof definition?.id !== 'string' || typeof definition?.referenceDirectory !== 'string') {
    throw new Error(`${entry.name}: imported template metadata is incomplete`)
  }
  const target = path.resolve(templateRoot, definition.referenceDirectory)
  if (!target.startsWith(templateRoot + path.sep)) throw new Error(`${entry.name}: referenceDirectory escapes the template root`)
  await fs.rm(target, { recursive: true, force: true })
  await fs.mkdir(target, { recursive: true })
  await fs.cp(path.join(seed, 'source-zh'), path.join(target, 'source'), { recursive: true })
  await fs.cp(path.join(seed, 'source-zh'), path.join(target, 'source-zh'), { recursive: true })
  await fs.copyFile(path.join(seed, 'design.md'), path.join(target, 'design.md'))

  const sourceManifest = await rewriteManifest(path.join(target, 'source', 'deck.pptd'), definition)
  const localizedManifest = await rewriteManifest(path.join(target, 'source-zh', 'deck.pptd'), definition)
  if (sourceManifest.pages?.length !== localizedManifest.pages?.length) {
    throw new Error(`${entry.name}: imported source manifests disagree on page count`)
  }
  const pageCount = sourceManifest.pages?.length ?? 0
  if (pageCount !== definition.referencePageCount) {
    throw new Error(`${entry.name}: expected ${definition.referencePageCount} pages, received ${pageCount}`)
  }
  if (metadata.semantics?.source?.pageReferences?.length !== pageCount) {
    throw new Error(`${entry.name}: page semantics do not match the imported source`)
  }

  const design = await fs.readFile(path.join(target, 'design.md'))
  definition.designSha256 = crypto.createHash('sha256').update(design).digest('hex')
  metadata.semantics.source.fileName = `${definition.id}-reference.jpg`
  metadata.semantics.source.sha256 = definition.designSha256
  metadata.semantics.source.slideCount = pageCount
  await fs.writeFile(path.join(target, 'metadata.json'), JSON.stringify(metadata, null, 2) + '\n')
}
