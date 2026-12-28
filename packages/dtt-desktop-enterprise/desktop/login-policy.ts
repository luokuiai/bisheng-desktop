import { app } from 'electron'

interface EnterpriseLoginBuild {
  configuredBase?: string
  defaultBase?: string
}

declare const __DSH_ENTERPRISE_LOGIN_BUILD__: EnterpriseLoginBuild

export function enterpriseLoginBuild(): EnterpriseLoginBuild {
  // Source development and tests do not consume a packaged login policy.
  return app.isPackaged && typeof __DSH_ENTERPRISE_LOGIN_BUILD__ !== 'undefined'
    ? __DSH_ENTERPRISE_LOGIN_BUILD__
    : {}
}

export function builtInEnterprisePlatformOrigin(): string | undefined {
  return enterpriseLoginBuild().configuredBase
}
