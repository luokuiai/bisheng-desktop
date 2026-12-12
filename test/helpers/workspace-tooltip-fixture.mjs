import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import React from 'react'
import { createPortal } from 'react-dom'
import * as jsx from 'react/jsx-runtime'

export async function installedWorkspaceTooltip(disposers) {
  // The installed renderer registers both the primitive and its bundled chunks.
  const source = await readFile('node_modules/@deepseek-ai/dsh-client-ui-primitives/lib/client.js', 'utf8')
  const modality = document.documentElement.getAttribute('data-input-modality')
  disposers.push(() => {
    if (modality === null) document.documentElement.removeAttribute('data-input-modality')
    else document.documentElement.setAttribute('data-input-modality', modality)
  })
  const factories = new Map()
  const loader = { load({ chunk, factory }) { factories.set(chunk ? `./${chunk}` : 'main', factory) } }
  const browserWindow = new Proxy(window, {
    get(target, key) {
      if (key === '__ModuleLoader__') return loader
      if (key === 'addEventListener') return (...args) => {
        target.addEventListener(...args)
        disposers.push(() => target.removeEventListener(...args))
      }
      const value = Reflect.get(target, key)
      return typeof value === 'function' ? value.bind(target) : value
    }
  })
  runInNewContext(source, {
    window: browserWindow,
    document, navigator, HTMLElement, Element, Node, MutationObserver, Event, CustomEvent, getComputedStyle,
    setTimeout, clearTimeout, requestAnimationFrame, cancelAnimationFrame, queueMicrotask,
    ResizeObserver: class {
      constructor(notify) { this.notify = notify }
      observe() { this.notify([{ borderBoxSize: [{ inlineSize: 160, blockSize: 26 }] }]) }
      disconnect() {}
    }
  })
  const modules = new Map([
    ['react', React],
    ['react/jsx-runtime', jsx],
    ['react-dom', { createPortal }],
    ['@deepseek-ai/dsh-client-store', {}]
  ])
  function requireRendererModule(name) {
    if (modules.has(name)) return modules.get(name)
    const factory = factories.get(name)
    if (!factory) throw new Error(`Missing installed Tooltip dependency: ${name}`)
    const exports = factory(requireRendererModule)
    modules.set(name, exports)
    return exports
  }
  const { Tooltip } = requireRendererModule('main')
  if (typeof Tooltip !== 'function') throw new Error('The installed renderer does not export Tooltip')
  return Tooltip
}
