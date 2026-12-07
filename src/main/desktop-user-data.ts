import { join } from 'node:path'

export function resolveDesktopUserData(appData: string, development: boolean, developmentOverride?: string): string {
  if (!development) return join(appData, 'tantanai')
  return developmentOverride || join(appData, 'tantanai-dev')
}
