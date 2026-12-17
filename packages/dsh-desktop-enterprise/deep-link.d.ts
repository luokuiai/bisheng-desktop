export declare const ENTERPRISE_LOGIN_PROTOCOL = "tantanai"
export declare const ENTERPRISE_LOGIN_DEV_PROTOCOL = "tantanai-dev"
export interface EnterpriseLoginDeepLink {
  url: string
  serverUrl: string
}
export interface EnterpriseUrlOptions {
  /** Permit literal HTTP loopback for local development. */
  allowInsecureLoopback?: boolean
  /** Permit private IP HTTP origins after explicit confirmation. */
  allowInsecurePrivateHttp?: boolean
  /** Product protocol schemes accepted for third-party login callbacks. */
  protocols?: readonly string[]
}
export interface EnterpriseLoginDeepLinkOptions extends EnterpriseUrlOptions {
  requiredServerUrl?: string
}
export declare function isInsecurePrivateHttpOrigin(value: string): boolean
export declare function normalizeEnterpriseServerUrl(
  value: string,
  options?: EnterpriseUrlOptions
): string
export declare function resolveEnterpriseUrl(path: string, base: string): URL
export declare function parseEnterpriseLoginDeepLink(
  value: string,
  options?: EnterpriseLoginDeepLinkOptions
): EnterpriseLoginDeepLink
export declare function enterpriseLoginDeepLinkFromArgv(
  argv: readonly string[],
  options?: EnterpriseLoginDeepLinkOptions
): EnterpriseLoginDeepLink | undefined
