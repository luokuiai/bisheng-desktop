import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { it, expect, vi } from 'vitest'
import { build } from 'esbuild'
import { publishWorkspace } from '../scripts/publish-workspace-assets.mjs'
import verifier from '../scripts/verify-packaged-workspace.cjs'
import snapshotPackagedWorkspace from '../scripts/snapshot-packaged-workspace.cjs'
import postcss from 'postcss'

const asar = createRequire(import.meta.url)('@electron/asar')

it('applies the dark contribution palette and themed images inside Harness page slots', async () => {
  const path = new URL('../node_modules/@deepseek-ai/dsh-web-frontend/dist/desktop-workspace/workspace.css', import.meta.url)
  const sheet = postcss.parse(await readFile(path, 'utf8'))
  const selectors = []
  sheet.walkRules(rule => selectors.push(...rule.selectors))
  expect(selectors).toContain(':scope:where(.dark, .dark *) .contributions-grid[data-accent="violet"]')
  expect(selectors).toContain(':scope:where(.dark, .dark *) .theme-asset-dark')
})

it('keeps the workspace page background off embedded settings control wrappers', async () => {
  const root = new URL('../node_modules/@deepseek-ai/dsh-web-frontend/dist/desktop-workspace/', import.meta.url)
  const sheet = postcss.parse(await readFile(new URL('workspace.css', root), 'utf8'))
  const scope = sheet.nodes.find(node => node.type === 'atrule' && node.name === 'scope' && node.params.includes('.dshSettingsControl'))
  const pageBackgrounds = []
  scope?.walkDecls('background-color', declaration => {
    if (declaration.parent.type === 'rule' && declaration.value === 'var(--color-background-full)') pageBackgrounds.push(declaration.parent.selector)
  })
  expect(pageBackgrounds).toContain(':scope:not(:where(.dshSettingsControl))')
  expect(pageBackgrounds).not.toContain(':scope')
})

it('keeps the shared settings modal close button circular under the Harness corner style', async () => {
  const root = new URL('../node_modules/@deepseek-ai/dsh-web-frontend/dist/desktop-workspace/', import.meta.url)
  const sheet = postcss.parse(await readFile(new URL('workspace.css', root), 'utf8'))
  const scope = sheet.nodes.find(node => node.type === 'atrule' && node.name === 'scope' && node.params.includes('.dshSettingsControl') && node.params.includes('.dshWorkspacePortal'))
  const closeButton = scope?.nodes.find(node => node.type === 'rule' && node.selector === '.dshModalCloseButton')
  expect(closeButton?.nodes).toEqual(expect.arrayContaining([expect.objectContaining({ prop: 'corner-shape', value: 'round' })]))
})

it('isolates CSS Modules and their animations from plugin dialogs sharing the document', async () => {
  const root = new URL('../node_modules/@deepseek-ai/dsh-web-frontend/dist/desktop-workspace/', import.meta.url)
  const sheet = postcss.parse(await readFile(new URL('pages.css', root), 'utf8'))
  expect(sheet.nodes).toHaveLength(1)
  expect(sheet.first).toMatchObject({ type: 'atrule', name: 'scope', params: '(.dshWorkspacePages, .dshWorkspacePortal, [data-workspace-right-sidebar-slot])' })
  const classes = new Set()
  sheet.walkRules(rule => {
    for (const match of rule.selector.matchAll(/\.([\w-]+)/gu)) classes.add(match[1])
  })
  expect(classes).toContain('dsh_workspace_sidebar_motion_pushSidebar')
  expect([...classes].filter(name => !name.startsWith('dsh_workspace_') && name !== 'dark')).toEqual([])
  sheet.walkAtRules('keyframes', rule => expect(rule.params).toMatch(/^dsh_workspace_/u))
})

it('publishes the Work welcome and navigation agents through chat controls with their shared stylesheet', async () => {
  const frontend = path.resolve('node_modules/@deepseek-ai/dsh-web-frontend/dist')
  const workspace = path.join(frontend, 'desktop-workspace')
  const html = await readFile(path.join(frontend, 'index.html'), 'utf8')
  expect(html).toContain('href="/desktop-workspace/workspace-hero-agents.css"')
  const sheet = postcss.parse(await readFile(path.join(workspace, 'workspace-hero-agents.css'), 'utf8'))
  const selectors = []
  sheet.walkRules(rule => selectors.push(...rule.selectors))
  expect(selectors).toContain('.dshWorkspaceHeroAgents')
  expect(selectors).toContain('.dshWorkspaceMultiAgentIcon')
  // Resolve the artwork from its shipped entry point, including lazy chunks.
  const result = await build({
    stdin: { contents: "export { HeroAgents, MultiAgentNavIcon } from './chat-controls.js'", resolveDir: workspace },
    bundle: true, write: false, metafile: true, format: 'esm', external: ['/desktop-workspace/host-runtime.js']
  })
  expect(Object.values(result.metafile.outputs)[0].exports).toEqual(['HeroAgents', 'MultiAgentNavIcon'])
})

it('ships every official DaisyUI rule and theme inside the Desktop component scope', async () => {
  const frontend = path.resolve('node_modules/@deepseek-ai/dsh-web-frontend/dist')
  const html = await readFile(path.join(frontend, 'index.html'), 'utf8')
  expect(html).not.toMatch(/xel-fluent|xel-controls/u)
  expect(html).toContain('href="/desktop-workspace/daisyui.css"')
  const official = await Promise.all(['daisyui.css', 'themes.css'].map(async file =>
    postcss.parse(await readFile(path.join('node_modules/daisyui', file), 'utf8'))))
  // Compare complete declaration sets, including every responsive variant and theme.
  const declarations = sheets => {
    const values = []
    for (const sheet of sheets) sheet.walkDecls(decl => values.push(`${decl.prop}:${decl.value}`))
    return values.sort()
  }
  for (const directory of [path.join(frontend, 'desktop-workspace'), path.resolve('.build/desktop-workspace')]) {
    const notice = await readFile(path.join(directory, 'NOTICE.daisyui.txt'), 'utf8')
    expect(notice).toContain('Permission is hereby granted')
    const sheet = postcss.parse(await readFile(path.join(directory, 'daisyui.css'), 'utf8'))
    expect(declarations([sheet])).toEqual(declarations(official))
    const scope = sheet.nodes.find(node => node.type === 'atrule' && node.name === 'scope' && node.params === '([data-dsh-daisyui])')
    const selectors = []
    scope.walkRules(rule => selectors.push(...rule.selectors))
    for (const control of ['btn', 'input', 'select', 'toggle', 'modal', 'drawer', 'card', 'table', 'tooltip', 'loading', 'carousel']) {
      expect(selectors).toContain('.' + control)
    }
    expect(selectors).toContain('[data-theme=dracula]')
    const result = await build({
      entryPoints: [path.join(directory, 'settings-controls.js')],
      bundle: true, write: false, metafile: true, format: 'esm', external: ['/desktop-workspace/host-runtime.js']
    })
    expect(Object.values(result.metafile.outputs)[0].exports).toContain('daisySettingsControls')
  }
  expect((await readdir('.build/desktop-workspace')).filter(name => /xel/iu.test(name))).toEqual([])
})

it('keeps an open renderer’s lazy modules reachable and packages only the new workspace', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'desktop-workspace-publish-'))
  const live = path.join(root, 'live'), release = path.join(root, 'release')
  try {
    for (const version of ['one', 'two']) {
      const prepared = path.join(root, version, 'next')
      await mkdir(path.join(prepared, 'chunks'), { recursive: true })
      await writeFile(path.join(prepared, 'chunks', `${version}.js`), version)
      await writeFile(path.join(prepared, 'pages.js'), `import './chunks/${version}.js'`)
      await publishWorkspace(prepared, live, release)
    }
    expect(await readFile(path.join(live, 'chunks/one.js'), 'utf8')).toBe('one')
    expect(await readFile(path.join(live, 'pages.js'), 'utf8')).toContain('two.js')
    expect(await readdir(path.join(release, 'chunks'))).toEqual(['two.js'])
  } finally { await rm(root, { recursive: true, force: true }) }
})

it.each(['native', 'Windows'])('verifies the packaged workspace bytes and rejects missing and stale lazy modules with %s paths', async (platform) => {
  const root = await mkdtemp(path.join(tmpdir(), 'desktop-workspace-archive-'))
  const packaged = path.join(root, 'app/node_modules/@deepseek-ai/dsh-web-frontend/dist/desktop-workspace')
  const prepared = path.join(root, 'prepared')
  const spies = []
  try {
    for (const directory of [prepared, packaged]) {
      await mkdir(path.join(directory, 'chunks'), { recursive: true })
      await writeFile(path.join(directory, 'NOTICE.txt'), 'Workspace notices')
      await writeFile(path.join(directory, 'pages.js'), "import './chunks/admin.js'")
      await writeFile(path.join(directory, 'chunks/admin.js'), 'export default 1')
    }
    await asar.createPackage(path.join(root, 'app'), path.join(root, 'app.asar'))
    if (platform === 'Windows' && path.sep !== '\\') {
      const listPackage = asar.listPackage
      spies.push(vi.spyOn(asar, 'listPackage').mockImplementation(archive =>
        listPackage(archive).map(entry => path.win32.normalize(entry))))
      for (const method of ['statFile', 'extractFile']) {
        const lookup = asar[method]
        spies.push(vi.spyOn(asar, method).mockImplementation((archive, filename) => {
          expect(filename).toBe(path.win32.normalize(filename))
          return lookup(archive, filename.replaceAll('\\', path.sep))
        }))
      }
    }
    const verify = () => verifier.verifyPackagedWorkspace(root, prepared)
    expect(verify).not.toThrow()
    const lazy = path.join(prepared, 'chunks/admin.js')
    await writeFile(lazy, 'export default 2')
    expect(verify).toThrow('differs from the current build: chunks/admin.js')
    await rm(lazy)
    expect(verify).toThrow('Unreferenced desktop workspace asset in package: chunks/admin.js')
    await writeFile(lazy, 'export default 1')
    await writeFile(path.join(prepared, 'chunks/new.js'), '')
    expect(verify).toThrow('missing: chunks/new.js')
  } finally {
    for (const spy of spies) spy.mockRestore()
    await rm(root, { recursive: true, force: true })
  }
})

it('pins the same generation for all packaging targets while a dev renderer updates', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'desktop-workspace-pack-targets-'))
  const prepared = path.join(root, '.build/desktop-workspace')
  const files = { from: '.build/desktop-workspace', to: 'node_modules/@deepseek-ai/dsh-web-frontend/dist/desktop-workspace' }
  let snapshots = 0
  const packager = {
    // electron-builder normalizes ordinary filters into file sets without `from`.
    projectDir: root, config: { files: ['out/**/*', { filter: ['package.json'] }, files] },
    info: { tempDirManager: { getTempDir: async () => { snapshots++; return mkdtemp(path.join(root, 'snapshot-')) } } }
  }
  try {
    await mkdir(prepared, { recursive: true })
    await writeFile(path.join(prepared, 'lazy-one.js'), 'old renderer')
    await Promise.all([snapshotPackagedWorkspace({ packager }), snapshotPackagedWorkspace({ packager })])
    expect(snapshots).toBe(1)
    expect(files.from).not.toBe(prepared)
    await rm(path.join(prepared, 'lazy-one.js'))
    await writeFile(path.join(prepared, 'lazy-two.js'), 'new renderer')
    expect(await readdir(files.from)).toEqual(['lazy-one.js'])
    expect(await readFile(path.join(files.from, 'lazy-one.js'), 'utf8')).toBe('old renderer')
  } finally { await rm(root, { recursive: true, force: true }) }
})
