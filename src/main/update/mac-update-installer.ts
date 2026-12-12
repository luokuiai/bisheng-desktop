import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, createReadStream, writeFileSync } from 'node:fs'
import { copyFile, lstat, mkdir, mkdtemp, open, readdir, realpath, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type { App } from 'electron'

const run = promisify(execFile)
const COMMAND_TIMEOUT_MS = 5 * 60_000

interface MacUpdate {
  path: string
  version: string
  sha512: string
}

interface PreparedMacUpdate {
  target: string
  workspace: string
}

async function command(program: string, args: string[]): Promise<string> {
  const { stdout } = await run(program, args, { timeout: COMMAND_TIMEOUT_MS })
  return stdout.trim()
}

function plistValue(bundle: string, key: string): Promise<string> {
  return command('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, join(bundle, 'Contents', 'Info.plist')])
}

async function verifyImage(source: string, destination: string, expected: string): Promise<void> {
  if (!(await lstat(source)).isFile()) throw new Error('The downloaded macOS update is not a regular file.')
  await copyFile(source, destination, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE)
  const hash = createHash('sha512')
  for await (const chunk of createReadStream(destination)) hash.update(chunk)
  if (hash.digest('base64') !== expected) throw new Error('The downloaded macOS update failed SHA-512 verification.')
}

export async function prepareMacUpdate(
  update: MacUpdate,
  executable: string,
  resources: string,
  currentVersion: string
): Promise<PreparedMacUpdate> {
  const target = dirname(dirname(dirname(await realpath(executable))))
  const contents = join(target, 'Contents')
  const physicalResources = await realpath(resources)
  if (!target.endsWith('.app') || dirname(physicalResources) !== contents ||
      target.includes('/AppTranslocation/') || (await lstat(target)).isSymbolicLink()) {
    throw new Error('Move TanTan-AI to a writable Applications folder before updating.')
  }
  const id = await plistValue(target, 'CFBundleIdentifier')
  if (id !== 'com.tantanai.eai' || await plistValue(target, 'CFBundleShortVersionString') !== currentVersion) {
    throw new Error('The running macOS app does not match the installed bundle.')
  }

  const workspace = await mkdtemp(join(dirname(target), '.tantan-upgrade-'))
  const mount = join(workspace, 'mount')
  const staged = join(workspace, 'incoming.app')
  let mounted = false
  try {
    const image = join(workspace, 'update.dmg')
    await verifyImage(update.path, image, update.sha512)
    await mkdir(mount)
    let stagingFailed = false
    try {
      await command('/usr/bin/hdiutil', ['attach', '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', mount, image])
      const bundles = (await readdir(mount, { withFileTypes: true }))
        .filter(entry => entry.isDirectory() && entry.name.endsWith('.app'))
      const [bundle] = bundles
      if (bundles.length !== 1 || !bundle) throw new Error('The update DMG must contain exactly one app bundle.')
      const source = join(mount, bundle.name)
      if (await plistValue(source, 'CFBundleIdentifier') !== id ||
          await plistValue(source, 'CFBundleShortVersionString') !== update.version) {
        throw new Error('The update app identity or version does not match the update feed.')
      }
      await command('/usr/bin/ditto', [source, staged])
    } catch (error) {
      stagingFailed = true
      throw error
    } finally {
      mounted = true
      try {
        if ((await stat(mount)).dev !== (await stat(workspace)).dev) {
          await command('/usr/bin/hdiutil', ['detach', mount])
        }
        mounted = false
      } catch (error) {
        console.error(`[updater] Could not detach ${mount}:`, error)
        if (!stagingFailed) throw error
      }
    }
    await rm(image)
    await command('/usr/bin/codesign', ['--verify', '--deep', '--strict', staged])
    const helper = join(workspace, 'install.sh')
    await copyFile(join(physicalResources, 'mac-update-installer.sh'), helper, constants.COPYFILE_EXCL)
    return { target, workspace }
  } catch (error) {
    if (!mounted) await cleanWorkspace(workspace)
    throw error
  }
}

export async function launchMacUpdateInstaller(
  { target, workspace }: PreparedMacUpdate,
  logsPath: string,
  app: Pick<App, 'once'>,
  isAuthorized: () => boolean
): Promise<void> {
  const authorize = (_event: Electron.Event, exitCode: number): void => {
    if (exitCode !== 0 || !isAuthorized()) return
    try {
      writeFileSync(join(workspace, 'ready'), '', { flag: 'wx', mode: 0o600 })
    } catch (error) {
      console.error(`[updater] Could not authorize replacement at ${workspace}:`, error)
    }
  }
  try {
    await mkdir(logsPath, { recursive: true })
    const log = await open(join(logsPath, 'mac-update.log'), 'a', 0o600)
    try {
      if (!isAuthorized()) throw new Error('The macOS update offer changed during staging.')
      await new Promise<void>((resolve, reject) => {
        const helper = spawn('/bin/bash', [join(workspace, 'install.sh'), String(process.pid), target, workspace], {
          detached: true,
          cwd: dirname(workspace),
          env: { PATH: '/usr/bin:/bin', HOME: process.env.HOME, TMPDIR: process.env.TMPDIR },
          stdio: ['ignore', log.fd, log.fd]
        })
        helper.once('error', reject)
        helper.once('spawn', () => {
          if (!isAuthorized()) {
            helper.kill()
            reject(new Error('The macOS update offer changed before installation.'))
            return
          }
          helper.unref()
          resolve()
        })
      })
    } finally {
      await log.close().catch(error => console.warn('[updater] Could not close installer log:', error))
    }
    app.once('quit', authorize)
  } catch (error) {
    await cleanWorkspace(workspace)
    throw error
  }
}

async function cleanWorkspace(workspace: string): Promise<void> {
  await rm(workspace, { recursive: true, force: true })
    .catch(error => console.warn(`[updater] Could not clean staging directory ${workspace}:`, error))
}
