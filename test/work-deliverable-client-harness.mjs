import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

export async function loadDesktopClient(windowOverrides = {}) {
  const source = await readFile(
    new URL('../packages/dsh-desktop-client-ui/client.js', import.meta.url),
    'utf8'
  )
  let definition
  const window = {
    __ModuleLoader__: {
      load(value) { definition = value }
    },
    addEventListener() {},
    removeEventListener() {},
    ...windowOverrides
  }
  const document = {
    visibilityState: 'visible',
    addEventListener() {},
    removeEventListener() {}
  }
  vm.runInNewContext(source, {
    document,
    navigator: { language: 'en-US' },
    window,
    setTimeout: () => 0,
    clearTimeout: () => undefined
  })
  if (!definition) throw new Error('The desktop client module did not load.')
  return definition.factory((id) => {
    if (id === 'react') return { createElement: () => ({}) }
    if (id === '@deepseek-ai/dsh-client-ui-primitives' || id === '@deepseek-ai/dsh-client-ui-primitives/client') return {}
    throw new Error(`Unexpected client dependency: ${id}`)
  })
}
