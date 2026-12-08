import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { SlotCore } from '@deepseek-ai/dsh-client-ui-slots'
import { expect, it } from 'vitest'
import { verifyPackagedOwnedUi } from '../scripts/verify-packaged-owned-ui.cjs'

const require = createRequire(import.meta.url)
const asar = require('@electron/asar')
const { clients: names, libraries } = JSON.parse(await readFile('packages/dsh-client-ui-source/desktop-modules.json', 'utf8'))
const sharedLibraries = libraries.filter(name => name !== 'ui-primitives')
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

it('loads the exact source-built modules and declarations without their old patches', async () => {
  for (const name of names) {
    const directory = path.resolve('.build/owned-settings-ui', name)
    const manifest = JSON.parse(await readFile(path.join(directory, 'build-inputs.json'), 'utf8'))
    const installed = path.dirname(require.resolve(manifest.package + '/package.json'))
    const bytes = await readFile(path.join(installed, 'lib/client.js'))
    expect(sha256(bytes)).toBe(manifest.clientSha256)
    expect(bytes.toString()).toContain(`id:"${manifest.package}"`)
    for (const [source, hash] of Object.entries(manifest.inputs)) {
      expect(sha256(await readFile(path.join('packages/dsh-client-ui-source', source)))).toBe(hash)
    }
    expect(await readFile(path.join(installed, 'lib/types/client/index.d.ts'), 'utf8')).toBe(
      await readFile(path.join(directory, 'lib/types/client/index.d.ts'), 'utf8'))
    for (const [file, hash] of Object.entries(manifest.assetSha256)) {
      expect(sha256(await readFile(path.join(installed, file)))).toBe(hash)
    }
    await expect(readFile(`patches/@deepseek-ai+dsh-client-${name}+0.2.1-rc.2.patch`)).rejects.toMatchObject({ code: 'ENOENT' })
  }
})

it('keeps declared slots owned by their registrar and clears children on disposal', () => {
  const slots = new SlotCore()
  const slot = 'desktop.test.child'
  const component = () => null
  expect(() => slots.register({ name: slot }, component)).toThrow('not declared')
  const release = slots.register({ name: 'root', children: { [slot]: { kind: 'single', scope: 'root' } } }, component)
  const releaseChild = slots.register({ name: slot }, component)
  expect(() => slots.register({ name: slot }, component)).toThrow('already has a registration')
  release()
  expect(() => slots.register({ name: slot }, component)).toThrow('not declared')
  expect(releaseChild).not.toThrow()
})

it('registers preview and Xterm chunks under their existing package IDs without eager execution', async () => {
  for (const [name, chunks] of [
    ['ui-sidebar-documentpreview', ['client.pdf.js', 'client.excel.js', 'client.frontmatter-fields.js']],
    ['ui-sidebar-terminal', ['client.terminal.js']],
  ]) {
    const directory = path.resolve('.build/owned-settings-ui', name)
    const registrations = []
    for (const file of ['client.js', ...chunks]) {
      runInNewContext(await readFile(path.join(directory, 'lib', file), 'utf8'), {
        window: { __ModuleLoader__: { load: registration => registrations.push(registration) } },
      })
    }
    expect(registrations.map(row => row.id)).toEqual(Array(1 + chunks.length).fill(`@deepseek-ai/dsh-client-${name}`))
    expect(registrations.map(row => row.chunk)).toEqual([undefined, ...chunks])
    expect(registrations.every(row => typeof row.factory === 'function')).toBe(true)
  }
})

it('accepts packaged source builds and rejects a stale installed module', async () => {
  const temp = await mkdtemp(path.join(tmpdir(), 'owned-ui-package-'))
  try {
    const files = []
    for (const name of [...names, ...sharedLibraries]) {
      const from = path.resolve('.build/owned-settings-ui', name)
      const to = `node_modules/@deepseek-ai/dsh-client-${name}`
      await cp(from, path.join(temp, 'input', to), { recursive: true })
      files.push({ from, to })
    }
    for (const [from, to] of [
      [path.resolve('.build/owned-primitives'), 'node_modules/@deepseek-ai/dsh-client-ui-primitives'],
      [path.resolve('.build/owned-frontend'), 'node_modules/@deepseek-ai/dsh-web-frontend/dist'],
    ]) {
      await cp(from, path.join(temp, 'input', to), { recursive: true })
      files.push({ from, to })
    }
    await mkdir(path.join(temp, 'resources'))
    const archive = path.join(temp, 'resources/app.asar')
    await asar.createPackage(path.join(temp, 'input'), archive)
    expect(() => verifyPackagedOwnedUi(path.join(temp, 'resources'), files)).not.toThrow()
    asar.uncache(archive)
    await writeFile(path.join(temp, 'input', files[0].to, 'lib/client.js'), 'stale client')
    await asar.createPackage(path.join(temp, 'input'), archive)
    expect(() => verifyPackagedOwnedUi(path.join(temp, 'resources'), files)).toThrow('differs from its source build')
    await cp(files[0].from, path.join(temp, 'input', files[0].to), { recursive: true })
    const preview = files.find(item => item.to.endsWith('/dsh-client-ui-sidebar-documentpreview'))
    const pdf = 'lib/client.pdf.js'
    await writeFile(path.join(temp, 'input', preview.to, pdf), 'stale PDF renderer')
    asar.uncache(archive)
    await asar.createPackage(path.join(temp, 'input'), archive)
    expect(() => verifyPackagedOwnedUi(path.join(temp, 'resources'), files)).toThrow(pdf)
    await cp(path.join(preview.from, pdf), path.join(temp, 'input', preview.to, pdf))
    const frontend = files.at(-1)
    const manifest = JSON.parse(await readFile(path.join(frontend.from, 'desktop-source-build.json'), 'utf8'))
    const chunk = Object.keys(manifest.files).find(file => file.endsWith('.js'))
    await writeFile(path.join(temp, 'input', frontend.to, chunk), 'stale shared frontend chunk')
    asar.uncache(archive)
    await asar.createPackage(path.join(temp, 'input'), archive)
    expect(() => verifyPackagedOwnedUi(path.join(temp, 'resources'), files)).toThrow('differs from its source build')
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})
