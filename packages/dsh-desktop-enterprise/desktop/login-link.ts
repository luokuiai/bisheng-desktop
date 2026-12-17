import { join, resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { app } from 'electron'
import { builtInEnterprisePlatformOrigin } from '../../dtt-desktop-enterprise/desktop/login-policy'
import { sameHarnessOrigin } from './harness-origin'
import { resolveDesktopProtocolScheme } from '../../../src/main/shell/product-identity'

export { sameHarnessOrigin }

export function enterpriseLoginProtocol(): string {
  // The shell owns the product protocol identity. Enterprise only consumes it
  // for login callbacks, so DSH and downstream products can choose different
  // schemes without copying this parser.
  return resolveDesktopProtocolScheme(readDesktopMetadata(), app.isPackaged)
}

function readDesktopMetadata(): unknown {
  // Match the shell's fail-closed metadata read. An invalid package must not claim a different protocol.
  return JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8'))
}

export function allowInsecureEnterpriseLoopback(): boolean {
  return !app.isPackaged
}

export function registerEnterpriseLoginProtocol(): void {
  const scheme = enterpriseLoginProtocol()
  if (app.isPackaged) {
    app.setAsDefaultProtocolClient(scheme)
    return
  }
  const scriptPath = process.argv[1] ? resolve(process.argv[1]) : process.cwd()
  app.setAsDefaultProtocolClient(scheme, process.execPath, [scriptPath])
}

export async function parseEnterpriseLoginLink(value: string) {
  const { parseEnterpriseLoginDeepLink } = await import('dsh-desktop-enterprise/deep-link')
  return parseEnterpriseLoginDeepLink(value, {
    protocols: [enterpriseLoginProtocol()],
    allowInsecureLoopback: allowInsecureEnterpriseLoopback(),
    allowInsecurePrivateHttp: true,
    requiredServerUrl: builtInEnterprisePlatformOrigin()
  })
}

export async function enterpriseLoginFromArgv(argv: readonly string[]) {
  const { enterpriseLoginDeepLinkFromArgv } = await import('dsh-desktop-enterprise/deep-link')
  return enterpriseLoginDeepLinkFromArgv(argv, {
    protocols: [enterpriseLoginProtocol()],
    allowInsecureLoopback: allowInsecureEnterpriseLoopback(),
    allowInsecurePrivateHttp: true,
    requiredServerUrl: builtInEnterprisePlatformOrigin()
  })
}
