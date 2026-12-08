import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

const require = createRequire(import.meta.url)

const pdfDirectories = { cMapUrl: 'cmaps', standardFontDataUrl: 'standard_fonts', wasmUrl: 'wasm' }

export async function documentPreviewAssets() {
  const pdfRoot = path.dirname(require.resolve('pdfjs-dist/package.json'))
  const assets = {}
  const licenseFiles = [path.join(pdfRoot, 'LICENSE')]
  for (const [kind, directory] of Object.entries(pdfDirectories)) {
    const folder = path.join(pdfRoot, directory)
    assets[kind] = {}
    for (const file of await readdir(folder, { withFileTypes: true })) {
      if (!file.isFile()) continue
      const absolute = path.join(folder, file.name)
      if (file.name.startsWith('LICENSE')) licenseFiles.push(absolute)
      else assets[kind][file.name] = (await readFile(absolute)).toString('base64')
    }
  }
  return {
    licenseFiles,
    define: { __DSH_PDFJS_ASSETS__: JSON.stringify(assets) },
    plugin: {
      name: 'owned-preview-workers',
      setup(builder) {
        builder.onResolve({ filter: /^pdfjs-dist\/build\/pdf\.worker\.min\.mjs\?raw$/ }, () => ({
          path: require.resolve('pdfjs-dist/build/pdf.worker.min.mjs'), namespace: 'owned-pdf-worker',
        }))
        builder.onLoad({ filter: /.*/, namespace: 'owned-pdf-worker' }, async ({ path: file }) => ({
          loader: 'text', contents: await readFile(file, 'utf8'),
        }))
        builder.onResolve({ filter: /^\.\/worker\.ts\?raw$/ }, ({ resolveDir }) => ({
          path: path.join(resolveDir, 'worker.ts'), namespace: 'owned-excel-worker',
        }))
        builder.onLoad({ filter: /.*/, namespace: 'owned-excel-worker' }, async ({ path: file }) => {
          // A Blob Worker cannot resolve any modules from the page's Harness loader.
          const result = await build({
            entryPoints: [file], bundle: true, write: false, metafile: true, minify: true,
            platform: 'browser', format: 'iife', target: 'chrome140',
            define: { 'process.env.NODE_ENV': '"production"' },
          })
          return { loader: 'text', contents: result.outputFiles[0].text, watchFiles: Object.keys(result.metafile.inputs).map(file => path.resolve(file)) }
        })
      },
    },
  }
}
