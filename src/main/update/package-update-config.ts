import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseDesktopUpdateConfig, type DesktopUpdateConfig } from './update-config'

/** The main process supplies app.getAppPath(), including the installed app.asar. */
export function readPackageUpdateConfig(appPath: string): Readonly<DesktopUpdateConfig> {
  const metadata: unknown = JSON.parse(readFileSync(join(appPath, 'package.json'), 'utf8'))
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) throw new Error('Invalid application package metadata')
  return parseDesktopUpdateConfig((metadata as Record<string, unknown>).dshDesktopUpdates)
}

/** Installed DTT packages only use their approved source. Missing metadata is disabled. */
export function readPackageUpdateSource(appPath: string): 'disabled' | 'enterprise' | 'packaged' {
  const metadata: unknown = JSON.parse(readFileSync(join(appPath, 'package.json'), 'utf8'))
  if (typeof metadata !== 'object' || metadata === null || !('dshDesktopUpdateSource' in metadata)) return 'disabled'
  if (metadata.dshDesktopUpdateSource === 'enterprise') return 'enterprise'
  if (metadata.dshDesktopUpdateSource === 'packaged' && 'dshDesktopUpdates' in metadata && metadata.dshDesktopUpdates !== undefined) {
    const config = parseDesktopUpdateConfig(metadata.dshDesktopUpdates)
    if (config.strategy === 'feed') return 'packaged'
  }
  return 'disabled'
}
