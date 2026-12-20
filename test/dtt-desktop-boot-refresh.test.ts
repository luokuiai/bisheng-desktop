import { describe, expect, it, vi } from 'vitest'
import { refreshDesktopBoot } from '../packages/dtt-desktop-enterprise/desktop/boot-refresh'

const stalePayload = {
  injections: [{ kind: 'global', name: '__DSH_BOOT__', value: { rev: 'stale' } }],
  streamBaseUrl: 'http://127.0.0.1:4010'
}

describe('desktop boot refresh', () => {
  it('reads the current live injections from the authenticated Host route', async () => {
    const current = [{ kind: 'global', name: '__DSH_BOOT__', value: { rev: 'current' } }]
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ injections: current }))
    const result = await refreshDesktopBoot(
      stalePayload,
      { url: 'http://127.0.0.1:4010/', cookie: 'dsh-desktop-session=secret' },
      fetcher
    )
    expect(result).toEqual({ injections: current, streamBaseUrl: stalePayload.streamBaseUrl })
    const [request, init] = fetcher.mock.calls[0] ?? []
    expect(String(request)).toBe('http://127.0.0.1:4010/api/desktop/boot')
    expect(init).toMatchObject({ redirect: 'manual', headers: { cookie: 'dsh-desktop-session=secret' } })
  })

  it('rejects a failed or malformed boot payload instead of serving the stale snapshot', async () => {
    const failed = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 503 }))
    await expect(refreshDesktopBoot(
      stalePayload,
      { url: 'http://127.0.0.1:4010/', cookie: 'dsh-desktop-session=secret' },
      failed
    )).rejects.toThrow('Desktop boot request failed (HTTP 503)')
    const malformed = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ injections: 'not-a-list' }))
    await expect(refreshDesktopBoot(
      stalePayload,
      { url: 'http://127.0.0.1:4010/', cookie: 'dsh-desktop-session=secret' },
      malformed
    )).rejects.toThrow('Invalid desktop boot payload')
  })
})
