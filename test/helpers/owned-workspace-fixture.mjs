import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

// Load the shipped owned client, exposing its internal test subjects without
// relying on upstream bundler region comments or changing production exports.
export async function ownedWorkspaceFixture({ modules = {}, globals = {}, names = ['UiWorkspaceService', 'createWorkspaceViewStore'] } = {}) {
  const source = await readFile('node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js', 'utf8')
  const marker = 'return module.exports}})'
  if (!source.includes(marker)) throw new Error('Expected the Desktop-owned workspace client')
  let result
  const defaults = {
    '@deepseek-ai/cordis': { Service: class {} },
    '@deepseek-ai/dsh-client-store': { defineStore: value => value },
    '@deepseek-ai/dsh-client-ui-primitives': {},
    react: { Component: class {} },
    'react/jsx-runtime': {},
  }
  runInNewContext(source.replace(marker, `return {${names.join(',')}}}})`), {
    AbortController, AbortSignal, console, setTimeout, clearTimeout,
    document: { querySelector: () => true },
    ...globals,
    window: { __ModuleLoader__: { load({ factory }) { result = factory(name => {
      if (name in modules) return modules[name]
      if (name in defaults) return defaults[name]
      throw new Error(`Unexpected workspace fixture module: ${name}`)
    }) } } },
  })
  return { ...result, source }
}
