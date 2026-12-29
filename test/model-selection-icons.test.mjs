import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'

function exportedNames(source) {
  const blocks = [...source.matchAll(/__export\(\w+,\s*\{([\s\S]*?)\n\}\);/g)].map(match => match[1])
  const block = blocks.find(entry => /\bIconCheckOutlineRegular\s*:/.test(entry)) ?? ''
  return [...block.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*:\s*\(\)\s*=>/gm)].map(match => match[1])
}

function referencedIcons(source) {
  return [...new Set([...source.matchAll(/\b[A-Za-z_$][\w$]*\.(Icon[A-Za-z0-9_$]+)\b/g)].map(match => match[1]))]
}

it.each(['dsh-client-ui-model-selection', 'dsh-client-ui-settings-models'])('%s uses only icons exported by the installed primitives package', async (packageName) => {
  const require = createRequire(import.meta.url)
  const client = await readFile(require.resolve(`@deepseek-ai/${packageName}/package.json`).replace('package.json', 'lib/client.js'), 'utf8')
  const primitives = await readFile(require.resolve('@deepseek-ai/dsh-client-ui-primitives/client'), 'utf8')
  const exports = exportedNames(primitives)
  expect(exports).toContain('IconCheckOutlineRegular')
  expect(exports.length).toBeGreaterThan(0)
  const icons = referencedIcons(client)
  expect(icons.length).toBeGreaterThan(0)
  for (const icon of icons) expect(exports, `missing model selector icon ${icon}`).toContain(icon)
})
