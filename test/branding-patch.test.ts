import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'

const projectRoot = path.resolve(import.meta.dirname, '..')

describe('DSH Desktop sidebar branding', () => {

  it('builds the actual layout client with the configured Desktop title', async () => {
    const client = await readFile(
      path.join(projectRoot, 'node_modules/@deepseek-ai/dsh-client-ui-layout/lib/client.js'),
      'utf8'
    )

    const manifest = JSON.parse(await readFile(path.join(projectRoot, '.build/owned-settings-ui/ui-layout/build-inputs.json'), 'utf8'))
    const desktop = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'))
    expect(manifest.buildEnvironment['process.env.DSH_CLIENT_TITLE']).toBe(JSON.stringify(process.env.DSH_CLIENT_TITLE ?? desktop.build.productName))
    expect(client).not.toContain('process.env.DSH_CLIENT_TITLE')
    expect(createHash('sha256').update(client).digest('hex')).toBe(manifest.clientSha256)
  })

  it('installs the source logo into the Harness static frontend', async () => {
    const frontend = path.join(projectRoot, 'node_modules/@deepseek-ai/dsh-web-frontend/dist')
    expect(await readFile(path.join(frontend, 'dsh-desktop-logo.png'))).toEqual(await readFile(path.join(projectRoot, 'build/icon.png')))
    expect(await readFile(path.join(frontend, 'index.html'), 'utf8')).toContain('href="/dsh-desktop-logo.png"')
    const manifest = JSON.parse(await readFile(path.join(frontend, 'manifest.webmanifest'), 'utf8'))
    expect(manifest.icons).toContainEqual(expect.objectContaining({ src: '/dsh-desktop-logo.png', type: 'image/png' }))
  })
})
