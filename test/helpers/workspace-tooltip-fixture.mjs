import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import React from 'react'
import { createPortal } from 'react-dom'
import * as jsx from 'react/jsx-runtime'

export async function installedWorkspaceTooltip() {
  // The published primitive imports CSS modules and shared renderer services.
  // Run its actual tooltip and input handlers with this test's React and DOM.
  const source = await readFile('node_modules/@deepseek-ai/dsh-client-ui-primitives/lib/index.js', 'utf8')
  const sections = ['input-modality', 'useDismissOnOutsidePointer', 'Tooltip'].map(name => {
    const start = source.indexOf(`//#region lib/types/${name}.js`)
    if (start < 0) throw new Error(`Missing installed Tooltip dependency: ${name}`)
    return source.slice(start, source.indexOf('//#endregion', start))
  })
  const cssModule = sections[2].match(/className: (\w+\$?\d*)\.bubble/u)[1]
  return runInNewContext(sections.join('\n') + '\nTooltip', {
    ...React, ...jsx, createPortal, document, window, [cssModule]: {},
    ResizeObserver: class {
      constructor(notify) { this.notify = notify }
      observe() { this.notify([{ borderBoxSize: [{ inlineSize: 160, blockSize: 26 }] }]) }
      disconnect() {}
    }
  })
}
