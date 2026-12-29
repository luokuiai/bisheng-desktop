import ts from 'typescript'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const sourceRoot = path.join(root, 'packages/dsh-client-ui-source')
const { clients: names } = JSON.parse(readFileSync(path.join(sourceRoot, 'desktop-modules.json'), 'utf8'))
const options = {
  strict: true, noUncheckedIndexedAccess: true, noEmit: true, skipLibCheck: true,
  target: ts.ScriptTarget.ES2024, module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.ReactJSX,
  allowImportingTsExtensions: true, types: ['node'], typeRoots: [path.join(root, 'node_modules/@types')],
}
if (process.argv.includes('--emit')) Object.assign(options, {
  noEmit: false, declaration: true, emitDeclarationOnly: true,
  rootDir: sourceRoot, outDir: process.argv.find(arg => arg.startsWith('--output='))?.slice('--output='.length)
    ?? path.join(root, '.build/owned-settings-ui/types'),
})
const host = ts.createCompilerHost(options)
const entries = new Map()
for (const name of names) {
  const pkg = `@deepseek-ai/dsh-client-${name}`
  const client = path.join(sourceRoot, name, 'src/client/index.ts')
  if (existsSync(client)) {
    entries.set(`${pkg}/client`, `${name}/src/client/index.ts`)
    entries.set(pkg, `${name}/src/client/index.ts`)
  }
}
host.resolveModuleNames = (modules, file) => modules.map(name => {
  const entry = entries.get(name)
  if (entry) return { resolvedFileName: path.join(sourceRoot, entry), extension: ts.Extension.Ts }
  return ts.resolveModuleName(name, file, options, host).resolvedModule
})
const files = names.flatMap(name => {
  const base = path.join(sourceRoot, name, 'src/client')
  const clientFiles = existsSync(base)
    ? ts.sys.readDirectory(base, ['.ts', '.tsx'], ['**/test/**', '**/tests/**', '**/*.test.ts', '**/*.test.tsx'])
    : []
  if (name === 'ui-theme') {
    const hostEntry = path.join(sourceRoot, name, 'src/index.ts')
    if (existsSync(hostEntry)) clientFiles.push(hostEntry)
  }
  return clientFiles
})
const program = ts.createProgram(files, options, host)
const diagnostics = ts.getPreEmitDiagnostics(program)
if (diagnostics.length) {
  console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCanonicalFileName: name => name, getCurrentDirectory: () => root, getNewLine: () => '\n',
  }))
  process.exitCode = 1
} else {
  if (process.argv.includes('--emit')) {
    const emitted = program.emit()
    if (emitted.emitSkipped || emitted.diagnostics.length) throw new Error('Owned UI declaration emission failed')
  }
  console.log('Desktop-owned UI source: strict TypeScript check passed')
}
