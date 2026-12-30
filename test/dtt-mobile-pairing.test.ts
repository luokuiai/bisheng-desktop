import { afterAll, expect, it, vi } from 'vitest'
import { shouldOpenInternetTunnel } from '../packages/dtt-desktop-enterprise/desktop/mobile-pairing'
import { LanMobileBridge } from '../src/main/mobile/lan-mobile-bridge'
import { readDesktopProductMobileExtension } from '../src/main/shell/product-runtime'

const load = vi.hoisted(() => vi.fn(async (_url: string) => {}))
vi.mock('electron', () => ({
  BrowserWindow: class {
    show = vi.fn()
    focus = vi.fn()
    isDestroyed = () => false
    loadURL = load
  },
  nativeTheme: { shouldUseDarkColors: false }
}))
vi.mock('../src/main/security', () => ({ secureWindow: vi.fn() }))
vi.mock('../src/main/shell/product-runtime', () => ({ readDesktopProductMobileExtension: vi.fn() }))

// Only mobile-window resolves this adapter. Its own upstream import remains unaliased.
vi.doMock('../src/main/shell/mobile-pairing', () => ({ shouldOpenInternetTunnel }))
afterAll(() => { vi.doUnmock('../src/main/shell/mobile-pairing') })

it.each([
  { product: false, connected: false, active: false, reconnect: false, opens: 0 },
  { product: true, connected: false, active: false, reconnect: false, opens: 1 },
  { product: 'default', connected: false, active: false, reconnect: false, opens: 1 },
  { product: 'none', connected: false, active: false, reconnect: false, opens: 1 },
  { product: true, connected: true, active: false, reconnect: false, opens: 0 },
  { product: true, connected: false, active: true, reconnect: false, opens: 0 },
  { product: true, connected: false, active: false, reconnect: true, opens: 0 }
] as const)('loads the pairing window and respects product tunnel policy %j', async row => {
  const { presentMobilePairing } = await import('../src/main/shell/mobile-window')
  load.mockClear()
  vi.mocked(readDesktopProductMobileExtension).mockReturnValue(row.product === 'none' ? undefined : {
    authorizeRemote: () => false,
    ...(typeof row.product === 'boolean' ? { internetModeEnabled: row.product } : {})
  })
  const bridge = new LanMobileBridge({ harnessUrl: () => undefined })
  const desktopUrl = 'http://127.0.0.1/desktop'
  const snapshot = { running: true, desktopUrl, connected: row.connected, tunnelActive: row.active }
  vi.spyOn(bridge, 'start').mockResolvedValue(snapshot)
  vi.spyOn(bridge, 'createDesktopUrl').mockReturnValue(desktopUrl)
  const toggle = vi.spyOn(bridge, 'toggleTunnel').mockResolvedValue(snapshot)
  await presentMobilePairing({ bridge, locale: 'zh', hostReady: true, reason: row.reconnect ? 'reconnect' : 'manual' })
  expect(load).toHaveBeenCalledExactlyOnceWith(desktopUrl)
  expect(toggle).toHaveBeenCalledTimes(row.opens)
  if (row.opens) expect(toggle).toHaveBeenCalledWith(true)
})
