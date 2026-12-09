import { readFileSync } from 'node:fs'
import { normalizeEnterpriseServerUrl } from '../packages/dsh-desktop-enterprise/deep-link.js'

export function readEnterprisePlatformOrigin(file) {
  let config
  try {
    config = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''))
  } catch {
    throw new Error('Create a valid enterprise-login.config.json from enterprise-login.config.example.json before building a release.')
  }

  const value = config?.platformOrigin
  try {
    if (typeof value !== 'string') throw new TypeError()
    const origin = normalizeEnterpriseServerUrl(value.trim(), { allowInsecurePrivateHttp: true })
    // Reject empty URL components and paths that the URL parser normalizes away.
    if (!/^https?:\/\/[^/?#@\\]+\/?$/iu.test(value.trim())) throw new TypeError()
    return origin
  } catch {
    throw new Error('enterprise-login.config.json platformOrigin must be an HTTPS origin or a supported private IP HTTP origin, without credentials, path, query or fragment.')
  }
}
