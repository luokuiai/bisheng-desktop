import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { parse } from 'yaml'
import { preparePptWebPackage } from '../scripts/pack-ppt-web.mjs'

async function project() {
  const root = await mkdtemp(path.join(tmpdir(), 'ppt-web-'))
  onTestFinished(() => rm(root, { recursive: true, force: true, maxRetries: 5 }))
  return root
}

it('packages generated and imported decks while keeping numbered previews', async () => {
  const stagingRoot = path.resolve('.build/ppt-runtime/packages')
  const { packageDirectory, templateCount } = await preparePptWebPackage({ projectRoot: await project(), stagingRoot })
  expect(templateCount).toBe(17)
  const imported = path.join(packageDirectory, 'vendor/dsh-ppt/skills/dsh-ppt/references/business/dsh-group-ppt-template')
  for (const variant of ['source', 'source-zh']) {
    const root = path.join(imported, variant)
    const { pages } = parse(await readFile(path.join(root, 'deck.pptd'), 'utf8'))
    expect(pages).toHaveLength(22)
    expect(pages[0]).toBe('pages/page-1.page')
    for (const file of pages) expect((await stat(path.join(root, file))).size).toBeGreaterThan(0)
  }
  expect((await stat(path.join(imported, 'pages/01.jpg'))).size).toBeGreaterThan(0)
}, 30_000)

it.each([
  ['wrong count', ['pages/01.page'], /Invalid seed page count/],
  ['duplicate', ['pages/01.page', 'pages/01.page'], /Duplicate seed page/],
  ['traversal', ['pages/01.page', '../source/pages/02.page'], /Invalid seed page path/],
  ['backslash', ['pages/01.page', 'pages\\02.page'], /Invalid seed page path/],
  ['non-page', ['pages/01.page', 'pages/image.jpg'], /Invalid seed page path/],
  ['malformed', ['pages/01.page', null], /Invalid seed page path/],
  ['missing file', ['pages/01.page', 'pages/missing.page'], /ENOENT.*missing\.page/],
  ['empty file', ['pages/01.page', 'pages/empty.page'], /Missing or empty staged file/]
])('rejects a localized deck with %s even when numbered pages exist', async (_, pages, error) => {
  const projectRoot = await project()
  const staging = path.join(projectRoot, '.build/ppt-runtime/packages')
  const core = path.join(staging, 'dsh-ppt')
  const seed = path.join(core, 'skills/dsh-ppt/references/fixture')
  for (const name of ['dsh-ppt', 'dsh-ppt-composer']) {
    await mkdir(path.join(staging, name, 'lib'), { recursive: true })
    await writeFile(path.join(staging, name, 'package.json'), JSON.stringify({ name }))
  }
  const definition = { id: 'fixture', referenceDirectory: 'fixture', referencePageCount: 2 }
  await writeFile(path.join(core, 'lib/catalog.js'), [
    '// Generated fixture', 'export const definitions = ' + JSON.stringify([definition]), 'export const semantics = {"fixture":{}}'
  ].join('\n'))
  await writeFile(path.join(core, 'lib/preview-manifest.js'), '// Generated fixture\nexport const previewFiles = {"preview":"fixture/pages/01.jpg"}')
  for (const variant of ['source', 'source-zh']) {
    const root = path.join(seed, variant)
    await mkdir(path.join(root, 'pages'), { recursive: true })
    await writeFile(path.join(root, 'deck.pptd'), JSON.stringify({ pages: variant === 'source' ? ['pages/01.page', 'pages/02.page'] : pages }))
    for (const file of ['01.page', '02.page']) await writeFile(path.join(root, 'pages', file), 'elements: []')
  }
  await writeFile(path.join(seed, 'design.md'), 'fixture')
  await writeFile(path.join(seed, 'source-zh/pages/empty.page'), '')
  await expect(preparePptWebPackage({ projectRoot })).rejects.toThrow(error)
})
