import { normalizeEnterpriseServerUrl } from '../packages/dsh-desktop-enterprise/deep-link.js'

export const ENTERPRISE_BUILD_INPUT = '--dsh-enterprise-build-input='

const optionNames = new Set(['--ENTERPRISE_PLATFORM_ORIGIN', '--DESKTOP_TEST'])

export function parseEnterpriseBuildOptions(args) {
  const values = new Map()
  const forwarded = []
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]
    const equals = arg.indexOf('=')
    const name = equals === -1 ? arg : arg.slice(0, equals)
    if (!optionNames.has(name)) {
      forwarded.push(arg)
      continue
    }
    if (values.has(name)) throw new Error(`${name} may be supplied only once.`)
    if (equals === -1 && (args[index + 1] === undefined || args[index + 1].startsWith('--'))) {
      throw new Error(`${name} requires a value. Use ${name}= to leave it blank.`)
    }
    values.set(name, (equals === -1 ? args[++index] : arg.slice(equals + 1)).trim())
  }

  const desktopTest = values.get('--DESKTOP_TEST') || 'false'
  if (desktopTest !== 'true' && desktopTest !== 'false') {
    throw new Error('--DESKTOP_TEST must be true, false, or blank.')
  }

  const input = values.get('--ENTERPRISE_PLATFORM_ORIGIN')
  if (!input) return { login: {}, forwarded }

  // Check the original shape before URL normalization can discard empty components or paths.
  const invalid = '--ENTERPRISE_PLATFORM_ORIGIN must be an HTTPS origin or a supported private IP HTTP origin, without credentials, a path, a query, or a fragment.'
  if (!/^https?:\/\/[^/?#@\\\s]+\/?$/iu.test(input) || /:\/?$/u.test(input)) throw new Error(invalid)
  let origin
  try {
    const parsed = new URL(input)
    if (parsed.protocol === 'http:') {
      const host = parsed.hostname.replace(/^\[|\]$/gu, '').toLowerCase()
      const isPrivateIp = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|fc[0-9a-f]{2}:|fd[0-9a-f]{2}:)/u.test(host)
      if (!isPrivateIp) throw new Error(invalid)
    }
    origin = normalizeEnterpriseServerUrl(input, { allowInsecurePrivateHttp: true })
  } catch {
    throw new Error(invalid)
  }
  return { login: desktopTest === 'true' ? { defaultBase: origin } : { configuredBase: origin }, forwarded }
}
