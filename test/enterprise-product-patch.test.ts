import { describe, expect, it } from 'vitest'
import { loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import manifest from '../package.json'
import { writeDesktopProductPatch as writeProductOverlay } from '../packages/dtt-desktop-enterprise/desktop/product-overlay'
import { buildDesktopProductPatch, writeDesktopProductPatch } from '../src/main/shell/product-patch'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

describe('enterprise product patch injection', () => {
  it.each([
    { source: 'development', metadata: manifest },
    { source: 'packaged', metadata: manifest.build.extraMetadata }
  ])('mounts preset transfer exactly once outside Safe Mode with $source metadata', async ({ metadata }) => {
    const dir = await mkdtemp(join(tmpdir(), 'bisheng-patch-test-'))
    const name = 'dtt-desktop-ui'
    try {
      for (const mode of ['desktop', 'safe'] as const) {
        const file = await writeProductOverlay(dir, mode, metadata)
        const rows = loadOverlayPatches('test', file).flatMap(patch => patch.insert ?? [])
        expect(rows.some(row => row.name === 'dsh-desktop-preset-transfer')).toBe(false)
        expect(rows.filter(row => row.id === name || row.name === name), mode)
          .toEqual(mode === 'desktop' ? [{ id: name, name }] : [])
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('includes dsh-desktop-enterprise in desktop product patch', () => {
    const patch = buildDesktopProductPatch({ dshDesktopHostPlugins: ['dsh-desktop-enterprise'] })
    expect(patch).toContain('dsh-desktop-enterprise')
    expect(patch).toContain('dsh-desktop-client-ui')
    expect(patch).toContain('dsh-desktop-workbenches')
  })

  it('writes desktop-product.patch.yml with enterprise plugin row', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bisheng-patch-test-'))
    try {
      const filePath = await writeDesktopProductPatch(dir, 'desktop', { dshDesktopHostPlugins: ['dsh-desktop-enterprise'] })
      const content = await readFile(filePath, 'utf-8')
      expect(content).toContain('- id: dsh-desktop-enterprise')
      expect(content).toContain('name: dsh-desktop-enterprise')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
