import { execFileSync } from 'node:child_process'
import { runInNewContext } from 'node:vm'
import React from 'react'
import { createPortal } from 'react-dom'
import * as jsx from 'react/jsx-runtime'

export async function installedWorkspaceTooltip() {
  // Compile the owned Tooltip and its actual dependencies with this fixture's
  // React/DOM. The shipped-frontend tests separately exercise the real static
  // module table; this fixture must not depend on an upstream bundler's regions.
  // Compile in Node's realm: jsdom's Uint8Array differs from TextEncoder's
  // native return type, which violates esbuild's startup invariant.
  const source = execFileSync(process.execPath, ['--input-type=module', '-e', `
  import { build } from 'esbuild'
  const result = await build({
    entryPoints: ['packages/dsh-client-ui-source/ui-primitives/src/Tooltip.tsx'],
    bundle: true, write: false, format: 'cjs', platform: 'browser', jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
    plugins: [{ name: 'tooltip-fixture-css', setup(builder) {
      builder.onLoad({ filter: /\.module\.css$/ }, () => ({ loader: 'js', contents: 'export default {}' }))
    } }],
  })
  process.stdout.write(result.outputFiles[0].text)
  `], { encoding: 'utf8' })
  const module = { exports: {} }
  runInNewContext(source, {
    module, exports: module.exports,
    require: id => {
      if (id === 'react') return React
      if (id === 'react-dom') return { createPortal }
      if (id === 'react/jsx-runtime') return jsx
      throw new Error(`Unexpected Tooltip fixture dependency: ${id}`)
    },
    document, window, setTimeout, clearTimeout, Element, Node,
    ResizeObserver: class {
      constructor(notify) { this.notify = notify }
      observe() { this.notify([{ borderBoxSize: [{ inlineSize: 160, blockSize: 26 }] }]) }
      disconnect() {}
    }
  })
  return module.exports.Tooltip
}
