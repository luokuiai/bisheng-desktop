import type { EnterprisePluginAction } from './enterprise-plugin-center'

// The sandbox preloads cannot load relative chunks. Keep this channel in the host preload only.
export const ENTERPRISE_MARKET_SETTINGS_CHANNEL = 'enterprise-market:change-from-settings'
export const SETTINGS_PLUGIN_CATALOG_CHANGED = 'enterprise-market:plugin-catalog-changed'

export interface EnterpriseMarketSettingsAction {
  action: EnterprisePluginAction
  id: string
  expectedAccountKey: string
  versionId?: string
}
