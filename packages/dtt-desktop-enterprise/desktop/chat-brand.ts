interface BrandWindow extends Window {
  __BRAND_CONFIG_READY__?: Promise<unknown>
  BRAND_CONFIG?: {
    brandName?: { zh?: string; en?: string }
    linsightAgentName?: { zh?: string; en?: string }
    loading?: { icon?: { url?: string } | null }
    URLLoadingIcon?: string
    loadingIcon?: string
  }
}

/**
 * Serialized by contextBridge. The web client's deferred brandEntry waits for
 * brand-runtime.js before importing i18n, which snapshots these product names.
 * Only change the in-memory presentation, never the response or its saved cache.
 */
export function applyChatBrand(): void {
  const page: BrandWindow = window
  const ready = page.__BRAND_CONFIG_READY__
  if (!ready || typeof ready.then !== 'function') return

  const apply = () => {
    const config = page.BRAND_CONFIG
    if (!config || typeof config !== 'object') return
    const name = 'TanTan-AI'
    const brandTitle = config.brandName
    // An empty custom loading URL selects the web client's theme-aware spinner.
    page.BRAND_CONFIG = {
      ...config,
      brandName: { zh: name, en: name },
      linsightAgentName: { zh: name, en: name },
      URLLoadingIcon: '',
      loadingIcon: '',
      loading: { ...config.loading, icon: null }
    }
    if (!document.title || document.title === brandTitle?.zh || document.title === brandTitle?.en) {
      document.title = name
    }
  }
  // The web entry also continues with the cached configuration on failure.
  void ready.then(apply, apply).catch(() => {
    console.warn('[enterprise-chat] brand_delivery_failed')
  })
}
