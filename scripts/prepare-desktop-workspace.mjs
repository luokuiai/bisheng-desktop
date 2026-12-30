import { build, transform } from 'esbuild'
import { lockWorkspacePublication, publishWorkspace } from './publish-workspace-assets.mjs'
import { compile } from '@tailwindcss/node'
import { Scanner } from '@tailwindcss/oxide'
import postcss from 'postcss'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, writeFile, readdir, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const source = path.join(root, 'packages/dtt-desktop-ui/workspace')
const frontend = path.join(root, 'node_modules/@deepseek-ai/dsh-web-frontend/dist')
const pageScopes = '(.dshWorkspacePages, .dshWorkspacePortal, [data-workspace-right-sidebar-slot])'
const require = createRequire(import.meta.url)
const sharedAccentVariables = {
  '--color-accent-50': '--dsh-accent-50',
  '--color-accent-100': '--dsh-accent-100',
  '--color-accent-200': '--dsh-accent-200',
  '--color-accent-300': '--dsh-accent-300',
  '--color-accent-400': '--dsh-accent-400',
  '--color-accent-500': '--dsh-accent-500',
  '--color-accent-600': '--dsh-accent-600',
  '--color-accent-700': '--dsh-accent-700',
  '--color-accent-800': '--dsh-accent-800',
  '--color-accent-900': '--dsh-accent-900',
  '--color-accent-950': '--dsh-accent-950',
}

function adaptRootSelectors(sheet, documentResetExclusion = '.dshSettingsControl') {
  // Harness owns the document. Resets, dark palettes and themed images must
  // match at each scoped page or portal root when the document changes theme.
  sheet.walkRules(rule => {
    rule.selectors = rule.selectors.map(selector => {
      const pageRoot = /^(?:html|body|:host)(?=[\s.:[>]|$)/u.test(selector)
      const scoped = selector
        .replace(/:root\b|:host(?![\w-])|(?<![\w.#-])(?:html|body)(?=[\s.,:{\[>]|$)/gu, ':scope')
        .replace(/^(?::scope)?\.dark(?=\s|$)/u, ':scope:where(.dark, .dark *)')
      return pageRoot ? scoped.replace(/^:scope/u, `:scope:not(:where(${documentResetExclusion}))`) : scoped
    })
  })
}

async function buildSharedUiStyles(outdir) {
  const published = require.resolve('@luokui/ui/styles.css')
  const sheet = postcss.parse(await readFile(published, 'utf8'))
  // The vendored stylesheet declares the accent ramp on its scoped roots with
  // fixed defaults. Read the desktop accent variables inherited from the
  // document instead, keeping the original values as fallbacks.
  sheet.walkDecls(decl => {
    const source = sharedAccentVariables[decl.prop]
    if (source && !decl.value.includes(source)) decl.value = `var(${source}, ${decl.value})`
  })
  // React Aria renders rail tooltips and shared Select/Dropdown popovers in
  // body portals outside their trigger's scope. Include workspace and
  // settings roots so @luokui/ui components styled by this bundle work both
  // inline and inside those portals.
  const sharedUiRoots = '.dshSharedWorkspaceUi, .dshWorkspacePages, .dshWorkspacePortal, .dshSettingsControl, [data-overlay-container]:has(> [data-workspace-rail-tooltip])'
  adaptRootSelectors(sheet, sharedUiRoots)
  // Register fonts under their own names so Harness's Inter faces keep their source.
  sheet.walkDecls(/^(?:font-family|--font-inter)$/u, decl => {
    decl.value = decl.value.replace(/\bInter(?: Variable| Fallback)?\b/gu, family => 'LUOKUI ' + family)
  })
  // Keep the shared Drawer responsive: slide the whole panel instead of waiting
  // on the sidebar's slower 280ms ease. Applies to the plugin center and task
  // drawers that portal into `.dshSharedWorkspaceUi`. The overlay and backdrop
  // stay full-screen so the mask also covers the window caption row.
  sheet.append(postcss.parse(`
.group\\/drawer {
  --sidebar-motion-duration: 180ms;
  --sidebar-motion-ease: cubic-bezier(0.22, 1, 0.36, 1);
}
.group\\/drawer > [data-rac] {
  transition-property: transform, opacity, filter !important;
  transition-duration: 180ms !important;
  transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1) !important;
}
.group\\/drawer > [data-rac][data-entering],
.group\\/drawer > [data-rac][data-exiting] {
  transform: translateX(calc(100% + 12px));
}
.group\\/drawer > div:first-child {
  transition-duration: 180ms !important;
  transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1) !important;
}
`))
  const scoped = postcss.atRule({ name: 'scope', params: `(${sharedUiRoots})` })
  const output = postcss.root()
  sheet.walkAtRules(/^(?:font-face|property|keyframes)$/u, rule => {
    output.append(rule.clone())
    rule.remove()
  })
  scoped.append(sheet.nodes.slice())
  output.append(scoped)
  const destination = path.join(outdir, 'shared-ui')
  await mkdir(destination)
  await cp(path.join(path.dirname(published), 'files'), path.join(destination, 'files'), { recursive: true })
  await writeFile(path.join(destination, 'workspace.css'), output.toString())
}

async function buildWorkspace(outdir) {
  await cp(path.join(source, 'public'), outdir, { recursive: true })
  await cp(path.join(source, 'static'), outdir, { recursive: true })
  await cp(path.join(source, 'NOTICE.md'), path.join(outdir, 'NOTICE.txt'))
  await buildSharedUiStyles(outdir)

  // The Harness module loader owns these singletons. Libraries in the workspace
  // bundle import the same objects as the surrounding slot (including portals).
  const hostModules = new Set(['react', 'react-dom', 'react/jsx-runtime'])
  await build({
    entryPoints: ['pages.tsx', 'settings-controls.tsx', 'chat-controls.tsx', 'usage-profile.tsx', 'work-model-picker.tsx', 'schedules-page.tsx', 'desktop-settings.tsx', 'desktop-overlays.tsx'].map(file => path.join(source, file)), outdir, bundle: true,
    format: 'esm', platform: 'browser', target: 'chrome140', splitting: true,
    // Preserve the dsh-workspace filename prefix on CSS Module classes and
    // keyframes. Other independently built plugins share this document.
    jsx: 'automatic', minifySyntax: true, minifyWhitespace: true, legalComments: 'eof', chunkNames: 'chunks/[name]-[hash]',
    define: { 'process.env.NODE_ENV': '"production"' },
    alias: { '@': source },
    loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.webp': 'dataurl', '.svg': 'dataurl' },
    plugins: [{
      name: 'harness-react',
      setup(builder) {
        builder.onResolve({ filter: /^(?:react|react-dom)(?:\/.*)?$/ }, args => {
          if (!hostModules.has(args.path)) throw new Error(`Unsupported Harness React import: ${args.path}`)
          return { path: args.path, namespace: 'harness' }
        })
        builder.onResolve({ filter: /^host-runtime$/, namespace: 'harness' }, () => ({ path: '/desktop-workspace/host-runtime.js', external: true }))
        builder.onLoad({ filter: /.*/, namespace: 'harness' }, args => ({ contents: `import { resolveHost } from 'host-runtime'; module.exports = resolveHost(${JSON.stringify(args.path)})` }))
      }
    }]
  })

  const styleDir = path.join(source, 'styles')
  const input = await readFile(path.join(styleDir, 'globals.css'), 'utf8')
  const compiler = await compile(input, { base: styleDir, onDependency() {} })
  const scanner = new Scanner({ sources: [{ base: source, pattern: '**/*.{tsx,ts,js,jsx}', negated: false }] })
  const sheet = postcss.parse(compiler.build(scanner.scan()))
  const workspaceStyle = await readFile(path.join(styleDir, 'workspace.css'), 'utf8')
  sheet.append(postcss.parse(workspaceStyle))
  adaptRootSelectors(sheet)
  const scoped = postcss.atRule({ name: 'scope', params: pageScopes.replace(/\)$/u, ', .dshSettingsControl)') })
  const css = postcss.root()
  // @property declarations must be globally registered for transform, gradient,
  // and shadow utilities. The names are Tailwind-prefixed.
  sheet.walkAtRules('property', rule => { css.append(rule.clone()); rule.remove() })
  // Native conversation nodes use Harness layout and controls. Carry the Board
  // UI surface and secondary button tokens across that boundary without resets.
  const chatSurfaces = postcss.atRule({ name: 'scope', params: '(body[data-dsh-workspace-scene=chat] #dsh-panel-work)' })
  sheet.walkRules(rule => {
    if (![':scope', ':scope, :host', ':scope:where(.dark, .dark *)'].includes(rule.selector)) return
    const tokens = postcss.rule({ selector: rule.selector.replace(', :host', '') })
    for (const decl of rule.nodes) {
      if (decl.type === 'decl' && /^--color-(?:white|neutral-[0-9]+|background-(?:full|primary-(?:default|hover|active|disabled)|secondary-default)|border-button-(?:default|hover|active)|text-(?:primary|secondary|tertiary))$/u.test(decl.prop) &&
        decl.value !== `var(${decl.prop})`) tokens.append(decl.clone())
    }
    if (tokens.nodes.length) chatSurfaces.append(tokens)
  })
  css.append(chatSurfaces)
  scoped.append(sheet.nodes.slice())
  css.append(scoped)
  await writeFile(path.join(outdir, 'workspace.css'), css.toString())

  const chunks = await readdir(path.join(outdir, 'chunks'))
  const jsFiles = [
    ...(await readdir(outdir)).filter(file => file.endsWith('.js')),
    ...chunks.filter(file => file.endsWith('.js')).map(file => path.join('chunks', file))
  ]
  await Promise.all(jsFiles.map(async file => {
    const jsPath = path.join(outdir, file)
    const sourceCode = await readFile(jsPath, 'utf8')
    const minified = await transform(sourceCode, {
      loader: 'js',
      format: 'esm',
      target: 'chrome140',
      minifyIdentifiers: true,
      minifySyntax: true,
      minifyWhitespace: true,
      legalComments: 'eof'
    })
    await writeFile(jsPath, minified.code)
  }))
  const moduleSheets = ['pages.css', ...chunks.filter(file => file.endsWith('.css')).map(file => path.join('chunks', file))]
  for (const file of moduleSheets) {
    const modulesFile = path.join(outdir, file)
    const modules = postcss.parse(await readFile(modulesFile, 'utf8'))
    adaptRootSelectors(modules)
    const scopedModules = postcss.atRule({ name: 'scope', params: pageScopes })
    scopedModules.append(modules.nodes.slice())
    await writeFile(modulesFile, scopedModules.toString())
  }

  const additionalSheets = (await readdir(path.join(source, 'static'))).filter(name => name.endsWith('.css') && name !== 'inter.css')
  const sheets = ['inter.css', 'workspace.css', 'shared-ui/workspace.css', 'pages.css', 'schedules-page.css', ...additionalSheets]
  const entries = new Set(await readdir(outdir, { recursive: true }).then(names => names.map(name => name.split(path.sep).join('/'))))
  return sheets.filter(name => entries.has(name)).map(name => `<link rel="stylesheet" href="/desktop-workspace/${name}">`).join('\n')

}

// Compile outside the lock. A dev server, test and packager can prepare the
// same checkout independently without interleaving their release snapshots.
const cache = path.join(root, '.build')
await mkdir(cache, { recursive: true })
const staging = await mkdtemp(path.join(cache, 'workspace-'))
const prepared = path.join(staging, 'next')
const published = path.join(frontend, 'desktop-workspace')
try {
  await mkdir(prepared)
  const links = await buildWorkspace(prepared)
  const entry = path.join(frontend, 'index.html')
  // Keep atomic-rename sources on the frontend's filesystem but outside its
  // distributable files. Builder can enumerate the installed package while a
  // dev server publishes; a temporary name in dist may vanish before packing.
  const scratchBase = path.join(frontend, '..', 'node_modules/.cache')
  await mkdir(scratchBase, { recursive: true })
  const scratch = await mkdtemp(path.join(scratchBase, 'desktop-workspace-'))
  let release
  try {
    release = await lockWorkspacePublication(cache)
    const previous = await readFile(entry, 'utf8')
    const html = previous.replace(/<!-- workspace-styles -->[\s\S]*?<!-- end-workspace-styles -->\n?/u, '')
    if (!html.includes('</head>')) throw new Error('Harness HTML has no head for the workspace styles')
    const next = html.replace('</head>', `<!-- workspace-styles -->\n<meta name="dsh-initial-session" content="new">\n${links}\n<!-- end-workspace-styles -->\n</head>`)
    await publishWorkspace(prepared, published, path.join(cache, 'desktop-workspace'), scratch)
    if (next !== previous) {
      const nextHtml = path.join(scratch, 'index.html')
      await writeFile(nextHtml, next)
      await rename(nextHtml, entry)
    }
    // The packaged frontend must include this same generated HTML integration,
    // not the earlier Vite entry without workspace styles and runtime links.
    const ownedFrontend = path.join(cache, 'owned-frontend')
    const manifestPath = path.join(ownedFrontend, 'desktop-source-build.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    manifest.files['index.html'] = createHash('sha256').update(next).digest('hex')
    await writeFile(path.join(ownedFrontend, 'index.html'), next)
    const metadata = JSON.stringify(manifest, null, 2) + '\n'
    await writeFile(manifestPath, metadata)
    const pendingManifest = path.join(scratch, 'desktop-source-build.json')
    await writeFile(pendingManifest, metadata)
    await rename(pendingManifest, path.join(frontend, 'desktop-source-build.json'))
  } finally {
    try { await rm(scratch, { recursive: true, force: true }) } finally { await release?.() }
  }
} finally {
  await rm(staging, { recursive: true, force: true })
}
console.log('Prepared desktop workspace pages, local fonts, styles and media')
