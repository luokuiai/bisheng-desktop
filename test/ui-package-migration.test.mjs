import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { inspectUiMigration } from '../scripts/ui-package-migration.mjs'

const temporary = []
afterEach(async () => {
  await Promise.all(temporary.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), 'ui-migration-'))
  temporary.push(directory)
  const desktopRoot = join(directory, 'desktop')
  const sourceRoot = join(directory, 'source')
  await mkdir(desktopRoot)
  await mkdir(sourceRoot)
  await writeFile(join(desktopRoot, 'package.json'), JSON.stringify({ dependencies: { '@deepseek-ai/dsh-client-ui-chat': '0.2.1-rc.2' } }))
  return { desktopRoot, sourceRoot }
}

async function source(root, directory, name, extra = {}, built = false) {
  const packageRoot = join(root, directory)
  await mkdir(join(packageRoot, 'src'), { recursive: true })
  await writeFile(join(packageRoot, 'package.json'), JSON.stringify({ name, exports: { '.': './lib/index.js', './client': './lib/client.js' }, ...extra }))
  if (built) {
    await mkdir(join(packageRoot, 'lib'))
    await writeFile(join(packageRoot, 'lib/index.js'), 'export function apply() {}')
    await writeFile(join(packageRoot, 'lib/client.js'), 'window.__ModuleLoader__.load({})')
  }
}

test('finds missing UI dependencies through client inject edges', async () => {
  const fixtureRoots = await fixture()
  await source(fixtureRoots.sourceRoot, 'packages/client/chat', '@deepseek-ai/dsh-client-ui-chat', { dsh: { client: { inject: ['@deepseek-ai/dsh-client-ui-cordis'] } } })
  const report = await inspectUiMigration(fixtureRoots)
  expect(report.requiredPackageCount).toBe(2)
  expect(report.items.find(item => item.name.endsWith('-cordis')).blockers).toContain('missing-source')
  expect(report.ready).toBe(false)
})

test('checks real exports and discovers UI packages outside client directory', async () => {
  const fixtureRoots = await fixture()
  await source(fixtureRoots.sourceRoot, 'packages/extensions/chat', '@deepseek-ai/dsh-client-ui-chat', {}, true)
  const report = await inspectUiMigration(fixtureRoots)
  expect(report.items[0].source).toBe('packages/extensions/chat')
  expect(report.ready).toBe(true)
  expect(report.dependencySwitchVerified).toBe(false)
})

test('reports unbuilt entry points and absent build workspace dependencies', async () => {
  const fixtureRoots = await fixture()
  await source(fixtureRoots.sourceRoot, 'packages/client/chat', '@deepseek-ai/dsh-client-ui-chat', { devDependencies: { '@deepseek-ai/dsh-client-test-runtime': 'workspace:*' } })
  const report = await inspectUiMigration(fixtureRoots)
  expect(report.items[0].blockers).toContain('missing-export:./lib/client.js')
  expect(report.items[0].externalWorkspaceDependencies).toContain('devDependencies:@deepseek-ai/dsh-client-test-runtime')
})
