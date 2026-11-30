import type { Context } from '@deepseek-ai/cordis'
import type { EnterpriseAuth } from './enterprise-auth.js'
import type { AuditContextField } from './contract.js'
export { EnterpriseAuthError } from './enterprise-auth.js'
export type { EnterpriseAuth, EnterpriseAuthState, EnterpriseAuthRequestInit, EnterpriseAuthErrorCode } from './enterprise-auth.js'

export interface EnterpriseAuditCapability {
  fields: AuditContextField[]
}

interface EnterpriseDefaultModel {
  provider: string
  model: string
  reasoningEffort?: string
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    enterpriseAuth: EnterpriseAuth
    desktopEnterpriseModelDefaults?: {
      resolve(configured: EnterpriseDefaultModel): EnterpriseDefaultModel | undefined
    }
  }
}

export declare const name = "dsh-desktop-enterprise"
export declare const inject: readonly ["connection", "llm", "loader"]
export declare const BISHENG_PROVIDER_ROUTE = "bisheng-enterprise"
export declare function enterpriseGatewayFailure(error: unknown, requestBytes?: number): Error & { status: number; cause?: unknown }
export declare function apply(ctx: Context): void
