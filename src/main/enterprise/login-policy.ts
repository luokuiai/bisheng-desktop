import { app } from 'electron'

declare const __DSH_ENTERPRISE_PLATFORM_ORIGIN__: string

export function builtInEnterprisePlatformOrigin(): string | undefined {
  // Tests can load the source without Vite's build-time replacement.
  return app.isPackaged && typeof __DSH_ENTERPRISE_PLATFORM_ORIGIN__ !== 'undefined'
    ? __DSH_ENTERPRISE_PLATFORM_ORIGIN__ || undefined
    : undefined
}
