import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)

describe('packaged conversation input CSS', () => {
  it('injects the accessory row without an undefined client variable', async () => {
    const entry = require.resolve('@deepseek-ai/dsh-client-ui-conversation/package.json')
      .replace(/package\.json$/u, 'lib/client.js')
    const bundle = await readFile(entry, 'utf8')
    // Owned clients register their CSS module as a style element when the factory runs.
    const block = bundle.match(/var id\d+ = "[^"]*\/client\/skeleton\/InputBar\.module\.css";[\s\S]*?document\.head\.appendChild\(style\);\s*\}/u)?.[0]
    if (block === undefined) throw new Error('InputBar stylesheet injection is missing')
    const styles: Array<{ dataset?: Record<string, string>, textContent?: string }> = []
    const document = {
      querySelector: () => null,
      createElement: () => ({ dataset: {}, textContent: '' }),
      head: { appendChild: (style: { dataset?: Record<string, string>, textContent?: string }) => { styles.push(style) } }
    }
    runInNewContext(block, { document, JSON })
    expect(styles).toHaveLength(1)
    expect(styles[0]?.dataset?.pluginCss).toBe('@deepseek-ai/dsh-client-ui-conversation/client/skeleton/InputBar.module.css')
    expect(styles[0]?.textContent).toContain('.uV2eYG_promptRow>.uV2eYG_accessory:has(>[data-slot]:only-child:empty){display:none}')
    expect(styles[0]?.textContent).toContain('.uV2eYG_input{padding-left:12px}')
    expect(styles[0]?.textContent).toContain('.uV2eYG_placeholder{left:12px}')
  })
})
