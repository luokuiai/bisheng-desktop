import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'
import { prepareMacUpdate } from '../src/main/update/mac-update-installer'

const run = promisify(execFile)
const native = process.platform === 'darwin' && process.env.TANTAN_MAC_UPDATE_NATIVE === '1'

async function fixture(root: string, name: string, version: string) {
  const bundle = join(root, name, 'TanTan-AI.app')
  const resources = join(bundle, 'Contents', 'Resources')
  const executable = join(bundle, 'Contents', 'MacOS', 'TanTan-AI')
  await mkdir(resources, { recursive: true })
  await mkdir(join(bundle, 'Contents', 'MacOS'))
  await writeFile(join(bundle, 'Contents', 'Info.plist'), `<?xml version="1.0"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.tantanai.eai</string>
<key>CFBundleExecutable</key><string>TanTan-AI</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>${version}</string>
<key>CFBundleVersion</key><string>${version}</string>
</dict></plist>`)
  await writeFile(executable, `#!/bin/sh\nprintf '%s' '${version}' > "$(/usr/bin/dirname "$0")/../../../../launched"\n`, { mode: 0o755 })
  await copyFile('build/mac-update-installer.sh', join(resources, 'mac-update-installer.sh'))
  await run('/usr/bin/codesign', ['--force', '--sign', '-', bundle])
  return { bundle, executable, resources }
}

it.skipIf(!native)('verifies a real DMG, replaces an ad-hoc bundle and relaunches without a dialog', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tantan-update-native-'))
  try {
    const oldApp = await fixture(root, 'installed', '1.2.0')
    await fixture(root, 'image', '1.2.1')
    const image = join(root, 'update.dmg')
    await run('/usr/bin/hdiutil', ['create', '-fs', 'HFS+', '-format', 'UDZO', '-srcfolder', join(root, 'image'), image])
    const sha512 = createHash('sha512').update(await readFile(image)).digest('base64')
    const prepare = (digest: string, version: string) => prepareMacUpdate(
      { path: image, version, sha512: digest }, oldApp.executable, oldApp.resources, '1.2.0'
    )
    await expect(prepare('wrong digest', '1.2.1')).rejects.toThrow('SHA-512')
    await expect(prepare(sha512, '1.2.2')).rejects.toThrow('identity or version')
    const installed = join(root, 'installed')
    expect(await readdir(installed)).toEqual(['TanTan-AI.app'])

    const { workspace, target } = await prepare(sha512, '1.2.1')
    const exited = spawnSync('/usr/bin/true')
    expect(exited.status).toBe(0)
    const args = [join(workspace, 'install.sh'), String(exited.pid), target, workspace]
    await expect(run('/bin/bash', args)).rejects.toThrow('Command failed')
    await expect(readFile(join(root, 'launched'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(join(target, 'Contents', 'Info.plist'), 'utf8')).toContain('<string>1.2.0</string>')

    await writeFile(join(workspace, 'ready'), '')
    await rm(join(workspace, 'incoming.app', 'Contents', 'MacOS', 'TanTan-AI'))
    await expect(run('/bin/bash', args)).rejects.toThrow('Command failed')
    await expect.poll(() => readFile(join(root, 'launched'), 'utf8').catch(() => ''), { timeout: 5_000 }).toBe('1.2.0')
    expect(await readFile(join(target, 'Contents', 'Info.plist'), 'utf8')).toContain('<string>1.2.0</string>')
    await rm(workspace, { recursive: true, force: true })

    const retry = await prepare(sha512, '1.2.1')
    await writeFile(join(retry.workspace, 'ready'), '')
    await run('/bin/bash', [join(retry.workspace, 'install.sh'), String(exited.pid), retry.target, retry.workspace])
    await expect.poll(() => readFile(join(root, 'launched'), 'utf8').catch(() => ''), { timeout: 5_000 }).toBe('1.2.1')
    expect(await readdir(installed)).toEqual(['TanTan-AI.app'])
    await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', target])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
