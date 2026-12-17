import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const projectRoot = path.resolve(import.meta.dirname, '..')

describe('TanTan-AI installation identity', () => {
  it('clears the shared session marker for installers using the production application ID', async () => {
    const installer = await readFile(path.join(projectRoot, 'build', 'installer.nsh'), 'utf8')

    expect(installer).not.toContain('$APPDATA\\dsh-desktop')
    expect(installer).not.toContain('$APPDATA\\bisheng')
    expect(installer).not.toContain('$APPDATA\\luokuiai-eai')
    expect(installer).toMatch(/!if "\$\{APP_ID\}" == "com\.tantanai\.eai"\s+Delete "\$APPDATA\\tantanai\\desktop-service\\session\.json"\s+!endif/)
  })

  it('uses a user-data directory the Windows smoke test can find', async () => {
    const workflow = await readFile(
      path.join(projectRoot, '.github', 'workflows', 'dtt-release.yml'),
      'utf8'
    )

    expect(workflow).toContain('SMOKE_USERDATA:')
    expect(workflow).toContain("'tantanai'")
  })
})
