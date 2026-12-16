import { afterEach, describe, expect, it, vi } from 'vitest'
import { BrowserWindow, dialog } from 'electron'
import { EnterprisePluginCenter } from '../src/main/enterprise/plugin-center'
import type { EnterprisePublicState } from '../src/main/enterprise/enterprise-service'

vi.mock('electron', () => ({
  BrowserWindow: class {
    webContents = {
      getURL: () => 'http://127.0.0.1:45590/',
      session: { cookies: { get: async () => [{ name: 'dsh-auth-test', value: 'fake-session' }] } }
    }
  },
  dialog: { showMessageBox: vi.fn() }
}))

const pluginId = 'a'.repeat(32)
const offlineId = 'b'.repeat(32)
const profile = { connected: true, base: 'https://enterprise.example', user: { id: 'user' }, tenant: { id: 'tenant' } }
const state = { ...profile, accountKey: 'c'.repeat(64), installed: [{
  plugin_id: offlineId, name: 'offline', display_name: 'Installed plugin', version: '1.0.0', status: 'enabled', digest: 'private metadata'
}] }
const directory = {
  ...state, installReady: true, total: 1,
  data: [{
    id: pluginId, display_name: 'Published plugin', description: 'Description', current_version_id: 'current',
    updated_at: '2026-12-01T08:00:00',
    versions: [{
      id: 'current', version: '2.1.0', compatible: true, created_at: '2026-12-01T08:00:00',
      manifest: { plugin: { publisher: 'Publisher', license: 'MIT', permissions: ['Read workspace'], changelog: 'Initial release' } }
    }]
  }]
}

function fixture() {
  const owner = new BrowserWindow()
  const account = { ...profile, connectionKey: 'connection' } as EnterprisePublicState
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(Response.json(state)).mockResolvedValueOnce(Response.json(directory))
  vi.stubGlobal('fetch', fetch)
  const context = () => ({ owner, account, harnessUrl: 'http://127.0.0.1:45590' })
  const changed = vi.fn()
  return { fetch, account, context, changed, center: new EnterprisePluginCenter(undefined, changed) }
}

afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks() })

describe('enterprise plugin center', () => {
  it('combines the settings catalog with installed-only records and projects display fields', async () => {
    const { center, context, fetch, changed } = fixture()
    const result = await center.request(context, undefined)
    expect(result).toMatchObject({ installReady: true, plugins: [
      { id: pluginId, name: 'Published plugin', canInstall: true, version: '2.1.0', latestVersion: '2.1.0',
        publisher: 'Publisher', installed: false, updateAvailable: false, updatedAt: '2026-12-01T08:00:00',
        license: 'MIT', permissions: ['Read workspace'], changelog: 'Initial release' },
      { id: offlineId, name: 'Installed plugin', canInstall: false, installed: true, enabled: true, updateAvailable: false }
    ] })
    expect(JSON.stringify(result)).not.toMatch(/private metadata|fake-session|accountKey/)
    expect(fetch.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      '/api/enterprise.market.state', '/api/enterprise.market.catalog'
    ])
    expect(changed).not.toHaveBeenCalled()
  })

  it('uses the manager action with the approved version and account fence', async () => {
    const { center, context, fetch, changed } = fixture()
    vi.mocked(dialog.showMessageBox).mockResolvedValue({ response: 1, checkboxChecked: true })
    fetch.mockResolvedValueOnce(Response.json({ ...state, installed: [...state.installed, {
      plugin_id: pluginId, name: 'published', version: '2.1.0', status: 'enabled'
    }] }))
    const result = await center.request(context, { id: pluginId, action: 'install' })
    expect(dialog.showMessageBox).toHaveBeenCalledOnce()
    expect(JSON.parse(String(fetch.mock.calls[2]?.[1]?.body))).toEqual({
      action: 'install', plugin_id: pluginId, version_id: 'current', expectedAccountKey: state.accountKey
    })
    expect(result?.plugins[0]).toMatchObject({ installed: true, enabled: true })
    expect(changed).toHaveBeenCalledExactlyOnceWith('workspace', context())
  })

  it('runs a Plugin Center-confirmed action without a native dialog and supports updating installed plugins', async () => {
    const { center, context, fetch, changed } = fixture()
    const previous = { plugin_id: pluginId, name: 'published', version: '1.0.0', version_id: 'old', status: 'enabled' }
    const updated = { ...previous, version: '2.1.0', version_id: 'current' }
    fetch.mockReset()
      .mockResolvedValueOnce(Response.json({ ...state, installed: [previous] }))
      .mockResolvedValueOnce(Response.json({ ...directory, installed: [previous] }))
      .mockResolvedValueOnce(Response.json({ ...state, installed: [updated] }))
    const result = await center.request(context, { id: pluginId, action: 'install', confirmed: true })
    expect(dialog.showMessageBox).not.toHaveBeenCalled()
    expect(JSON.parse(String(fetch.mock.calls[2]?.[1]?.body))).toEqual({
      action: 'install', plugin_id: pluginId, version_id: 'current', expectedAccountKey: state.accountKey
    })
    expect(result?.plugins[0]).toMatchObject({ installed: true, installedVersion: '2.1.0', updateAvailable: false })
    expect(changed).toHaveBeenCalledExactlyOnceWith('workspace', context())
  })

  it.each([
    { response: 0, checkboxChecked: false },
    { response: 0, checkboxChecked: true },
    { response: 1, checkboxChecked: false },
    { response: -1, checkboxChecked: true }
  ])('does not uninstall with response $response and checkbox $checkboxChecked', async choice => {
    const { center, context, fetch, changed } = fixture()
    vi.mocked(dialog.showMessageBox).mockResolvedValue(choice)
    await expect(center.request(context, { id: offlineId, action: 'uninstall' })).resolves.toBeNull()
    expect(dialog.showMessageBox).toHaveBeenCalledWith(context().owner, expect.objectContaining({
      defaultId: 0, cancelId: 0, checkboxChecked: false, checkboxLabel: 'I confirm this change'
    }))
    expect(fetch.mock.calls.every(([, options]) => options?.method === 'GET')).toBe(true)
    expect(changed).not.toHaveBeenCalled()
  })

  it('waits for native confirmation before posting an uninstall exactly once', async () => {
    const { center, context, fetch, changed } = fixture()
    let confirm!: (choice: Electron.MessageBoxReturnValue) => void
    vi.mocked(dialog.showMessageBox).mockReturnValue(new Promise(resolve => { confirm = resolve }))
    fetch.mockResolvedValueOnce(Response.json({ ...state, installed: [] }))

    const result = center.request(context, { id: offlineId, action: 'uninstall' })
    await vi.waitFor(() => expect(dialog.showMessageBox).toHaveBeenCalledOnce())
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(changed).not.toHaveBeenCalled()
    await expect(center.request(context, { id: offlineId, action: 'uninstall' })).rejects.toThrow('in progress')
    confirm({ response: 1, checkboxChecked: true })

    expect((await result)?.plugins.some(plugin => plugin.id === offlineId)).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(fetch.mock.calls[2]?.[1]?.method).toBe('POST')
    expect(JSON.parse(String(fetch.mock.calls[2]?.[1]?.body))).toEqual({
      action: 'uninstall', plugin_id: offlineId, expectedAccountKey: state.accountKey
    })
    expect(changed).toHaveBeenCalledExactlyOnceWith('workspace', context())
  })

  it('sends no write if the dialog cannot open', async () => {
    const { center, context, fetch } = fixture()
    vi.mocked(dialog.showMessageBox).mockRejectedValue(new Error('Dialog unavailable'))
    await expect(center.request(context, { id: offlineId, action: 'uninstall' })).rejects.toThrow('Dialog unavailable')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('routes settings operations through the same confirmation and preserves the update version', async () => {
    const first = fixture()
    vi.mocked(dialog.showMessageBox).mockResolvedValueOnce({ response: 0, checkboxChecked: true })
    await expect(first.center.changeFromSettings(first.context, {
      id: offlineId, action: 'uninstall', expectedAccountKey: state.accountKey
    })).resolves.toBeNull()
    expect(first.fetch).toHaveBeenCalledTimes(2)
    expect(first.changed).not.toHaveBeenCalled()

    const next = fixture()
    const previous = { plugin_id: pluginId, name: 'published', version: '1.0.0', version_id: 'old', status: 'enabled' }
    const updated = { ...previous, version: '2.1.0', version_id: 'current' }
    next.fetch.mockReset()
      .mockResolvedValueOnce(Response.json({ ...state, installed: [previous] }))
      .mockResolvedValueOnce(Response.json({ ...directory, installed: [previous] }))
      .mockResolvedValueOnce(Response.json({ ...state, installed: [updated] }))
    vi.mocked(dialog.showMessageBox).mockResolvedValueOnce({ response: 1, checkboxChecked: true })
    await expect(next.center.changeFromSettings(next.context, {
      id: pluginId, action: 'install', versionId: 'current', expectedAccountKey: state.accountKey
    })).resolves.toMatchObject({ installed: [updated] })
    expect(JSON.parse(String(next.fetch.mock.calls[2]?.[1]?.body))).toEqual({
      action: 'install', plugin_id: pluginId, version_id: 'current', expectedAccountKey: state.accountKey
    })
    expect(next.changed).toHaveBeenCalledExactlyOnceWith('settings', next.context())
  })

  it('does not announce a write rejected by the market', async () => {
    const { center, context, fetch, changed } = fixture()
    vi.mocked(dialog.showMessageBox).mockResolvedValue({ response: 1, checkboxChecked: true })
    fetch.mockResolvedValueOnce(new Response(null, { status: 400 }))
    await expect(center.request(context, { id: offlineId, action: 'uninstall' })).rejects.toThrow('could not complete')
    expect(changed).not.toHaveBeenCalled()
  })

  it('does not send an action after cancel or an account change while confirming', async () => {
    const first = fixture()
    vi.mocked(dialog.showMessageBox).mockResolvedValueOnce({ response: 0, checkboxChecked: false })
    await expect(first.center.request(first.context, { id: offlineId, action: 'uninstall' })).resolves.toBeNull()
    expect(first.fetch).toHaveBeenCalledTimes(2)
    const next = fixture()
    vi.mocked(dialog.showMessageBox).mockImplementationOnce(async () => {
      next.account.connectionKey = 'different'
      return { response: 1, checkboxChecked: true }
    })
    await expect(next.center.request(next.context, { id: offlineId, action: 'disable' })).rejects.toThrow('Enterprise account changed.')
    expect(next.fetch).toHaveBeenCalledTimes(2)
  })
})
