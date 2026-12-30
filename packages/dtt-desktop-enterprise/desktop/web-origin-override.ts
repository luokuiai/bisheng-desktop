/**
 * Development-only seam for front-end work on the enterprise workspace.
 *
 * The desktop loads the enterprise workspace from the origin issued by the
 * enterprise login. When the web app is developed locally, that origin can be
 * swapped for a loopback dev server without touching the login, credentials or
 * cookie exchange: the remote account still authorizes the session, and the
 * local dev server proxies the API calls.
 *
 * The override is ignored in packaged builds and only accepts loopback
 * origins, so an environment variable can never point the isolated enterprise
 * session at an arbitrary host in a shipped app.
 */

export const ENTERPRISE_WEB_ORIGIN_ENV = 'DSH_DESKTOP_ENTERPRISE_WEB_ORIGIN'
export const ENTERPRISE_PLATFORM_ORIGIN_ENV = 'DSH_DESKTOP_ENTERPRISE_PLATFORM_ORIGIN'

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

/** Accepts only a bare loopback origin such as `http://localhost:4001`. */
export function parseEnterpriseWebOrigin(raw: string | undefined): string | undefined {
  const value = raw?.trim()
  if (!value) return undefined
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return undefined
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  if (!LOOPBACK_HOSTNAMES.has(url.hostname)) return undefined
  // Reject credentials, paths, queries, fragments and trailing content: the
  // only accepted shape is a bare origin, and an origin URL never carries
  // user-info, so the round trip must reproduce the input exactly.
  if (url.href !== `${url.origin}/`) return undefined
  return url.origin
}

export function enterpriseWebOriginOverride(
  env: NodeJS.ProcessEnv,
  packaged: boolean
): string | undefined {
  if (packaged) return undefined
  return parseEnterpriseWebOrigin(env[ENTERPRISE_WEB_ORIGIN_ENV])
}

/** Loopback platform origin for the local web dev server when running unpackaged. */
export function enterprisePlatformOriginOverride(
  env: NodeJS.ProcessEnv,
  packaged: boolean
): string | undefined {
  if (packaged) return undefined
  return parseEnterpriseWebOrigin(env[ENTERPRISE_PLATFORM_ORIGIN_ENV])
}
