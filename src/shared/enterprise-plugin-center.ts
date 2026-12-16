export const ENTERPRISE_PLUGIN_CENTER_CHANNEL = 'enterprise-chat:plugin-center'
export const WORKSPACE_PLUGIN_CATALOG_CHANGED = 'enterprise-chat:plugin-catalog-changed'

export type EnterprisePluginAction = 'install' | 'enable' | 'disable' | 'uninstall'

export interface EnterprisePluginCard {
  id: string
  name: string
  description: string
  publisher?: string
  version?: string
  installedVersion?: string
  latestVersion?: string
  updateAvailable?: boolean
  updatedAt?: string
  license?: string
  permissions?: string[]
  changelog?: string
  installed: boolean
  enabled: boolean
  status: 'available' | 'enabled' | 'disabled' | 'failed'
  canInstall: boolean
}

export interface EnterprisePluginCatalog {
  installReady: boolean
  plugins: EnterprisePluginCard[]
}
