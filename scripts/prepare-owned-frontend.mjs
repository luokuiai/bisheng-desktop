import { build } from 'vite'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { lockWorkspacePublication } from './publish-workspace-assets.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const source = path.join(root, 'packages/dsh-web-frontend-source')
const cache = path.join(root, '.build')
await mkdir(cache, { recursive: true })
const staging = await mkdtemp(path.join(cache, 'owned-frontend-'))
const output = path.join(staging, 'next')
const published = path.join(cache, 'owned-frontend')
const live = path.join(root, 'node_modules/@deepseek-ai/dsh-web-frontend/dist')
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const roster = JSON.parse(await readFile(path.join(root, 'packages/dsh-client-ui-source/desktop-modules.json'), 'utf8'))
const sharedUi = roster.libraries.filter(name => name !== 'ui-primitives')
const libraryBuild = name => path.join(cache, 'owned-settings-ui', name)
try {
  await build({
    configFile: false, root: source, base: './', publicDir: false, logLevel: 'warn',
    resolve: { dedupe: ['react', 'react-dom'], alias: [
      { find: /^@deepseek-ai\/dsh-client-web$/, replacement: path.join(source, 'shell/src/index.ts') },
      { find: /^@deepseek-ai\/dsh-client-ui-primitives$/, replacement: path.join(root, '.build/owned-primitives/lib/index.js') },
      ...sharedUi.map(name => ({ find: `@deepseek-ai/dsh-client-${name}`, replacement: path.join(libraryBuild(name), 'lib/index.js') })),
      { find: /^@deepseek-ai\/dsh-client-ui-theme\/brand-font\.css$/, replacement: path.join(root, '.build/owned-settings-ui/ui-theme/lib/styles/brand-font.css') },
      { find: /^node:module$/, replacement: path.join(source, 'src/node-module-stub.ts') },
    ] },
    define: { 'process.versions.node': '"0.0.0"', 'process.execArgv': '[]', 'process.env.CORDIS_SHARED': 'undefined' },
    esbuild: { jsx: 'automatic' },
    build: { outDir: output, emptyOutDir: true, target: 'chrome140', assetsInlineLimit: 0, reportCompressedSize: false },
  })
  // Public assets remain pinned redistribution inputs. Runtime JS and CSS are
  // emitted above; an old compiled entry is never copied into the new build.
  for (const name of await readdir(live)) {
    if (/\.(?:svg|txt)$/.test(name)) await cp(path.join(live, name), path.join(output, name))
  }
  await cp(path.join(source, 'manifest.webmanifest'), path.join(output, 'manifest.webmanifest'))
  for (const [from, to] of [['icon.png', 'dsh-desktop-logo.png'], ['logo-light.png', 'dsh-desktop-logo-light.png'], ['logo-dark.png', 'dsh-desktop-logo-dark.png']]) {
    await cp(path.join(root, 'build', from), path.join(output, to))
  }
  await cp(path.join(source, 'LICENSE'), path.join(output, 'NOTICE.desktop-frontend.txt'))
  await cp(path.join(root, '.build/owned-settings-ui/ui-theme/lib/styles/Montserrat-OFL.txt'), path.join(output, 'NOTICE.Montserrat-OFL.txt'))
  const inputs = {}
  for (const name of await readdir(source, { recursive: true })) {
    if (/\.(?:ts|css|html|json|webmanifest)$/.test(name)) inputs[name.replaceAll('\\', '/')] = sha256(await readFile(path.join(source, name)))
  }
  const files = {}
  for (const name of await readdir(output, { recursive: true })) {
    if (/\.[^./\\]+$/.test(name)) files[name.replaceAll('\\', '/')] = sha256(await readFile(path.join(output, name)))
  }
  const primitives = JSON.parse(await readFile(path.join(cache, 'owned-primitives/build-inputs.json'), 'utf8'))
  const libraries = await Promise.all(sharedUi.map(async name => JSON.parse(await readFile(path.join(libraryBuild(name), 'build-inputs.json'), 'utf8'))))
  await writeFile(path.join(output, 'desktop-source-build.json'), JSON.stringify({ inputs, primitives, libraries, files }, null, 2) + '\n')
  const release = await lockWorkspacePublication(cache)
  try {
    // Publish index.html last; retained renderers may still request old hashes.
    for (const name of [...Object.keys(files).filter(name => name !== 'index.html'), 'desktop-source-build.json', 'index.html']) {
      const file = path.join(live, name)
      await mkdir(path.dirname(file), { recursive: true })
      await cp(path.join(output, name), file + '.desktop-next')
      await rename(file + '.desktop-next', file)
    }
    let moved = false
    const previous = path.join(staging, 'previous')
    try { await rename(published, previous); moved = true } catch (error) { if (error.code !== 'ENOENT') throw error }
    try { await rename(output, published) } catch (error) {
      if (moved) await rename(previous, published)
      throw error
    }
  } finally { await release() }
  console.log('Built Desktop frontend with owned primitives and a single static module seed')
} finally { await rm(staging, { recursive: true, force: true }) }
