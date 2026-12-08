import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { lockWorkspacePublication } from './publish-workspace-assets.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const source = path.join(root, 'packages/dsh-client-ui-source/ui-primitives')
const cache = path.join(root, '.build')
await mkdir(cache, { recursive: true })
const staging = await mkdtemp(path.join(cache, 'owned-primitives-'))
const target = path.join(staging, 'next')
const published = path.join(cache, 'owned-primitives')
const inputs = new Map()
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const record = async file => {
  const bytes = await readFile(file)
  inputs.set(path.relative(source, file).replaceAll('\\', '/'), sha256(bytes))
  return bytes
}
try {
  execFileSync(process.execPath, [path.join(root, 'scripts/check-owned-settings-ui.mjs'), '--emit', `--output=${path.join(staging, 'types')}`], { stdio: 'inherit' })
  await mkdir(path.join(target, 'lib'), { recursive: true })
  await cp(path.join(staging, 'types/ui-primitives/src'), path.join(target, 'lib/types'), { recursive: true })
  const result = await build({
    absWorkingDir: root, entryPoints: [path.join(source, 'src/index.ts')],
    outfile: path.join(target, 'lib/index.js'), bundle: true, format: 'esm', platform: 'browser',
    packages: 'external', target: 'chrome140', jsx: 'automatic', metafile: true, charset: 'utf8',
    tsconfigRaw: { compilerOptions: { jsx: 'react-jsx', target: 'ES2022' } },
    plugins: [{ name: 'owned-primitives-css', setup(builder) {
      builder.onResolve({ filter: /\.css$/ }, async args => {
        if (!args.path.startsWith('.')) return { path: args.path, external: true }
        const file = path.resolve(args.resolveDir, args.path)
        const relative = path.relative(path.join(source, 'src'), file)
        if (relative.startsWith('..')) throw new Error('Primitive CSS escaped its source root')
        const output = path.join(target, 'lib', relative)
        await mkdir(path.dirname(output), { recursive: true })
        await writeFile(output, await record(file))
        return { path: './' + relative.replaceAll('\\', '/'), external: true }
      })
    } }],
  })
  for (const file of Object.keys(result.metafile.inputs)) await record(path.resolve(root, file))
  const sdkPath = path.join(root, 'node_modules/@deepseek-ai/dsh-client-ui-primitives')
  const sdk = JSON.parse(await readFile(path.join(sdkPath, 'package.json'), 'utf8'))
  const manifest = JSON.parse(await record(path.join(source, 'package.json')))
  if (manifest.version !== sdk.version) throw new Error('Owned primitives/SDK version mismatch')
  await writeFile(path.join(target, 'package.json'), JSON.stringify(sdk, null, 2) + '\n')
  await cp(path.join(source, '../LICENSE'), path.join(target, 'NOTICE.desktop-ui.txt'))
  const outputs = {}
  for (const file of await readdir(path.join(target, 'lib'), { recursive: true })) {
    if (file.endsWith('.js') || file.endsWith('.css') || file.endsWith('.d.ts')) outputs['lib/' + file.replaceAll('\\', '/')] = sha256(await readFile(path.join(target, 'lib', file)))
  }
  await writeFile(path.join(target, 'build-inputs.json'), JSON.stringify({ package: sdk.name, version: sdk.version,
    inputs: Object.fromEntries([...inputs].sort()), outputs }, null, 2) + '\n')
  const release = await lockWorkspacePublication(cache)
  try {
    let moved = false
    const previous = path.join(staging, 'previous')
    try { await rename(published, previous); moved = true } catch (error) { if (error.code !== 'ENOENT') throw error }
    try { await rename(target, published) } catch (error) {
      if (moved) await rename(previous, published)
      throw error
    }
    for (const name of Object.keys(outputs)) {
      const file = path.join(sdkPath, name)
      await mkdir(path.dirname(file), { recursive: true })
      await cp(path.join(published, name), file + '.desktop-next')
      await rename(file + '.desktop-next', file)
    }
  } finally { await release() }
  console.log('Built Desktop-owned primitives from source')
} finally { await rm(staging, { recursive: true, force: true }) }
