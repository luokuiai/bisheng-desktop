import {
  resolveDesktopIdentity as resolveUpstreamIdentity,
  resolveDesktopProtocolScheme
} from '../../../src/main/shell/product-identity'

export { resolveDesktopProtocolScheme }

function withoutDevelopmentSuffix(metadata: unknown): unknown {
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return metadata
  return { ...metadata, dshDesktopChannel: 'production' }
}

function developmentIdentity(metadata: unknown, isPackaged: boolean): boolean {
  if (!isPackaged) return true
  return typeof metadata === 'object' && metadata !== null && !Array.isArray(metadata) &&
    (metadata as Record<string, unknown>).dshDesktopChannel === 'development'
}

/**
 * Electron fixes the macOS safeStorage Keychain service from the application
 * name before `ready`. Development builds historically encrypted the
 * enterprise credential vault under "<product> Dev", so keep that startup
 * identity and restore the unsuffixed display name after `ready`.
 */
export function resolveDesktopStartupName(metadata: unknown, isPackaged: boolean, displayName: string): string {
  return developmentIdentity(metadata, isPackaged) ? `${displayName} Dev` : displayName
}

/**
 * Keep the configured product name identical in release and development
 * builds. Development profiles remain isolated through the configured
 * development user-data directory instead of a visible name suffix.
 */
export function resolveDesktopIdentity(
  metadata: unknown,
  isPackaged: boolean,
  appData: string,
  env: NodeJS.ProcessEnv = process.env
): { name: string; userData: string } {
  const identity = resolveUpstreamIdentity(metadata, isPackaged, appData, env)
  const name = resolveUpstreamIdentity(withoutDevelopmentSuffix(metadata), true, appData, env).name
  return { name, userData: identity.userData }
}
