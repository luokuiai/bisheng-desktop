export const ENTERPRISE_LOGIN_PROTOCOL = 'tantanai'
export const ENTERPRISE_LOGIN_DEV_PROTOCOL = 'tantanai-dev'

function acceptedProtocols(options = {}) {
  const protocols = options.protocols
  if (protocols === undefined) return [ENTERPRISE_LOGIN_PROTOCOL, ENTERPRISE_LOGIN_DEV_PROTOCOL]
  if (!Array.isArray(protocols) || protocols.length === 0 || protocols.some(value => typeof value !== 'string' || !/^[a-z][a-z0-9+.-]{1,62}$/.test(value))) {
    throw new Error('The enterprise login protocol configuration is invalid.')
  }
  return [...new Set(protocols)]
}

function isEnterpriseLoginProtocol(protocol, options) {
  return acceptedProtocols(options).some(value => protocol === `${value}:`)
}

function isLoopbackHost(hostname) {
  return hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1'
}

function parseIpv4(hostname) {
  const parts = hostname.split('.')
  if (parts.length !== 4) return undefined
  const octets = []
  for (const part of parts) {
    if (!/^\d{1,3}$/u.test(part)) return undefined
    const value = Number(part)
    if (!Number.isInteger(value) || value < 0 || value > 255) return undefined
    octets.push(value)
  }
  return octets
}

function isPrivateIpv4(octets) {
  const [first, second] = octets
  return first === 10
    || (first === 192 && second === 168)
    || (first === 172 && second >= 16 && second <= 31)
}

function ipv6Hostname(hostname) {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
}

function isPrivateNetworkHost(hostname) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/iu.exec(ipv6Hostname(hostname))
  const ipv4 = parseIpv4(mapped?.[1] ?? hostname)
  if (ipv4) return isPrivateIpv4(ipv4)
  return /^f[cd][0-9a-f]{2}:/iu.test(ipv6Hostname(hostname))
}

// Keep the legacy API name for broker/client compatibility. It now covers all
// non-loopback HTTP origins, including public IPs and domain names.
export function isInsecurePrivateHttpOrigin(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' && !isLoopbackHost(url.hostname)
  } catch {
    return false
  }
}

export function normalizeEnterpriseServerUrl(value, options = {}) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('The BiSheng platform address is not a valid URL.')
  }
  if (url.username || url.password) {
    throw new Error('The BiSheng platform address cannot contain credentials.')
  }
  if (url.search || url.hash) {
    throw new Error('The BiSheng platform address must not contain a query or fragment.')
  }
  const base = url.origin + url.pathname.replace(/\/+$/u, '')
  if (url.protocol === 'https:') {
    return base
  }
  if (url.protocol === 'http:') {
    if (isLoopbackHost(url.hostname) || options.allowInsecurePrivateHttp === true) {
      return base
    }
    throw new Error('HTTP addresses require explicit confirmation.')
  }
  throw new Error('The BiSheng platform address must use HTTP or HTTPS.')
}

/** Resolve platform routes below the configured reverse-proxy prefix. */
export function resolveEnterpriseUrl(path, base) {
  const root = new URL(base)
  const prefix = root.pathname.replace(/\/+$/u, '')
  if (typeof path !== 'string' || path.startsWith('//') || /[\\\s]/u.test(path)) {
    throw new Error('Enterprise request left the confirmed platform origin or base path.')
  }
  const target = new URL(path.replace(/^\//u, ''), root.origin + prefix + '/')
  if (!['http:', 'https:'].includes(root.protocol) || root.username || root.password || root.search || root.hash ||
      target.origin !== root.origin || target.username || target.password ||
      (prefix && target.pathname !== prefix && !target.pathname.startsWith(prefix + '/'))) {
    throw new Error('Enterprise request left the confirmed platform origin or base path.')
  }
  return target
}

export function parseEnterpriseLoginDeepLink(value, options = {}) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('The enterprise login link is not a valid URL.')
  }
  if (
    !isEnterpriseLoginProtocol(url.protocol, options) ||
    url.hostname !== 'login' ||
    url.pathname !== '' ||
    url.username ||
    url.password ||
    url.hash
  ) {
    throw new Error('The enterprise login link has an unsupported destination.')
  }
  const entries = [...url.searchParams.entries()]
  if (entries.length !== 1 || entries[0][0] !== 'server') {
    throw new Error('The enterprise login link must contain only one server parameter.')
  }
  const serverUrl = normalizeEnterpriseServerUrl(entries[0][1], options)
  if (options.requiredServerUrl && serverUrl !== options.requiredServerUrl) {
    throw new Error('The enterprise login link does not match the configured platform address.')
  }
  const canonical = new URL(`${url.protocol}//login`)
  canonical.searchParams.set('server', serverUrl)
  return { url: canonical.toString(), serverUrl }
}

export function enterpriseLoginDeepLinkFromArgv(argv, options = {}) {
  const protocols = acceptedProtocols(options)
  for (const argument of argv) {
    const lower = argument.toLowerCase()
    if (!protocols.some(protocol => lower.startsWith(`${protocol}://`))) continue
    try {
      return parseEnterpriseLoginDeepLink(argument, options)
    } catch {
      continue
    }
  }
  return undefined
}
