// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

describe('packaged conversation input CSS', () => {
  it('injects the accessory row and aligns the editor without an undefined client variable', async () => {
    // Execute the complete shipped factory; bundler regions are not a public contract.
    const { ownedConversationFixture } = await import('./helpers/owned-conversation-fixture.mjs')
    ownedConversationFixture({ document })
    const style = document.querySelector('style[data-plugin-css="@deepseek-ai/dsh-client-ui-conversation/client/skeleton/InputBar.module.css"]')
    const css = style?.textContent ?? ''
    expect(css).toMatch(/\.uV2eYG_promptRow\s*>\s*\.uV2eYG_accessory:has\(>\s*\[data-slot\]:only-child:empty\)/u)
    expect(css).toMatch(/\.uV2eYG_input\s*\{padding-left:12px/u)
    expect(css).toMatch(/\.uV2eYG_placeholder\s*\{left:12px/u)
    ownedConversationFixture({ document })
    expect(document.querySelectorAll('style[data-plugin-css="@deepseek-ai/dsh-client-ui-conversation/client/skeleton/InputBar.module.css"]')).toHaveLength(1)
  })
})
