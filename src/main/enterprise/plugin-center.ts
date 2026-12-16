import { dialog, type BrowserWindow } from 'electron'
import type { EnterprisePluginAction, EnterprisePluginCard, EnterprisePluginCatalog } from '../../shared/enterprise-plugin-center'
import type { EnterprisePublicState } from './enterprise-service'

const MARKET_ENDPOINT = '/api/enterprise.market.'
const PLUGIN_ID = /^[a-f0-9]{32}$/u
const ACTIONS = new Set(['install', 'enable', 'disable', 'uninstall'])
const MAX_CATALOG_PAGES = 100

interface MarketInstall {
  plugin_id: string
  version_id?: string
  name: string
  display_name?: string
  description?: string
  version: string
  status: string
}

interface MarketPlugin {
  id: string
  name: string
  display_name?: string
  description?: string
  current_version_id?: string
  updated_at?: string
  versions: Array<{
    id: string
    version: string
    compatible?: boolean
    created_at?: string
    manifest?: { plugin?: { publisher?: string, license?: string, permissions?: unknown, changelog?: unknown } }
  }>
}

interface MarketState {
  connected: boolean
  base?: string
  tenant?: { id: string }
  user?: { id: string }
  accountKey: string
  installed: MarketInstall[]
  installReady?: boolean
  data?: MarketPlugin[]
  total?: number
}

interface PluginCenterContext {
  owner: BrowserWindow
  harnessUrl: string
  account: EnterprisePublicState
  locale?: string
}

type PluginSurface = 'workspace' | 'settings'

function readText(value: unknown, max: number): string | undefined {
  return typeof value === 'string' ? value.trim().slice(0, max) || undefined : undefined
}

function readStringList(value: unknown, maxItems: number, maxLength: number): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const values = value.map(item => readText(item, maxLength)).filter((item): item is string => Boolean(item)).slice(0, maxItems)
  return values.length ? values : undefined
}

function projectCatalog(rows: MarketPlugin[], state: MarketState, installReady: boolean) {
  const installed = new Map(state.installed.filter(item => PLUGIN_ID.test(item.plugin_id)).map(item => [item.plugin_id, item]))
  const available = new Map(rows.filter(row => PLUGIN_ID.test(row.id)).map(row => [row.id, row]))
  const versions = new Map<string, string>()
  const plugins: EnterprisePluginCard[] = []
  for (const id of new Set([...available.keys(), ...installed.keys()])) {
    const catalog = available.get(id)
    const local = installed.get(id)
    const current = catalog?.versions?.find(version => version.id === catalog.current_version_id)
    if (current?.compatible === true && typeof current.id === 'string' && typeof current.version === 'string') versions.set(id, current.id)
    const manifest = current?.manifest?.plugin
    const license = readText(manifest?.license, 80)
    const permissions = readStringList(manifest?.permissions, 20, 240)
    const changelog = readText(manifest?.changelog, 2000)
    const latestVersion = readText(current?.version, 80)
    const installedVersion = readText(local?.version, 80)
    const updateAvailable = Boolean(local && current?.compatible === true && typeof current.id === 'string' && local.version_id !== current.id)
    plugins.push({
      id,
      name: readText(catalog?.display_name ?? local?.display_name, 200) ?? readText(catalog?.name ?? local?.name, 200) ?? id,
      description: readText(catalog?.description ?? local?.description, 4000) ?? '',
      publisher: readText(manifest?.publisher, 160),
      version: latestVersion ?? installedVersion,
      ...(installedVersion ? { installedVersion } : {}),
      ...(latestVersion ? { latestVersion } : {}),
      updateAvailable,
      ...(readText(current?.created_at ?? catalog?.updated_at, 64) ? { updatedAt: readText(current?.created_at ?? catalog?.updated_at, 64) } : {}),
      ...(license ? { license } : {}),
      ...(permissions ? { permissions } : {}),
      ...(changelog ? { changelog } : {}),
      installed: Boolean(local),
      enabled: local?.status === 'enabled',
      status: !local ? 'available' : local.status === 'enabled' ? 'enabled' : local.status === 'failed' ? 'failed' : 'disabled',
      canInstall: installReady && versions.has(id)
    })
  }
  return { catalog: { installReady, plugins }, rows, versions, state }
}

async function fetchMarket(context: PluginCenterContext, endpoint: string, body?: object): Promise<MarketState> {
  const origin = new URL(context.harnessUrl).origin
  if (!/^http:\/\/127\.0\.0\.1:[0-9]+$/u.test(origin) || new URL(context.owner.webContents.getURL()).origin !== origin) {
    throw new Error('The local plugin manager is unavailable.')
  }
  const cookies = await context.owner.webContents.session.cookies.get({ url: origin })
  const cookie = cookies.filter(item => item.name.startsWith('dsh-auth-')).map(item => `${item.name}=${item.value}`).join('; ')
  const response = await fetch(`${origin}${MARKET_ENDPOINT}${endpoint}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { cookie, ...(body && { origin, 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(body ? 120_000 : 30_000)
  })
  if (!response.ok) throw new Error('The enterprise plugin manager could not complete the request.')
  const result = await response.json() as MarketState
  if (!result?.connected || result.base !== context.account.base ||
      result.tenant?.id !== context.account.tenant?.id || result.user?.id !== context.account.user?.id ||
      typeof result.accountKey !== 'string' || !Array.isArray(result.installed)) throw new Error('Enterprise account changed.')
  return result
}

export class EnterprisePluginCenter {
  private readonly changing = new Set<string>()

  constructor(
    private note: (message: string) => void = () => {},
    private changed: (source: PluginSurface, context: PluginCenterContext) => void = () => {}
  ) {}

  async request(assertContext: () => PluginCenterContext, input: unknown): Promise<EnterprisePluginCatalog | null> {
    return (await this.requestMarket(assertContext, input, 'workspace'))?.catalog ?? null
  }

  async changeFromSettings(assertContext: () => PluginCenterContext, input: unknown) {
    return (await this.requestMarket(assertContext, input, 'settings'))?.state ?? null
  }

  private async requestMarket(assertContext: () => PluginCenterContext, input: unknown, source: PluginSurface) {
    const context = assertContext()
    const connectionKey = context.account.connectionKey
    const active = () => {
      const next = assertContext()
      if (next.owner !== context.owner || next.account.connectionKey !== connectionKey ||
          next.harnessUrl !== context.harnessUrl) throw new Error('Enterprise account changed.')
    }
    if (input === undefined && source === 'workspace') return this.read(context, active)
    if (!input || typeof input !== 'object') throw new Error('Invalid enterprise plugin request.')
    const { action, id, versionId, expectedAccountKey, confirmed: confirmedByUi } = input as Record<string, unknown>
    if (typeof action !== 'string' || !ACTIONS.has(action) || typeof id !== 'string' || !PLUGIN_ID.test(id)) {
      throw new Error('Invalid enterprise plugin request.')
    }
    if (confirmedByUi !== undefined && typeof confirmedByUi !== 'boolean') throw new Error('Invalid enterprise plugin request.')
    if (this.changing.has(id)) throw new Error('Another enterprise plugin operation is in progress.')
    this.changing.add(id)
    try {
      const { catalog, rows, versions, state } = await this.read(context, active)
      if (source === 'settings' && expectedAccountKey !== state.accountKey) throw new Error('Enterprise account changed.')
      const plugin = catalog.plugins.find(row => row.id === id)
      const version = versions.get(id)
      const updating = action === 'install' && version !== undefined &&
        state.installed.some(item => item.plugin_id === id && item.version_id !== version)
      if (!plugin || (action === 'install' ? !plugin.canInstall || (plugin.installed && !updating) : !plugin.installed) ||
          (action === 'install' && source === 'settings' && versionId !== version) ||
          (action === 'install' && source === 'workspace' && versionId !== undefined && versionId !== version) ||
          (action === 'enable' && !catalog.installReady)) throw new Error('The selected enterprise plugin action is unavailable.')
      active()
      if (source === 'workspace' && confirmedByUi === true) {
        // The Plugin Center renders its own BoardUI confirmation (uninstall)
        // and direct install/enable/disable controls before invoking the host.
      } else {
        this.note(`[enterprise-plugin] ${source} ${action}: awaiting confirmation`)
        const confirmed = await this.confirm(context, action as EnterprisePluginAction, plugin, updating)
        this.note(`[enterprise-plugin] ${source} ${action}: ${confirmed ? 'confirmed' : 'cancelled'}`)
        if (!confirmed) return null
      }
      active()
      const result = await fetchMarket(context, 'action', {
        action, plugin_id: id, expectedAccountKey: state.accountKey,
        ...(action === 'install' && { version_id: version })
      })
      // The manager has committed even if the requesting view moved meanwhile.
      try { this.changed(source, context) }
      catch { this.note('[enterprise-plugin] catalog_change_notification_failed') }
      active()
      // Preserve the catalog already displayed and apply the manager's returned local state.
      return projectCatalog(rows, result, catalog.installReady)
    } finally {
      this.changing.delete(id)
    }
  }

  private async read(context: PluginCenterContext, active: () => void) {
    const rows: MarketPlugin[] = []
    let state = await fetchMarket(context, 'state')
    try {
      for (let page = 1; page <= MAX_CATALOG_PAGES; page++) {
        active()
        state = await fetchMarket(context, `catalog?page=${page}`)
        if (!Array.isArray(state.data) || state.data.length > 100 || !Number.isSafeInteger(state.total) ||
            (state.total ?? -1) < 0 || (state.total ?? 0) > 10000) throw new Error('Invalid enterprise plugin catalog.')
        rows.push(...state.data)
        if (!state.data.length || rows.length >= (state.total ?? 0)) break
      }
    } catch {
      // The installed records still come from the local controller when the directory is unavailable.
      active()
      return projectCatalog([], state, false)
    }
    active()
    return projectCatalog(rows, state, state.installReady === true)
  }

  private async confirm(context: PluginCenterContext, action: EnterprisePluginAction, plugin: EnterprisePluginCard, updating: boolean) {
    const zh = context.locale?.startsWith('zh')
    const verbs = zh
      ? { install: '安装', enable: '启用', disable: '停用', uninstall: '卸载' }
      : { install: 'Install', enable: 'Enable', disable: 'Disable', uninstall: 'Uninstall' }
    const verb = updating ? (zh ? '更新' : 'Update') : verbs[action]
    const { response, checkboxChecked } = await dialog.showMessageBox(context.owner, {
      type: 'question',
      message: zh ? `${verb}企业插件「${plugin.name}」？` : `${verb} enterprise plugin “${plugin.name}”?`,
      buttons: [zh ? '取消' : 'Cancel', verb],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      checkboxLabel: zh ? '我确认执行此操作' : 'I confirm this change',
      checkboxChecked: false
    })
    return response === 1 && checkboxChecked === true
  }
}
