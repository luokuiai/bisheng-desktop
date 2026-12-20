export interface DesktopBootRefreshTarget {
  readonly url: string
  readonly cookie: string
}

export interface DesktopBootRefreshPayload {
  readonly injections: readonly unknown[]
  readonly streamBaseUrl: string
}

/**
 * Read the live boot injection table from the ready Host.
 *
 * The Host only serves the current module graph and one previous batch
 * generation. Plugin activation and HMR can recompose that graph after the
 * startup snapshot published into the desktop shell, so every page boot must
 * ask the authenticated desktop route for the current injections.
 */
export async function refreshDesktopBoot(
  payload: DesktopBootRefreshPayload,
  target: DesktopBootRefreshTarget,
  fetcher: typeof fetch = globalThis.fetch
): Promise<DesktopBootRefreshPayload> {
  const response = await fetcher(new URL('/api/desktop/boot', target.url), {
    headers: { cookie: target.cookie },
    redirect: 'manual'
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`Desktop boot request failed (HTTP ${String(response.status)})`)
  }
  const body: unknown = await response.json()
  if (typeof body !== 'object' || body === null || !('injections' in body) || !Array.isArray(body.injections)) {
    throw new Error('Invalid desktop boot payload')
  }
  return {
    injections: body.injections,
    streamBaseUrl: payload.streamBaseUrl
  }
}
