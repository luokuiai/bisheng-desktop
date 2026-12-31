import { build } from 'esbuild'
import { transform } from 'lightningcss'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { copyFile, cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { documentPreviewAssets } from './owned-document-preview-assets.mjs'
import { lockWorkspacePublication } from './publish-workspace-assets.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const sourceRoot = path.join(root, 'packages/dsh-client-ui-source')
const cache = path.join(root, '.build')
const published = path.join(cache, 'owned-settings-ui')
const { clients: names } = JSON.parse(await readFile(path.join(sourceRoot, 'desktop-modules.json'), 'utf8'))
const desktopManifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const buildEnvironment = {
  'process.env.DSH_CLIENT_TITLE': JSON.stringify(process.env.DSH_CLIENT_TITLE ?? desktopManifest.build.productName),
  'process.env.DSH_CLIENT_VERSION': JSON.stringify(process.env.DSH_CLIENT_VERSION ?? desktopManifest.version),
  'process.env.DSH_CLIENT_COMMIT_HASH': process.env.DSH_CLIENT_COMMIT_HASH === undefined ? 'undefined' : JSON.stringify(process.env.DSH_CLIENT_COMMIT_HASH),
  'process.env.DSH_CLIENT_GIT_DIRTY': JSON.stringify(process.env.DSH_CLIENT_GIT_DIRTY ?? 'false'),
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

const mimeTypes = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject',
}

async function inlineCssUrls(css, file) {
  const matches = [...css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)]
  let result = css
  for (const match of matches.reverse()) {
    const value = match[2]
    if (/^(?:data:|https?:|#|blob:)/i.test(value)) continue
    const clean = value.split(/[?#]/)[0]
    const resolved = path.resolve(path.dirname(file), clean)
    let bytes
    try { bytes = await readFile(resolved) } catch { continue }
    const mime = mimeTypes[path.extname(resolved).toLowerCase()] ?? 'application/octet-stream'
    const data = `data:${mime};base64,${bytes.toString('base64')}`
    const start = match.index
    const end = start + match[0].length
    result = result.slice(0, start) + `url("${data}")` + result.slice(end)
  }
  return result
}

async function buildModule(name, output) {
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
    if (file.startsWith(sourceRoot + path.sep)) inputs.set(path.relative(sourceRoot, file).replaceAll('\\', '/'), hash(bytes))
    return bytes
  }
  await record(path.join(source, 'package.json'))
  await record(path.join(source, 'desktop-build.json'))
  await record(path.join(sourceRoot, 'desktop-modules.json'))
  await record(path.join(sourceRoot, 'LICENSE'))
  const preview = name === 'ui-sidebar-documentpreview' ? await documentPreviewAssets() : undefined
  const cssModule = (id, css, classes) => ({ loader: 'js', contents: `const id=${JSON.stringify(id)};
    if(typeof document !== 'undefined' && !document.querySelector('style[data-plugin-css='+JSON.stringify(id)+']')){
      const style=document.createElement('style');style.dataset.pluginCss=id;style.dataset.plugin=${JSON.stringify(manifest.name)};style.textContent=${JSON.stringify(css)};document.head.appendChild(style)
    }
    export default ${JSON.stringify(classes)}` })
  const hostModules = [...new Set((compatibility.hostModules ?? []).flatMap(specifier => {
    if (!specifier.startsWith('@deepseek-ai/')) return [specifier]
    const pair = specifier.endsWith('/client') ? [specifier, specifier.slice(0, -'/client'.length)] : [specifier, `${specifier}/client`]
    return pair
  }))]
  const cssModuleRelative = file => path.relative(path.join(source, 'src'), file).replaceAll('\\', '/')
  const styleId = file => {
    if (file.startsWith(source + path.sep)) return `${manifest.name}/src/${path.relative(path.join(source, 'src'), file).replaceAll('\\', '/')}`
    if (file.startsWith(root + path.sep + 'node_modules' + path.sep)) return file.slice((root + path.sep + 'node_modules' + path.sep).length).replaceAll('\\', '/')
    return `${manifest.name}/${path.basename(file)}`
  }
  const buildOptions = {
    absWorkingDir: root,
    bundle: true, write: false,
    platform: 'browser', format: 'cjs', target: 'chrome140', jsx: 'automatic', metafile: true, charset: 'utf8',
    external: hostModules, packages: 'bundle', nodePaths: [path.join(root, 'node_modules')],
    define: { ...buildEnvironment, 'process.env.NODE_ENV': '"production"' },
    tsconfigRaw: { compilerOptions: { jsx: 'react-jsx', target: 'ES2022' } },
    loader: { '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.jpeg': 'dataurl', '.webp': 'dataurl', '.gif': 'dataurl', '.woff': 'dataurl', '.woff2': 'dataurl' },
    plugins: [{ name: 'owned-rrule-default', setup(builder) {
      const entry = path.join(root, 'node_modules/rrule/dist/esm/index.js')
      builder.onResolve({ filter: /^rrule$/ }, () => ({ path: 'rrule', namespace: 'owned-rrule-default' }))
      builder.onLoad({ filter: /.*/, namespace: 'owned-rrule-default' }, () => ({
        loader: 'js', resolveDir: path.dirname(entry),
        contents: `import * as rrule from './index.js'\nexport default rrule\nexport * from './index.js'\n`,
      }))
    } }, { name: 'owned-ui-css', setup(builder) {
      builder.onResolve({ filter: /\.css\?inline$/ }, args => {
        const file = args.path.slice(0, -'?inline'.length)
        return { path: file.startsWith('.') ? path.resolve(args.resolveDir, file) : require.resolve(file), namespace: 'owned-inline-css' }
      })
      builder.onLoad({ filter: /.*/, namespace: 'owned-inline-css' }, async ({ path: file }) => ({
        loader: 'text', contents: file.startsWith(source + path.sep) ? (await record(file)).toString('utf8') : await readFile(file, 'utf8'),
      }))
      builder.onLoad({ filter: /\.module\.css$/ }, async ({ path: file }) => {
        // Preserve public Desktop CSS integration names while rebuilding from source.
        const relative = cssModuleRelative(file)
        const prefix = compatibility.cssNames[relative]
        const id = `${manifest.name}/${relative}`
        const sourceCss = (await record(file)).toString('utf8')
        const css = await inlineCssUrls(sourceCss, file)
        const styles = transform({ filename: file, code: Buffer.from(css), minify: true,
          cssModules: { pattern: `${prefix ?? `owned_${hash(id).slice(0, 8)}`}_[local]` } })
        // Lightning CSS exposes a hash map whose enumeration differs by process.
        // Stable keys keep identical source builds byte-identical across installs.
        const classes = Object.fromEntries(Object.entries(styles.exports).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => [key, value.name]))
        return cssModule(id, styles.code.toString(), classes)
      })
      builder.onLoad({ filter: /\.css$/ }, async ({ path: file }) => {
        const id = styleId(file)
        let css = (file.startsWith(source + path.sep) ? (await record(file)).toString('utf8') : await readFile(file, 'utf8'))
        css = await inlineCssUrls(css, file)
        return cssModule(id, css, {})
      })
    } }],
  }
  const main = 'client.js'
  const sources = { [main]: 'client/index.ts', ...compatibility.chunks,
    ...(compatibility.hostEntry ? { 'index.js': compatibility.hostEntry } : {}) }
  const files = {}
  for (const [file, entryPoint] of Object.entries(sources)) {
    const extra = preview && ['client.excel.js', 'client.pdf.js'].includes(file) ? preview : undefined
    const host = entryPoint === compatibility.hostEntry
    const result = await build({
      ...buildOptions, entryPoints: [path.join(source, 'src', entryPoint)],
      ...(host ? { platform: 'node', target: 'node22', format: 'esm', packages: 'external', external: undefined, loader: undefined } : {}),
      define: { ...buildOptions.define, ...extra?.define },
      plugins: [...buildOptions.plugins, ...(extra ? [extra.plugin] : [])],
    })
    if (result.outputFiles.length !== 1) throw new Error(`Unexpected build outputs: ${manifest.name}/${file}`)
    for (const input of Object.keys(result.metafile.inputs)) {
      const absolute = path.resolve(root, input.replace(/^owned-excel-worker:/, ''))
      if (absolute.startsWith(source + path.sep)) await record(absolute)
    }
    const chunk = file === main ? '' : `chunk:${JSON.stringify(file)},`
    const code = host
      ? result.outputFiles[0].text
      : `window.__ModuleLoader__.load({id:${JSON.stringify(manifest.name)},${chunk}factory:(require)=>{var module={exports:{}};var exports=module.exports;\n${result.outputFiles[0].text}\nreturn module.exports}})\n`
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
  const runtime = { ...sdk, dsh: manifest.dsh }
  await writeFile(path.join(target, 'package.json'), JSON.stringify(runtime, null, 2) + '\n')
  await writeFile(path.join(target, 'build-inputs.json'), JSON.stringify({ package: manifest.name, version: manifest.version,
    inputs: Object.fromEntries([...inputs].sort()),
    clientSha256: files['lib/client.js'], assetSha256: { ...assetSha256,
      ...Object.fromEntries(Object.entries(files).filter(([file]) => file !== 'lib/client.js')) },
    buildEnvironment }, null, 2) + '\n')
}

async function statIfPresent(file) {
  try { return await lstat(file) } catch (error) { if (error.code !== 'ENOENT') throw error }
}

// client-hmr watches the entry's stat, not its bytes. Replacing an identical
// layout entry tears down the running renderer's only root registration.
export async function projectClient(target, installed, compatibility) {
  const entry = 'lib/client.js'
  const chunks = new Set(Object.keys(compatibility.chunks ?? {}).map(file => `lib/${file}`))
  const files = ['package.json']
  if (compatibility.hostEntry) files.push('lib/index.js')
  if (compatibility.notices?.length || path.basename(target) === 'ui-sidebar-documentpreview') files.push('THIRD-PARTY.desktop-ui.txt')
  const directories = ['lib/types', ...(compatibility.assets ?? []).map(directory => `lib/${directory}`)]
  if ((await readdir(target)).includes('locale')) directories.push('locale')
  for (const directory of directories) {
    for (const file of await readdir(path.join(target, directory), { recursive: true, withFileTypes: true })) {
      if (file.isFile()) files.push(path.relative(target, path.join(file.parentPath, file.name)))
    }
  }

  // A changed lazy chunk needs a new entry revision even if its loader is
  // byte-identical. Stage every change before publishing the entry last.
  // The publication lock serializes writers. Keep the staged entry across an
  // interruption: renaming it into place also clears the pending refresh.
  const scratch = path.join(installed, '.desktop-next-owned-ui')
  const pending = path.join(scratch, 'entry')
  const previous = await statIfPresent(scratch)
  if (previous && !previous.isDirectory()) throw new Error(`Expected a UI staging directory: ${scratch}`)
  const staged = previous ? await readdir(scratch, { withFileTypes: true }) : []
  if (staged.some(file => !file.isFile() || !/^(entry|\d+)$/.test(file.name))) throw new Error(`Unexpected UI staging files: ${scratch}`)
  const changes = []
  let chunkChanged = staged.some(file => file.name === 'entry')
  for (const file of [...files, ...chunks, entry]) {
    const source = path.join(target, file)
    const destination = path.join(installed, file)
    const bytes = await readFile(source)
    const current = await statIfPresent(destination)
    if (current && !current.isFile()) throw new Error(`Expected a regular UI file: ${destination}`)
    if (!(file === entry && chunkChanged) && current?.size === bytes.length && bytes.equals(await readFile(destination))) continue
    if (chunks.has(file)) chunkChanged = true
    changes.push({ source, destination, next: path.join(scratch, String(changes.length)) })
  }
  if (!changes.length && !previous) return
  if (!previous) await mkdir(scratch)
  try {
    for (const file of staged) if (file.name !== 'entry') await rm(path.join(scratch, file.name))
    for (const { source, destination, next } of changes) {
      await mkdir(path.dirname(destination), { recursive: true })
      await copyFile(source, next)
    }
    if (chunkChanged) {
      const last = changes.at(-1)
      await rename(last.next, pending)
      last.next = pending
    }
    for (const { next, destination } of changes) await rename(next, destination)
  } finally {
    if (!await statIfPresent(pending)) await rm(scratch, { recursive: true, force: true })
  }
}

async function publishClients(staging, output) {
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
      await projectClient(target, installed, compatibility)
    }
  } finally { await release() }
}

if (import.meta.main) {
  await mkdir(cache, { recursive: true })
  const staging = await mkdtemp(path.join(cache, 'owned-ui-'))
  const output = path.join(staging, 'next')
  try {
    execFileSync(process.execPath, [path.join(root, 'scripts/check-owned-settings-ui.mjs'), '--emit', `--output=${path.join(output, 'types')}`], { stdio: 'inherit' })
    for (const name of names) await buildModule(name, output)
    await publishClients(staging, output)
    console.log(`Built ${names.length} Desktop-owned UI clients from source`)
  } finally { await rm(staging, { recursive: true, force: true }) }
}
