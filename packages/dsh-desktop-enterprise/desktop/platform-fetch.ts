export type EnterpriseFetch = (
  input: string,
  init?: RequestInit
) => Promise<Response>

export function createEnterpriseFetch(fetchImpl: EnterpriseFetch): EnterpriseFetch {
  return async (input, init = {}) => {
    if (init.redirect !== undefined && init.redirect !== 'error') {
      throw new Error('Enterprise requests cannot follow redirects.')
    }
    return fetchImpl(input, {
      ...init,
      redirect: 'error'
    })
  }
}

export function createElectronEnterpriseFetch(netFetch: EnterpriseFetch, fallbackFetch?: EnterpriseFetch): EnterpriseFetch {
  const primary = createEnterpriseFetch(netFetch)
  if (!fallbackFetch) return primary
  const fallback = createEnterpriseFetch(fallbackFetch)
  return async (input, init = {}) => {
    try {
      return await primary(input, init)
    } catch (error) {
      if (init.signal?.aborted) throw error
      return fallback(input, init)
    }
  }
}
