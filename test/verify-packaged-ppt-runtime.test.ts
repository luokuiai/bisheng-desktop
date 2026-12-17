import { spawnSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const script = join(import.meta.dirname, '../scripts/verify/verify-packaged-ppt-runtime.cjs')
const verifyPackagedPptRuntime = require('../scripts/verify/verify-packaged-ppt-runtime.cjs') as ((
  context: {
    appOutDir: string
    electronPlatformName?: string
    packager: { appInfo: { productFilename: string } }
  }
) => Promise<void>) & {
  countPagePreviews(root: string): Promise<number>
  getExpectedTemplateCount(env?: NodeJS.ProcessEnv): number
}

const cleanups: string[] = []
afterEach(async () => {
  for (const directory of cleanups.splice(0)) await rm(directory, { recursive: true, force: true })
})

describe.runIf(process.platform === 'darwin')('packaged PPT runtime verification', () => {
  it('runs the packaged PPT check outside the app bundle', async () => {
    const appOutDir = await mkdtemp(join(tmpdir(), 'dsh-ppt-packaged-cwd-'))
    cleanups.push(appOutDir)
    const product = 'BISHENG'
    const resources = join(appOutDir, `${product}.app`, 'Contents', 'Resources')
    const helper = join(appOutDir, `${product}.app`, 'Contents', 'Frameworks', `${product} Helper.app`, 'Contents', 'MacOS', `${product} Helper`)
    const report = join(appOutDir, 'helper-cwd.txt')
    await mkdir(resources, { recursive: true })
    await mkdir(dirname(helper), { recursive: true })
    await writeFile(join(resources, 'app.asar'), '')
    await writeFile(helper, `#!/bin/sh\nprintf '%s\\n' "$PWD" > '${report}'\n`)
    await chmod(helper, 0o755)

    await verifyPackagedPptRuntime({ appOutDir, electronPlatformName: 'darwin', packager: { appInfo: { productFilename: product } } })

    const cwd = (await readFile(report, 'utf8')).trim()
    expect(await realpath(cwd)).toBe(await realpath(resources))
  })
})

it('counts page previews without treating source media as gallery previews', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-ppt-page-previews-'))
  cleanups.push(root)
  await mkdir(join(root, 'business', 'template', 'pages'), { recursive: true })
  await mkdir(join(root, 'business', 'template', 'source', 'media'), { recursive: true })
  await writeFile(join(root, 'business', 'template', 'pages', '01.jpg'), 'preview')
  await writeFile(join(root, 'business', 'template', 'pages', '02.jpg'), 'preview')
  await writeFile(join(root, 'business', 'template', 'source', 'media', 'brand.jpg'), 'media')
  expect(await verifyPackagedPptRuntime.countPagePreviews(root)).toBe(2)
})

it('expects 16 templates by default and 17 only when DTT_INCLUDE_GROUP_PPT_TEMPLATE=1', () => {
  expect(verifyPackagedPptRuntime.getExpectedTemplateCount({})).toBe(16)
  expect(verifyPackagedPptRuntime.getExpectedTemplateCount({ DTT_INCLUDE_GROUP_PPT_TEMPLATE: '0' })).toBe(16)
  expect(verifyPackagedPptRuntime.getExpectedTemplateCount({ DTT_INCLUDE_GROUP_PPT_TEMPLATE: '1' })).toBe(17)
})
