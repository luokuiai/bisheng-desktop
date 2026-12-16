import { build } from 'esbuild'
import { transform } from 'lightningcss'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { documentPreviewAssets } from './owned-document-preview-assets.mjs'
import { lockWorkspacePublication } from './publish-workspace-assets.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const sourceRoot = path.join(root, 'packages/dsh-client-ui-source')
const cache = path.join(root, '.build')
await mkdir(cache, { recursive: true })
const staging = await mkdtemp(path.join(cache, 'owned-ui-'))
const output = path.join(staging, 'next')
const published = path.join(cache, 'owned-settings-ui')
const { clients, libraries } = JSON.parse(await readFile(path.join(sourceRoot, 'desktop-modules.json'), 'utf8'))
// Primitives publish linked CSS for the frontend's static Vite build.
const linkedLibraries = libraries.filter(name => name !== 'ui-primitives')
const names = [...clients, ...linkedLibraries]
const desktopManifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const buildEnvironment = {
  'process.env.DSH_CLIENT_TITLE': JSON.stringify(process.env.DSH_CLIENT_TITLE ?? desktopManifest.build.productName),
  'process.env.DSH_CLIENT_VERSION': JSON.stringify(process.env.DSH_CLIENT_VERSION ?? desktopManifest.version),
  'process.env.DSH_CLIENT_COMMIT_HASH': process.env.DSH_CLIENT_COMMIT_HASH === undefined ? 'undefined' : JSON.stringify(process.env.DSH_CLIENT_COMMIT_HASH),
  'process.env.DSH_CLIENT_GIT_DIRTY': JSON.stringify(process.env.DSH_CLIENT_GIT_DIRTY ?? 'false'),
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

async function buildModule(name) {
  const clientModule = clients.includes(name)
  const source = path.join(sourceRoot, name)
  const manifest = JSON.parse(await readFile(path.join(source, 'package.json'), 'utf8'))
  const installed = path.dirname(require.resolve(manifest.name + '/package.json'))
  const sdk = JSON.parse(await readFile(path.join(installed, 'package.json'), 'utf8'))
  if (sdk.version !== manifest.version) throw new Error(`Owned UI/SDK version mismatch: ${manifest.name}`)
  const target = path.join(output, name)
  await mkdir(path.join(target, 'lib'), { recursive: true })
  const compatibility = JSON.parse(await readFile(path.join(source, 'desktop-build.json'), 'utf8'))
  const inputs = new Map()
  const assetSha256 = {}
  const record = async file => {
    const bytes = await readFile(file)
    inputs.set(path.relative(sourceRoot, file).replaceAll('\\', '/'), hash(bytes))
    return bytes
  }
  await record(path.join(source, 'package.json'))
  await record(path.join(source, 'desktop-build.json'))
  await record(path.join(sourceRoot, 'desktop-modules.json'))
  await record(path.join(sourceRoot, 'LICENSE'))
  const preview = name === 'ui-sidebar-documentpreview' ? await documentPreviewAssets() : undefined
  const cssModule = (id, css, classes) => ({ loader: 'js', contents: `const id=${JSON.stringify(id)};
    if(typeof document !== 'undefined' && !document.querySelector('style[data-plugin-css='+JSON.stringify(id)+']')){
      const style=document.createElement('style');style.dataset.pluginCss=id;style.dataset.plugin=${JSON.stringify(manifest.name)};style.textContent=${JSON.stringify(css)};document.head.append(style)
    }
    export default ${JSON.stringify(classes)}` })
  const buildOptions = {
    absWorkingDir: root,
    bundle: true, write: false,
    platform: 'browser', format: clientModule ? 'cjs' : 'esm', target: 'chrome140', jsx: 'automatic', metafile: true, charset: 'utf8',
    external: compatibility.hostModules, packages: clientModule ? 'bundle' : 'external', nodePaths: [path.join(root, 'node_modules')],
    define: { ...buildEnvironment, 'process.env.NODE_ENV': '"production"' },
    tsconfigRaw: { compilerOptions: { jsx: 'react-jsx', target: 'ES2022' } },
    loader: { '.svg': 'dataurl', '.png': 'dataurl' },
    plugins: [{ name: 'owned-settings-css', setup(builder) {
      builder.onResolve({ filter: /\.css\?inline$/ }, args => {
        const file = args.path.slice(0, -'?inline'.length)
        return { path: file.startsWith('.') ? path.resolve(args.resolveDir, file) : require.resolve(file), namespace: 'owned-inline-css' }
      })
      builder.onLoad({ filter: /.*/, namespace: 'owned-inline-css' }, async ({ path: file }) => ({
        loader: 'text', contents: file.startsWith(source + path.sep) ? await record(file) : await readFile(file),
      }))
      builder.onLoad({ filter: /\.module\.css$/ }, async ({ path: file }) => {
        // Preserve public Desktop CSS integration names while rebuilding from source.
        const relative = path.relative(path.join(source, 'src'), file).replaceAll('\\', '/')
        const prefix = compatibility.cssNames[relative]
        const id = `${manifest.name}/${relative}`
        const styles = transform({ filename: file, code: await record(file), minify: true,
          cssModules: { pattern: `${prefix ?? `owned_${hash(id).slice(0, 8)}`}_[local]` } })
        // Lightning CSS exposes a hash map whose enumeration differs by process.
        // Stable keys keep identical source builds byte-identical across installs.
        const classes = Object.fromEntries(Object.entries(styles.exports).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => [key, value.name]))
        return cssModule(id, styles.code.toString(), classes)
      })
      builder.onLoad({ filter: /[/\\]@xterm[/\\]xterm[/\\]css[/\\]xterm\.css$/ }, async ({ path: file }) =>
        cssModule('@xterm/xterm/css/xterm.css', await readFile(file, 'utf8'), {}))
    } }],
  }
  const main = clientModule ? 'client.js' : 'index.js'
  const sources = { [main]: clientModule ? 'client/index.ts' : 'index.ts', ...compatibility.chunks,
    ...(compatibility.hostEntry ? { 'index.js': compatibility.hostEntry } : {}) }
  const files = {}
  for (const [file, entryPoint] of Object.entries(sources)) {
    const extra = preview && ['client.excel.js', 'client.pdf.js'].includes(file) ? preview : undefined
    const result = await build({
      ...buildOptions, entryPoints: [path.join(source, 'src', entryPoint)],
      ...(entryPoint === compatibility.hostEntry ? { platform: 'node', target: 'node22', format: 'esm', packages: 'external' } : {}),
      define: { ...buildOptions.define, ...extra?.define },
      plugins: [...buildOptions.plugins, ...(extra ? [extra.plugin] : [])],
    })
    if (result.outputFiles.length !== 1) throw new Error(`Unexpected build outputs: ${manifest.name}/${file}`)
    for (const input of Object.keys(result.metafile.inputs)) {
      const absolute = path.resolve(root, input.replace(/^owned-excel-worker:/, ''))
      if (absolute.startsWith(source + path.sep)) await record(absolute)
    }
    const chunk = file === main ? '' : `chunk:${JSON.stringify(file)},`
    const code = clientModule && entryPoint !== compatibility.hostEntry
      ? `window.__ModuleLoader__.load({id:${JSON.stringify(manifest.name)},${chunk}factory:(require)=>{var module={exports:{}};var exports=module.exports;\n${result.outputFiles[0].text}\nreturn module.exports}})\n`
      : result.outputFiles[0].text
    files[`lib/${file}`] = hash(code)
    await writeFile(path.join(target, 'lib', file), code)
  }
  const notices = []
  for (const license of compatibility.notices ?? []) {
    const bytes = license.startsWith('./') ? await record(path.join(source, license)) : await readFile(path.join(root, 'node_modules', license))
    notices.push(`${license}\n\n${bytes.toString('utf8').trimEnd()}`)
  }
  for (const file of preview?.licenseFiles ?? []) {
    const name = path.relative(path.dirname(require.resolve('pdfjs-dist/package.json')), file).replaceAll('\\', '/')
    notices.push(`pdfjs-dist/${name}\n\n${(await readFile(file, 'utf8')).trimEnd()}`)
  }
  if (notices.length) {
    const file = 'THIRD-PARTY.desktop-ui.txt'
    const text = notices.join('\n\n') + '\n'
    await writeFile(path.join(target, file), text)
    assetSha256[file] = hash(text)
  }
  await cp(path.join(sourceRoot, 'LICENSE'), path.join(target, 'NOTICE.desktop-ui.txt'))
  await cp(path.join(output, 'types', name, 'src'), path.join(target, 'lib/types'), { recursive: true })
  for (const directory of compatibility.assets ?? []) {
    const assets = path.join(source, 'src', directory)
    for (const file of await readdir(assets, { recursive: true, withFileTypes: true })) {
      if (file.isFile()) {
        const asset = path.join(file.parentPath, file.name)
        assetSha256[`lib/${directory}/${path.relative(assets, asset).replaceAll('\\', '/')}`] = hash(await record(asset))
      }
    }
    await cp(assets, path.join(target, 'lib', directory), { recursive: true })
  }
  if (await readdir(source).then(files => files.includes('locale'))) {
    const locale = path.join(source, 'locale')
    for (const name of await readdir(locale)) assetSha256[`locale/${name}`] = hash(await record(path.join(locale, name)))
    await cp(locale, path.join(target, 'locale'), { recursive: true })
  }
  const runtime = clientModule ? { ...sdk, dsh: manifest.dsh } : sdk
  await writeFile(path.join(target, 'package.json'), JSON.stringify(runtime, null, 2) + '\n')
  await writeFile(path.join(target, 'build-inputs.json'), JSON.stringify({ package: manifest.name, version: manifest.version,
    inputs: Object.fromEntries([...inputs].sort()),
    ...(clientModule ? { clientSha256: files['lib/client.js'], assetSha256: { ...assetSha256,
      ...Object.fromEntries(Object.entries(files).filter(([file]) => file !== 'lib/client.js')) } } : { outputs: files }),
    buildEnvironment }, null, 2) + '\n')
}
async function publishClients() {
  const release = await lockWorkspacePublication(cache)
  try {
    let moved = false
    const previous = path.join(staging, 'previous')
    try { await rename(published, previous); moved = true } catch (error) { if (error.code !== 'ENOENT') throw error }
    try { await rename(output, published) } catch (error) {
      if (moved) await rename(previous, published)
      throw error
    }
    for (const name of names) {
      const target = path.join(published, name)
      const manifest = JSON.parse(await readFile(path.join(target, 'package.json'), 'utf8'))
      const installed = path.dirname(require.resolve(manifest.name + '/package.json'))
      // Generated installation projection, rebuilt by the same path after npm ci.
      const compatibility = JSON.parse(await readFile(path.join(sourceRoot, name, 'desktop-build.json'), 'utf8'))
      const entry = clients.includes(name) ? 'lib/client.js' : 'lib/index.js'
      const chunks = Object.keys(compatibility.chunks ?? {}).map(file => `lib/${file}`)
      const files = [...chunks, entry, 'package.json']
      if (compatibility.hostEntry) files.push('lib/index.js')
      if (compatibility.notices?.length) files.push('THIRD-PARTY.desktop-ui.txt')
      for (const file of files) {
        const pending = path.join(installed, file + '.desktop-next')
        await cp(path.join(target, file), pending)
        await rename(pending, path.join(installed, file))
      }
      await cp(path.join(target, 'lib/types'), path.join(installed, 'lib/types'), { recursive: true })
      if (await readdir(target).then(files => files.includes('locale'))) {
        await cp(path.join(target, 'locale'), path.join(installed, 'locale'), { recursive: true })
      }
      for (const directory of compatibility.assets ?? []) await cp(path.join(target, 'lib', directory), path.join(installed, 'lib', directory), { recursive: true })
    }
  } finally { await release() }
}

try {
  execFileSync(process.execPath, [path.join(root, 'scripts/check-owned-settings-ui.mjs'), '--emit', `--output=${path.join(output, 'types')}`], { stdio: 'inherit' })
  for (const name of names) await buildModule(name)
  await publishClients()
  console.log(`Built ${clients.length} Desktop-owned UI clients and ${linkedLibraries.length} static libraries from source`)
} finally { await rm(staging, { recursive: true, force: true }) }
