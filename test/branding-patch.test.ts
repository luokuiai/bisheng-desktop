import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const projectRoot = path.resolve(import.meta.dirname, '..')

describe('DSH Desktop sidebar branding', () => {

  it('uses upstream platform-aware collapsed titlebar spacing', async () => {
    const client = await readFile(
      path.join(projectRoot, 'node_modules/@deepseek-ai/dsh-client-ui-layout/lib/client.js'),
      'utf8'
    )

    // The owned source build keeps the same platform-aware collapsed-width rules.
    expect(client).toMatch(/document\.documentElement\.dataset\.platform === ["']darwin["']/)
    expect(client).toContain('document.documentElement.hasAttribute("data-windows-titlebar")')
    expect(client).toMatch(/(?:const|var) SIDEBAR_COLLAPSED = 56/)
    expect(client).toContain('const collapsedWidth = drawer || darwin || windowsTitlebar ? 0 : SIDEBAR_COLLAPSED')
    expect(client).toContain('sidebar === 0 ? collapsedWidth')
  })

  it('installs the source logo into the Harness static frontend', async () => {
    const packageJson = JSON.parse(
      await readFile(path.join(projectRoot, 'package.json'), 'utf8')
    ) as { scripts: { postinstall: string } }

    expect(packageJson.scripts.postinstall).toContain('node scripts/release/install-brand-assets.mjs')
  })
})
