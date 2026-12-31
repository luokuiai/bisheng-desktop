import { shouldOpenInternetTunnel as shouldOpenTunnel } from '../../../src/main/shell/mobile-pairing'
import { readDesktopProductMobileExtension } from '../../../src/main/shell/product-runtime'

// Resolve the product at window opening, after startup has installed the mobile extension.
export function shouldOpenInternetTunnel(snapshot: Parameters<typeof shouldOpenTunnel>[0]): boolean {
  return shouldOpenTunnel(snapshot) && readDesktopProductMobileExtension()?.internetModeEnabled !== false
}
