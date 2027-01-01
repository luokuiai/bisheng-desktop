import { parseDisplayProfile } from './display-profile.js'
import { createAuditFeedbackSync } from './audit-feedback.js'
import { registerCloudTools } from './cloud-tools.js'
import { changeCloudMembership } from './cloud-membership.js'
import { createCloudSessionStore } from './cloud-session-store.js'
import { applyCloudBrowse, cloudLaunch } from './cloud-browse.js'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync, writeFileSync, unlinkSync, mkdirSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { CONTENT_SAFETY_ERROR_COPY } from './error-copy.js'
import { createContentSafetyLocaleScope } from './content-safety-locale.js'
import { completionProjection } from './completion-projection.js'
import { applyEnterpriseSkills } from './work-skills.js'
import { applyWorkResources } from './work-resources.js'
import { applyEnterpriseSearchPolicy } from './search-policy.js'
import { applyWorkCapabilities } from './work-capabilities.js'
import {
  applyWorkDeliverables,
  createWorkDeliverableBrokerUpload
} from 'dtt-desktop-enterprise/work-deliverables'
import { requestImageDimensions } from '@deepseek-ai/dsh-attachment'
import { applyEnterpriseMarket } from './market.js'
import { applyEnterpriseWorkbenchMarket } from './workbench-market.js'
import { applyWorkbenchFavorites } from './workbench-favorites.js'
import { applyEnterpriseWorkbenchAccess } from './workbench-access.js'
import { applyEnterpriseWorkbenchInstall } from './workbench-install.js'
import { readScreenshotResponse } from './workbench-screenshots.js'
import { applyEnterpriseAuth, createEnterpriseAuthTransport, EnterpriseAuthError } from './enterprise-auth.js'
import { createWebEnterpriseAuth } from './web-auth.js'
import {
  API_PATHS,
  CLIENT_ID,
  accessNeedsRefresh,
  createPkceTransaction,
  parseAuthorization,
  parseConfig,
  parseModelsLenient,
  parseThirdPartyPolicy,
  parseToken,
  parseUsageLenient,
  unavailableUsage
} from './contract.js'
import { createAuditTitleSync } from './audit-title.js'
import { createUsageTelemetry, createUsageHttpSender } from './usage-telemetry.js'
import {
  isInsecurePrivateHttpOrigin,
  normalizeEnterpriseServerUrl,
  parseEnterpriseLoginDeepLink,
  resolveEnterpriseUrl
} from './deep-link.js'
import { EnterpriseLlmAdapter, pickAttributionHeaders } from './openai.js'
import { createEnterpriseProxyHandler, PROXY_ROUTE_PREFIXES } from './enterprise-proxy.js'
import { EnterpriseClient, EnterpriseHttpError } from './enterprise-client.js'

export { EnterpriseAuthError } from './enterprise-auth.js'

export const name = 'dsh-desktop-enterprise'
export const inject = ['connection', 'llm', 'loader']
export const BISHENG_PROVIDER_ROUTE = 'bisheng-enterprise'

const LOCAL_PATHS = Object.freeze({
  state: '/api/enterprise.state',
  refreshProfile: '/api/enterprise.profile.refresh',
  inspectBase: '/api/enterprise.base.inspect',
  start: '/api/enterprise.login.start',
  manual: '/api/enterprise.login.manual',
  inspectDeepLink: '/api/enterprise.deep-link.inspect',
  confirmDeepLink: '/api/enterprise.deep-link.confirm',
  refresh: '/api/enterprise.refresh',
  refreshModels: '/api/enterprise.models.refresh',
  logout: '/api/enterprise.logout',
  chatHistory: '/api/enterprise.chat.history',
  chatDelete: '/api/enterprise.chat.delete'
})

const MAX_JSON_BYTES = 64 * 1024

function disabledState(error, webSessionMode = true) {
  if (!webSessionMode) {
    return {
      connected: false,
      secureStorageAvailable: false,
      phase: 'disabled',
      revision: 0,
      models: [],
      modelsAvailable: false,
      ...(error ? { error } : {})
    }
  }
  return {
    connected: false,
    secureStorageAvailable: true,
    storageMode: 'session',
    phase: 'idle',
    revision: 0,
    models: [],
    modelsAvailable: false,
    ...(error ? { error } : {})
  }
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function allowInsecureLoopback() {
  return process.env.DSH_DESKTOP_ENTERPRISE_ALLOW_INSECURE_LOOPBACK === '1'
}

function inspectUrlOptions() {
  return {
    allowInsecureLoopback: allowInsecureLoopback(),
    allowInsecurePrivateHttp: true
  }
}

function inspectedBase(base) {
  return {
    base,
    ...(isInsecurePrivateHttpOrigin(base) ? { insecurePrivateHttp: true } : {})
  }
}

function parseBrokerOrigin(urlValue, capability) {
  if (!urlValue || !capability) return undefined
  let url
  try {
    url = new URL(urlValue)
  } catch {
    console.warn('[enterprise] broker URL is invalid')
    return undefined
  }
  if (
    url.protocol !== 'http:'
    || (url.hostname !== '127.0.0.1' && url.hostname !== '[::1]')
    || url.username
    || url.password
    || url.search
    || url.hash
  ) {
    console.warn('[enterprise] broker URL must be an HTTP loopback origin without credentials, query or hash')
    return undefined
  }
  return { origin: url.origin, capability }
}

function brokerConfig(ctx, config) {
  const injected = (typeof ctx?.get === 'function' ? ctx.get('enterpriseBroker') : ctx?.enterpriseBroker) ?? config?.broker
  if (injected && typeof injected === 'object') {
    const resolved = parseBrokerOrigin(injected.origin ?? injected.url, injected.capability)
    if (resolved) return resolved
  }
  const urlValue = process.env.DSH_DESKTOP_ENTERPRISE_BROKER_URL
  const capability = process.env.DSH_DESKTOP_ENTERPRISE_BROKER_CAPABILITY
  // Consume the owner secret before any market plugin is imported. This is not a Node sandbox.
  delete process.env.DSH_DESKTOP_ENTERPRISE_BROKER_CAPABILITY
  if (!urlValue || !capability) {
    console.warn('[enterprise] broker configuration missing', { urlConfigured: Boolean(urlValue), capabilityConfigured: Boolean(capability) })
    return undefined
  }
  return parseBrokerOrigin(urlValue, capability)
}

export function provideEnterpriseBroker(ctx, broker) {
  const resolved = parseBrokerOrigin(broker?.origin ?? broker?.url, broker?.capability)
  if (!resolved) throw new Error('Invalid enterprise broker configuration.')
  if (typeof ctx?.provide === 'function') ctx.provide('enterpriseBroker', resolved)
  return resolved
}

async function readJson(request) {
  const text = await request.text()
  if (Buffer.byteLength(text) > MAX_JSON_BYTES) throw new Error('Request body is too large.')
  if (!text) return {}
  const body = JSON.parse(text)
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new Error('Request body must be a JSON object.')
  }
  return body
}

function jsonResponse(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'cache-control': 'no-store' }
  })
}

function registerJsonRoute(connection, path, methods, handler) {
  connection.fetch.register({
    path,
    methods,
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        return jsonResponse(await handler(request))
      } catch (error) {
        const status = Number(error?.status) || (error instanceof EnterpriseHttpError ? error.status : 400)
        const errorCode = error?.errorCode || error?.code || (status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'FORBIDDEN' : 'BAD_REQUEST')
        return jsonResponse({ ok: false, error: errorMessage(error), errorCode }, status)
      }
    }
  })
}

function unavailable() {
  throw Object.assign(new Error('Enterprise login is not available yet.'), { status: 503 })
}

/** A broker transport failure is not a login failure; keep the cause and request size visible to the user. */
export function enterpriseGatewayFailure(error, requestBytes) {
  const cause = error?.cause
  const code = cause?.code ?? error?.code ?? cause?.errno ?? error?.name
  const size = Number.isFinite(requestBytes) ? `; request ${Math.round(requestBytes / 1024)} KB` : ''
  return Object.assign(
    new Error(`Enterprise model gateway request failed${code ? ` (${code})` : ''}${size}. This is a network or gateway problem, not a login problem; retry the turn or shorten the request.`),
    { status: 503, cause: error }
  )
}

async function brokerChat(broker, body, signal, attribution, connectionKey) {
  if (!broker) unavailable()
  const payload = JSON.stringify({ request: body, attribution, ...(connectionKey === undefined ? {} : { connectionKey }) })
  let response
  try {
    response = await fetch(new URL(connectionKey === undefined ? '/v1/chat' : '/v1/responses', `${broker.origin}/`), {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: {
        authorization: `Bearer ${broker.capability}`,
        'content-type': 'application/json'
      },
      body: payload
    })
  } catch (error) {
    if (signal?.aborted) throw error
    console.warn('[enterprise] broker model request failed', error)
    throw enterpriseGatewayFailure(error, Buffer.byteLength(payload))
  }
  return response
}

async function requestBrokerJson(broker, path, body, signal) {
  if (!broker) unavailable()
  let response
  try {
    response = await fetch(new URL(path, `${broker.origin}/`), {
      method: body === undefined ? 'GET' : 'POST',
      signal,
      redirect: 'error',
      headers: {
        authorization: `Bearer ${broker.capability}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' })
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
  } catch (error) {
    signal?.throwIfAborted()
    console.warn('[enterprise] broker request failed', { path, code: error?.cause?.code ?? error?.code ?? error?.name })
    unavailable()
  }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw Object.assign(new Error(typeof payload.error === 'string' ? payload.error : `Enterprise request failed (${response.status}).`), {
      status: response.status,
      ...(typeof payload.errorCode === 'string' && payload.errorCode ? { errorCode: payload.errorCode } : {})
    })
  }
  return payload
}

function enterpriseProductName() {
  return process.env.DSH_DESKTOP_PRODUCT_NAME?.trim() || 'TanTan-AI'
}

function startEphemeralLoginCallbackServer(onAccepted) {
  return new Promise((resolve) => {
    let closed = false
    const server = createServer((req, res) => {
      try {
        const port = server.address()?.port || 0
        const url = new URL(req.url, `http://127.0.0.1:${port}`)
        if (url.pathname === '/dsh/callback') {
          const authId = url.searchParams.get('auth_id') || undefined
          const state = url.searchParams.get('state') || undefined
          const identityTicket = url.searchParams.get('identity_ticket') || undefined
          const error = url.searchParams.get('error') || undefined
          res.writeHead(200, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store'
          })
          const safeName = enterpriseProductName().replace(/[&<>"']/gu, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
          res.end(`<!doctype html><html><head><meta charset="utf-8"><title>${safeName}</title></head><body><p>Sign-in complete. You may return to the application.</p><script>window.close()</script></body></html>`)
          if (!closed && onAccepted) {
            onAccepted({ authId, state, identityTicket, error })
          }
          return
        }
      } catch {}
      res.writeHead(400, { 'content-type': 'text/plain' })
      res.end('Invalid request')
    })
    server.once('error', () => resolve(null))
    server.listen(0, '127.0.0.1', () => {
      const port = server.address()?.port
      if (!port) {
        server.close()
        resolve(null)
        return
      }
      resolve({
        port,
        redirectUri: `http://127.0.0.1:${port}/dsh/callback`,
        close: () => {
          if (!closed) {
            closed = true
            server.close()
          }
        }
      })
    })
  })
}

function getSessionStorePath() {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(home, 'enterprise-session.json')
}

function saveSessionToDisk(session) {
  try {
    const filePath = getSessionStorePath()
    if (!session) {
      try { unlinkSync(filePath) } catch {}
      return
    }
    mkdirSync(join(filePath, '..'), { recursive: true })
    writeFileSync(filePath, JSON.stringify(session, null, 2), { encoding: 'utf8', mode: 0o600 })
  } catch (err) {
    console.warn('[enterprise] failed to save session to disk', err)
  }
}

function loadSessionFromDisk() {
  try {
    const filePath = getSessionStorePath()
    const content = readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(content)
    if (parsed && typeof parsed.base === 'string' && parsed.tokens?.access_token) {
      return parsed
    }
  } catch {}
  return null
}

export function apply(ctx, config) {
  if (typeof ctx.inject === 'function') ctx.inject(['loader'], applyEnterpriseSearchPolicy)
  const broker = brokerConfig(ctx, config)
  const brokerJson = (path, body, signal) => requestBrokerJson(broker, path, body, signal)
  // State is shared only while the local GET is pending. A failed read must
  // never fall back to the last account's data or capability flags.
  let stateRead
  const stateUnavailable = () => new EnterpriseHttpError('TanTan-AI state is temporarily unavailable.', { status: 503, code: 'network_error' })
  let retryAt = 0
  let backoff = 1000
  const lifetime = new AbortController()
  const brokerState = async () => {
    if (disposed) throw sessionChanged()
    if (stateRead) return stateRead
    if (Date.now() < retryAt) throw stateUnavailable()
    const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(5000)])
    stateRead = brokerJson('/v1/state', undefined, signal).then(state => {
      signal.throwIfAborted()
      if (typeof state?.connected !== 'boolean' || !Number.isSafeInteger(state.revision)) throw stateUnavailable()
      backoff = 1000
      retryAt = 0
      return state
    }).catch(error => {
      retryAt = Date.now() + backoff
      backoff = Math.min(15_000, backoff * 2)
      if (signal.aborted || error.status === 503) throw stateUnavailable()
      throw error
    }).finally(() => { stateRead = undefined })
    return stateRead
  }
  const brokerUpload = broker
    ? createWorkDeliverableBrokerUpload({ origin: broker.origin, capability: broker.capability })
    : undefined
  const connection = Reflect.get(ctx, 'connection')
  let market
  let workbenches
  let capabilityPolicy
  let fallbackPolicy = {
    allowThirdPartyPlugins: false,
    allowThirdPartyWorkbenches: false,
    connectionKey: ''
  }
  const webSessionMode = Boolean(
    config !== undefined ||
    process.env.DSH_HOME ||
    process.env.DSH_WEB_RUNTIME ||
    process.env.DSH_ENTERPRISE_SESSION_PATH ||
    process.env.BISHENG_SERVER_URL
  )
  let sessionAuth = broker || !webSessionMode ? null : loadSessionFromDisk()
  let sessionPending = null
  let account = sessionAuth && !broker
    ? {
        connected: true,
        secureStorageAvailable: true,
        storageMode: 'session',
        phase: 'connected',
        connectionKey: randomUUID(),
        revision: 1,
        base: sessionAuth.base,
        user: sessionAuth.user,
        tenant: sessionAuth.tenant,
        models: [],
        modelsAvailable: false,
        usage: unavailableUsage(),
        desktopVersion: process.env.DSH_DESKTOP_VERSION || '1.0.1'
      }
    : disabledState(undefined, webSessionMode)
  let workSkills
  let workResources
  let workCapabilities
  let workDeliverables
  let ingestLlmState = () => undefined
  let usageTelemetry
  let refreshUsageConnection = () => undefined
  const ingestEnterpriseState = (state) => {
    ingestLlmState(state)
    usageTelemetry?.ingest(state)
    refreshUsageConnection(state)
  }

  const fetchSessionData = async (base, accessToken, current) => {
    const read = async path => {
      if (disposed || !current()) throw sessionChanged()
      const response = await fetch(`${base}${path}`, {
        signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(12_000)]), redirect: 'error',
        headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' }
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw new EnterpriseHttpError('TanTan-AI request failed.', { status: response.status })
      }
      return response.json()
    }
    // Quota discovery must not discard a separately verified model grant.
    const [catalog, quota] = await Promise.allSettled([
      read(API_PATHS.models).catch(async error => {
        if (error.name !== 'TimeoutError' && !(error instanceof TypeError) && ![408, 504].includes(error.status)) throw error
        await delay(300, undefined, { signal: lifetime.signal })
        return read(API_PATHS.models)
      }),
      read(API_PATHS.usage)
    ])
    const denied = catalog.status === 'rejected' && [401, 403].includes(catalog.reason?.status)
    const errorCode = catalog.status === 'fulfilled' ? undefined : denied ? 'model_not_allowed' : 'network_error'
    return {
      models: catalog.status === 'fulfilled' ? parseModelsLenient(catalog.value) : [],
      usage: quota.status === 'fulfilled' ? parseUsageLenient(quota.value) : unavailableUsage(),
      phase: errorCode === 'network_error' ? 'degraded' : 'connected',
      errorCode
    }
  }

  let disposed = false
  let tokenRefreshPromise = null
  let tokenRefreshKey
  const sessionChanged = () => new EnterpriseAuthError('session_changed', 'Enterprise account changed.', 409)
  const refreshSessionTokens = async () => {
    if (!sessionAuth?.tokens?.refresh_token || !sessionAuth?.base) return
    const previous = sessionAuth
    const connectionKey = account.connectionKey
    const assertCurrent = () => {
      if (disposed || sessionAuth !== previous || account.connectionKey !== connectionKey) throw sessionChanged()
    }
    const sameIdentity = value => value?.base === previous.base &&
      previous.user?.id && value.user?.id === previous.user.id &&
      previous.tenant?.id && value.tenant?.id === previous.tenant.id &&
      previous.tokens?.session_id && value.tokens?.session_id === previous.tokens.session_id
    if (tokenRefreshPromise && tokenRefreshKey === connectionKey) return tokenRefreshPromise
    tokenRefreshKey = connectionKey
    const pending = (async () => {
      try {
        const disk = loadSessionFromDisk()
        assertCurrent()
        if (sameIdentity(disk) && disk?.tokens?.refresh_token && disk.tokens.refresh_token !== previous.tokens.refresh_token && !accessNeedsRefresh(disk.tokens)) {
          sessionAuth = disk
          return
        }
        const res = await fetch(`${previous.base}${API_PATHS.token}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({
            grant_type: 'refresh_token',
            refresh_token: previous.tokens.refresh_token
          })
        })
        assertCurrent()
        if (!res.ok) {
          const payload = await res.json().catch(() => ({}))
          assertCurrent()
          console.warn('[enterprise] token refresh failed', { status: res.status })
          const reloaded = loadSessionFromDisk()
          if (sameIdentity(reloaded) && reloaded?.tokens?.refresh_token && reloaded.tokens.refresh_token !== previous.tokens.refresh_token && !accessNeedsRefresh(reloaded.tokens)) {
            sessionAuth = reloaded
            return
          }
          if (res.status === 400 || res.status === 401 || res.status === 403) {
            account = {
              ...account,
              connected: false,
              phase: 'reauthRequired',
              error: payload.error?.message || `Token refresh failed (${res.status}).`
            }
            webAuth?.invalidate()
            ingestEnterpriseState(account)
          }
          const credentialRejected = res.status === 400 || res.status === 401 || res.status === 403
          throw new EnterpriseAuthError(credentialRejected ? 'authorization_denied' : 'request_failed', 'Enterprise session refresh failed.', res.status)
        }
        const newTokens = parseToken(await res.json(), previous.base)
        assertCurrent()
        if (newTokens.user.id !== previous.user?.id || newTokens.tenant.id !== previous.tenant?.id) {
          webAuth?.invalidate()
          account = { ...account, connected: false, phase: 'reauthRequired' }
          ingestEnterpriseState(account)
          throw sessionChanged()
        }
        sessionAuth = {
          ...sessionAuth,
          tokens: newTokens,
          user: newTokens.user,
          tenant: newTokens.tenant
        }
        saveSessionToDisk(sessionAuth)
      } catch (err) {
        if (err instanceof EnterpriseAuthError) throw err
        console.warn('[enterprise] token refresh error', err)
        throw new EnterpriseAuthError('request_failed', 'Enterprise session refresh failed.', 503)
      }
    })()
    tokenRefreshPromise = pending
    try { return await pending } finally {
      if (tokenRefreshPromise === pending) tokenRefreshPromise = null
    }
  }

  const ensureValidSessionAuth = async () => {
    if (!sessionAuth || disposed) return null
    const connectionKey = account.connectionKey
    const expiresAt = sessionAuth.tokens.session_expires_at
    if (expiresAt !== undefined && !(Date.parse(expiresAt) > Date.now())) {
      webAuth?.invalidate()
      account = { ...account, connected: false, phase: 'reauthRequired' }
      ingestEnterpriseState(account)
      throw new EnterpriseAuthError('not_connected', 'Enterprise session expired.', 401)
    }
    if (accessNeedsRefresh(sessionAuth.tokens)) {
      await refreshSessionTokens()
    }
    if (disposed || !account.connected || account.connectionKey !== connectionKey) throw sessionChanged()
    return sessionAuth
  }

  const refreshWebSession = async (failedToken, connectionKey) => {
    if (disposed || !account.connected || account.connectionKey !== connectionKey || !sessionAuth) throw sessionChanged()
    if (sessionAuth.tokens?.access_token === failedToken) await refreshSessionTokens()
    if (disposed || !account.connected || account.connectionKey !== connectionKey || !sessionAuth) throw sessionChanged()
    if (!sessionAuth.tokens?.access_token || sessionAuth.tokens.access_token === failedToken) throw new EnterpriseAuthError('authorization_denied', 'Enterprise session refresh failed.', 401)
    return sessionAuth
  }
  const webAuth = broker ? null : createWebEnterpriseAuth({ getAccount: () => account, getSessionAuth: ensureValidSessionAuth, refreshSession: refreshWebSession })
  ctx.effect(() => () => { disposed = true; lifetime.abort(); webAuth?.invalidate() }, 'dsh-desktop-enterprise: Web authorization')

  const enterpriseClient = new EnterpriseClient({
    getSessionAuth: ensureValidSessionAuth,
    refreshSessionTokens,
    refreshAfter401: token => refreshWebSession(token, account.connectionKey),
    getBroker: () => broker
  })

  let refreshPromise = null
  const refreshSessionState = async () => {
    if (!sessionAuth) return account
    if (refreshPromise) return refreshPromise
    refreshPromise = (async () => {
      try {
        const key = account.connectionKey
        const auth = await ensureValidSessionAuth()
        if (!auth) throw sessionChanged()
        const current = () => sessionAuth === auth && account.connected && account.connectionKey === key
        const catalog = await fetchSessionData(auth.base, auth.tokens.access_token, current)
        if (disposed || !current()) throw sessionChanged()
        account = {
          ...account,
          ...catalog,
          modelsAvailable: catalog.models.length > 0,
          revision: (account.revision || 0) + 1
        }
        ingestEnterpriseState(account)
        return account
      } finally {
        refreshPromise = null
      }
    })()
    return refreshPromise
  }

  const thirdPartyFlags = () => {
    if (capabilityPolicy) {
      const snap = capabilityPolicy.snapshot()
      const connected = account.connected === true && snap?.connected === true && snap?.connectionKey === account.connectionKey
      return {
        allowThirdPartyPlugins: connected && snap.allowThirdPartyPlugins === true,
        allowThirdPartyWorkbenches: connected && snap.allowThirdPartyWorkbenches === true
      }
    }
    const connected = account.connected === true && fallbackPolicy.connectionKey === account.connectionKey
    return {
      allowThirdPartyPlugins: connected && fallbackPolicy.allowThirdPartyPlugins === true,
      allowThirdPartyWorkbenches: connected && fallbackPolicy.allowThirdPartyWorkbenches === true
    }
  }
  let accountUpdate = Promise.resolve()
  const applyAccountState = (state) => {
    const update = accountUpdate.then(async () => {
      if (typeof state?.connected !== 'boolean' || !Number.isSafeInteger(state.revision)) throw stateUnavailable()
      if (disposed || state.revision < account.revision) throw sessionChanged()
      const identityChanged = account.connectionKey !== state.connectionKey
      const signedOut = !state.connected && account.connected
      const restore = state.connected && (identityChanged || !account.connected)
      if (identityChanged || signedOut) {
        webAuth?.invalidate()
        fallbackPolicy = { allowThirdPartyPlugins: false, allowThirdPartyWorkbenches: false, connectionKey: '' }
        await market?.stop()
        await workbenches?.stop()
        capabilityPolicy?.reset()
        workResources?.clear()
        workSkills?.clear()
        workCapabilities?.clear()
        workDeliverables?.clear()
      }
      if (disposed) throw sessionChanged()
      account = state
      ingestEnterpriseState(state)
      if (restore) market?.restore?.()
      return state
    })
    accountUpdate = update.catch(error => {
      ctx.logger?.warn?.('Enterprise account update failed: %s', error.message)
    })
    return update
  }
  let pendingAccountRead
  const readBrokerState = async () => {
    if (!broker) return readAccount()
    if (!pendingAccountRead) {
      pendingAccountRead = readAccount().finally(() => { pendingAccountRead = undefined })
    }
    return pendingAccountRead
  }
  const readAccount = async () => {
    // An empty or denied catalog is a valid result. State polling must not
    // trigger another platform request on every read.
    if (!broker && sessionAuth && refreshPromise) await refreshPromise.catch(() => undefined)
    const state = broker ? await applyAccountState(await brokerState()) : account
    if (state.connected) void workCapabilities?.sync?.()?.catch(error => console.warn('[enterprise] tool catalog warmup failed', error))
    if (!state.connected) {
      capabilityPolicy?.reset()
      fallbackPolicy = { allowThirdPartyPlugins: false, allowThirdPartyWorkbenches: false, connectionKey: '' }
    } else if (capabilityPolicy) {
      void capabilityPolicy.refresh(state.connectionKey).catch(() => undefined)
    } else if (!broker && fallbackPolicy.connectionKey !== state.connectionKey) {
      await refreshFallbackPolicy(state.connectionKey)
    }
    if (!broker) ingestEnterpriseState(state)
    if (disposed || state.connectionKey !== account.connectionKey || state.connected !== account.connected) throw sessionChanged()
    return { ...state, ...thirdPartyFlags() }
  }
  const marketRequest = async (path, body, binary = false, screenshot = null) => {
    if (!broker) {
      if (!sessionAuth) unavailable()
      const auth = await ensureValidSessionAuth()
      if (!auth?.tokens?.access_token || !auth?.base) unavailable()
      const makeRequest = async (token) => {
        const url = resolveEnterpriseUrl(path, auth.base)
        return fetch(url, {
          method: body === undefined ? 'GET' : 'POST',
          ...(screenshot ? { signal: screenshot.signal, redirect: 'error', cache: 'no-store' } : {}),
          headers: {
            authorization: `Bearer ${token}`,
            ...(body === undefined ? {} : { 'content-type': 'application/json' })
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) })
        })
      }
      let response = await makeRequest(auth.tokens.access_token)
      if (response.status === 401) {
        await refreshSessionTokens()
        if (sessionAuth?.tokens?.access_token) {
          response = await makeRequest(sessionAuth.tokens.access_token)
        }
      }
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        const failure = new Error(payload.error || `Enterprise market request failed (${response.status}).`)
        if (typeof payload.errorCode === 'string' && payload.errorCode) failure.code = payload.errorCode
        throw failure
      }
      if (screenshot) return readScreenshotResponse(response, screenshot.signal, screenshot.image)
      if (binary) return Buffer.from(await response.arrayBuffer())
      const data = await response.json()
      if (data && (data.status_code === 401 || data.status_code === 403)) {
        await refreshSessionTokens()
        if (sessionAuth?.tokens?.access_token && sessionAuth.tokens.access_token !== auth.tokens.access_token) {
          const retry = await makeRequest(sessionAuth.tokens.access_token)
          if (retry.ok) {
            const retryData = await retry.json()
            if (retryData?.status_code !== 401 && retryData?.status_code !== 403) return retryData
          }
        }
        const failure = new Error(data.status_message || 'Invalid enterprise credential')
        failure.status = data.status_code
        throw failure
      }
      return data
    }
    const response = await fetch(new URL('/v1/market', broker.origin), {
      method: 'POST', redirect: 'error',
      ...(screenshot ? { signal: screenshot.signal, cache: 'no-store' } : {}),
      headers: { authorization: `Bearer ${broker.capability}`, 'content-type': 'application/json' },
      body: JSON.stringify({ path, connectionKey: account.connectionKey, ...(body === undefined ? {} : { body }) })
    })
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}))
      const failure = new Error(payload.error || `Enterprise market request failed (${response.status}).`)
      if (typeof payload.errorCode === 'string' && payload.errorCode) failure.code = payload.errorCode
      throw failure
    }
    if (screenshot) return readScreenshotResponse(response, screenshot.signal, screenshot.image)
    return binary ? Buffer.from(await response.arrayBuffer()) : response.json()
  }
  let fallbackRefreshPromise = null
  const refreshFallbackPolicy = async (connectionKey) => {
    if (!connectionKey || account.connectionKey !== connectionKey) return
    if (fallbackRefreshPromise) return fallbackRefreshPromise
    fallbackRefreshPromise = (async () => {
      try {
        const envelope = await marketRequest('/api/v1/dsh/market/capabilities')
        if (account.connectionKey !== connectionKey) return
        const parsed = envelope?.status_code === 200
          ? parseThirdPartyPolicy(envelope.data)
          : parseThirdPartyPolicy(undefined)
        fallbackPolicy = {
          allowThirdPartyPlugins: parsed.allowThirdPartyPlugins === true,
          allowThirdPartyWorkbenches: parsed.allowThirdPartyWorkbenches === true,
          connectionKey
        }
      } catch {
        if (account.connectionKey !== connectionKey) return
        fallbackPolicy = {
          allowThirdPartyPlugins: false,
          allowThirdPartyWorkbenches: false,
          connectionKey
        }
      } finally {
        fallbackRefreshPromise = null
      }
    })()
    return fallbackRefreshPromise
  }
  if (typeof ctx.inject === 'function') ctx.inject(['sessionProjections'], scoped => {
    scoped.sessionProjections?.register(completionProjection)
  })
  if (typeof ctx.inject === 'function') ctx.inject(['tools', 'sessions', 'systemPrompt'], scoped => { workResources = applyWorkResources(scoped, {
    state: () => account, refreshState: readBrokerState,
    request: (body, signal) => enterpriseClient.handleWorkResources(body, signal)
  }) })
  if (typeof ctx.inject === 'function') ctx.inject(['skills'], scoped => { workSkills = applyEnterpriseSkills(scoped, {
    resolveToolName: id => workCapabilities?.resolveToolName(id),
    state: () => account, refreshState: readBrokerState,
    request: (body, signal) => enterpriseClient.handleWorkSkills(body, signal)
  }) })
  if (typeof ctx.inject === 'function') ctx.inject(['tools', 'sessions'], scoped => {
    workCapabilities = applyWorkCapabilities(scoped, {
      state: () => account, refreshState: readBrokerState,
      request: (body, signal) => enterpriseClient.handleWorkCapabilities(body, signal),
      workToolApproval: config?.workToolApproval === 'auto_once' ? 'auto_once' : 'ask'
    })
  })
  if (typeof ctx.inject === 'function') ctx.inject([
    'connection',
    'tools',
    'sessions',
    'agents',
    'sessionQuery',
    'sessionProjections',
    'workspaceFiles',
    'systemPrompt'
  ], scoped => {
    workDeliverables = applyWorkDeliverables(scoped, {
      state: () => account,
      refreshState: readBrokerState,
      brokerJson,
      brokerUpload
    })
  })
  const verifyWorkbenchArtifact = async (input) => {
    if (broker) {
      const response = await fetch(new URL('/v1/workbench/verify', broker.origin), {
        method: 'POST', redirect: 'error',
        headers: { authorization: `Bearer ${broker.capability}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ...input, connectionKey: account.connectionKey })
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw Object.assign(new Error(payload.error || `Enterprise workbench verification failed (${response.status}).`), { status: response.status })
      }
      return payload
    }
    if (!sessionAuth) unavailable()
    const auth = await ensureValidSessionAuth()
    if (!auth?.tokens?.access_token || !auth?.base) unavailable()
    const path = `/api/v1/dsh/market/workbenches/${input.id}/versions/${input.versionId}/artifact`
    const res = await fetch(resolveEnterpriseUrl(path, auth.base), {
      headers: { authorization: `Bearer ${auth.tokens.access_token}` }
    })
    if (!res.ok) {
      return { ok: false, stage: 'download', error: `Failed to download artifact (${res.status}).` }
    }
    const buf = Buffer.from(await res.arrayBuffer())
    if (typeof input.sizeBytes === 'number' && buf.length !== input.sizeBytes) {
      return { ok: false, stage: 'size', error: 'Artifact size mismatch.' }
    }
    if (typeof input.sha256 === 'string') {
      const hash = createHash('sha256').update(buf).digest('hex')
      if (hash !== input.sha256) {
        return { ok: false, stage: 'sha256', error: 'Artifact checksum mismatch.' }
      }
    }
    return { ok: true }
  }
  const materializeWorkbenchArtifact = async (input) => {
    if (broker) {
      const response = await fetch(new URL('/v1/workbench/materialize', broker.origin), {
        method: 'POST', redirect: 'error',
        headers: { authorization: `Bearer ${broker.capability}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ...input, connectionKey: account.connectionKey })
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw Object.assign(new Error(payload.error || `Enterprise workbench installation failed (${response.status}).`), { status: response.status })
      }
      return payload
    }
    if (!sessionAuth) unavailable()
    const auth = await ensureValidSessionAuth()
    if (!auth?.tokens?.access_token || !auth?.base) unavailable()
    const path = `/api/v1/dsh/market/workbenches/${input.id}/versions/${input.versionId}/artifact`
    const res = await fetch(resolveEnterpriseUrl(path, auth.base), {
      headers: { authorization: `Bearer ${auth.tokens.access_token}` }
    })
    if (!res.ok) {
      throw new Error(`Failed to download artifact (${res.status}).`)
    }
    const buf = Buffer.from(await res.arrayBuffer())
    if (typeof input.sha256 === 'string') {
      const hash = createHash('sha256').update(buf).digest('hex')
      if (hash !== input.sha256) {
        throw new Error('Artifact checksum mismatch.')
      }
    }
    const tmpDir = await mkdtemp(join(tmpdir(), 'dsh-wb-'))
    const artifactPath = join(tmpDir, 'package.tgz')
    await writeFile(artifactPath, buf)
    const ticket = randomUUID()
    return { ok: true, path: artifactPath, ticket, connectionKey: account.connectionKey }
  }
  const releaseWorkbenchArtifact = async (ticket, connectionKey) => {
    if (!broker || typeof ticket !== 'string' || typeof connectionKey !== 'string') return
    await fetch(new URL('/v1/workbench/release', broker.origin), {
      method: 'POST', redirect: 'error',
      headers: { authorization: `Bearer ${broker.capability}`, 'content-type': 'application/json' },
      body: JSON.stringify({ connectionKey, ticket })
    }).catch(() => undefined)
  }
  applyEnterpriseAuth(ctx)
  const grants = new WeakMap()
  const auth = webAuth ?? {
    async grant(identity) {
      const value = await brokerJson('/v1/auth/grant', identity)
      if (typeof value.capability !== 'string' || !value.capability) throw new Error('Invalid enterprise grant.')
      const transport = createEnterpriseAuthTransport(broker.origin, value.capability)
      grants.set(transport, value.capability)
      return transport
    },
    async revoke(transport) {
      const capability = grants.get(transport)
      if (capability) {
        await brokerJson('/v1/auth/revoke', { capability })
        grants.delete(transport)
      }
    }
  }
  const accountController = {
    state: () => account,
    refreshState: readBrokerState,
    refreshProfile: readBrokerState,
    marketRequest,
    verifyWorkbenchArtifact,
    materializeWorkbenchArtifact,
    workbenchScreenshotRequest: (path, signal, image) => marketRequest(path, undefined, true, { signal, image }),
    releaseWorkbenchArtifact
  }
  market = applyEnterpriseMarket(ctx, accountController, {
    auth,
    authorizationAvailable: Boolean(broker || sessionAuth || process.env.DSH_WEB_RUNTIME === '1')
  })
  for (const [name, type] of [['work-ui-client.js', 'text/javascript'], ['welcome-cases-client.js', 'text/javascript'], ['welcome-cases.json', 'application/json']]) {
    connection.fetch.register({ path: `/api/enterprise.workbenches/${name}`, methods: ['GET'], requestBody: 'buffered', fetch: () => new Response(readFileSync(new URL(`./${name}`, import.meta.url)), { headers: { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-cache' } }) })
  }
  connection.fetch.register({ path: '/api/enterprise.workbenches/cloud-collection-client.js', methods: ['GET'], requestBody: 'buffered', fetch: () => new Response(readFileSync(new URL('./cloud-collection-client.js', import.meta.url)), { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' } }) })
  connection.fetch.register({ path: '/api/enterprise.workbenches/workbench-card-client.js', methods: ['GET'], requestBody: 'buffered', fetch: () => new Response(readFileSync(new URL('./workbench-card-client.js', import.meta.url)), { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' } }) })
  connection.fetch.register({ path: '/api/enterprise.workbenches/workbench-counts-client.js', methods: ['GET'], requestBody: 'buffered', fetch: () => new Response(readFileSync(new URL('./workbench-counts-client.js', import.meta.url)), { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' } }) })
  connection.fetch.register({ path: '/api/enterprise.workbenches/client.js', methods: ['GET'], requestBody: 'buffered', fetch: () => new Response(readFileSync(new URL('./workbench-collection-client.js', import.meta.url)), { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' } }) })
  const cloudSessions = createCloudSessionStore(join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'enterprise'), () => {
    if (!account.connected || !account.connectionKey) throw new Error('Enterprise login required.')
    return account.base && account.tenant?.id && account.user?.id ? JSON.stringify([account.base, account.tenant.id, account.user.id]) : account.connectionKey
  }, process.env.DSH_ENTERPRISE_LEGACY_CLOUD_PROJECTS)
  const browseCloud = async (input, identity) => {
    if (broker) return brokerJson('/v1/cloud', input)
    const path = input.operation === 'list' ? `/api/v1/dsh/apps${input.cursor ? '?cursor=' + encodeURIComponent(input.cursor) : ''}` : `/api/v1/dsh/apps/${input.appId}/launch`
    const value = await enterpriseClient.requestJson(path, { method: input.operation === 'launch' ? 'POST' : 'GET' })
    if (value?.status_code !== 200 || !value.data) throw new Error(value?.status_message || 'Cloud workbench request failed.')
    return input.operation === 'launch' ? cloudLaunch(value.data, identity.base, input.appId, identity.connectionKey) : { ...value.data, connectionKey: identity.connectionKey }
  }
  applyCloudBrowse(ctx, accountController, async (input, identity) => {
    if (input.operation === 'state') return { state: (await cloudSessions.read()).state, connectionKey: identity.connectionKey }
    if (['list', 'launch'].includes(input.operation)) return browseCloud(input, identity)
    const saved = await changeCloudMembership(cloudSessions, input, async appId => {
      const seen = new Set()
      let cursor
      for (let page = 0; page < 100; page++) {
        const catalog = await browseCloud({ operation: 'list', ...(cursor ? { cursor } : {}) }, identity)
        if (catalog.connectionKey !== identity.connectionKey || account.connectionKey !== identity.connectionKey) throw new Error('Enterprise account changed.')
        if (!Array.isArray(catalog.items)) throw new Error('Invalid cloud catalog.')
        const item = catalog.items.find(value => value.id === appId)
        if (item) return item
        cursor = catalog.next_cursor
        if (!cursor) return undefined
        if (!/^[a-f0-9]{32}$/.test(cursor) || seen.has(cursor)) throw new Error('Invalid cloud catalog cursor.')
        seen.add(cursor)
      }
      throw new Error('Cloud catalog page limit exceeded.')
    }, () => account.connected ? account.connectionKey : '')
    return { state: saved.state, connectionKey: identity.connectionKey }
  })
  applyWorkbenchFavorites(ctx, accountController, join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'desktop-workbenches'))
  if (broker && typeof ctx.provide === 'function' && typeof ctx.inject === 'function') {
    ctx.provide('desktopCloud', { request: input => brokerJson('/v1/cloud', input) })
    registerCloudTools(ctx, cloudSessions)
  }
  workbenches = applyEnterpriseWorkbenchMarket(ctx, accountController)
  const workbenchAccess = applyEnterpriseWorkbenchAccess(ctx, { root: join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'desktop-workbenches'), account: accountController, market: workbenches })
  applyEnterpriseWorkbenchInstall(ctx)
  if (typeof ctx.provide === 'function') {
    ctx.provide('enterpriseWorkbenchPackages', {
      record: install => workbenchAccess.record(install),
      async open(id) {
        const opened = await workbenches.packageForInstall(id)
        return {
          path: opened.path,
          packageName: opened.packageName,
          version: opened.version,
          release: () => releaseWorkbenchArtifact(opened.ticket, opened.connectionKey)
        }
      }
    })
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['enterpriseCapabilityPolicy'], (scoped) => {
      capabilityPolicy = scoped.enterpriseCapabilityPolicy
      const disposeResolver = capabilityPolicy.registerResolver(async () => {
        const connectionKey = account.connectionKey
        if (!account.connected || !connectionKey) return { connected: false, connectionKey, authoritative: true }
        try {
          const envelope = await marketRequest('/api/v1/dsh/market/capabilities')
          if (account.connectionKey !== connectionKey) return { stale: true, connectionKey }
          const parsed = envelope?.status_code === 200
            ? parseThirdPartyPolicy(envelope.data)
            : parseThirdPartyPolicy(undefined)
          return { connected: true, connectionKey, authoritative: true, ...parsed }
        } catch {
          if (account.connectionKey !== connectionKey) return { stale: true, connectionKey }
          return { connected: true, connectionKey, authoritative: true, ...parseThirdPartyPolicy(undefined) }
        }
      })
      if (account.connected) void capabilityPolicy.refresh(account.connectionKey).catch(() => undefined)
      return () => {
        disposeResolver()
        capabilityPolicy = undefined
      }
    })
  }
  // History and display metadata are scoped to one Web login. Share only
  // concurrent reads of the same page and discard responses after logout.
  const webReads = new Map()
  const readWebMetadata = async (path) => {
    const key = account.connectionKey
    if (!key || !account.connected || !sessionAuth) throw new EnterpriseHttpError('Enterprise login required.', { status: 401 })
    const check = () => {
      if (disposed || !sessionAuth || !account.connected || account.connectionKey !== key ||
        (sessionAuth.tokens.session_expires_at && !(Date.parse(sessionAuth.tokens.session_expires_at) > Date.now()))) throw sessionChanged()
    }
    const id = JSON.stringify([key, path])
    if (webReads.has(id)) return webReads.get(id)
    const read = async () => {
      check()
      const response = await enterpriseClient.request(path, {
        headers: { accept: 'application/json' }, timeoutMs: 12_000, signal: lifetime.signal
      })
      const data = await response.json()
      check()
      if (data?.status_code !== undefined && data.status_code !== 200) {
        const status = [401, 403].includes(data.status_code) ? data.status_code : 502
        throw new EnterpriseHttpError('TanTan-AI request rejected.', { status })
      }
      return data
    }
    const pending = read().catch(async error => {
      check()
      if (error.code !== 'NETWORK_ERROR' && ![408, 504].includes(error.status) && error.name !== 'TimeoutError') throw error
      if ([401, 403].includes(error.status)) throw error
      await delay(300, undefined, { signal: lifetime.signal })
      return read()
    }).finally(() => webReads.delete(id))
    webReads.set(id, pending)
    return pending
  }
  registerJsonRoute(connection, LOCAL_PATHS.state, ['GET'], async () => readBrokerState())
  registerJsonRoute(connection, LOCAL_PATHS.refreshProfile, ['POST'], async request => {
    const body = await readJson(request)
    if (!body || !['account', 'foreground', 'image'].includes(body.reason) || Object.keys(body).some(key => key !== 'reason')) {
      throw Object.assign(new Error('Invalid profile refresh reason.'), { status: 400 })
    }
    if (broker) {
      const state = await applyAccountState(await brokerJson('/v1/profile/refresh', { reason: body.reason }))
      return { ...state, ...thirdPartyFlags() }
    }
    if (account.connected) {
      const before = account
      const profile = await readWebMetadata('/api/v1/dsh/profile')
      const user = parseDisplayProfile(profile, before.base, before.user.id, before.tenant.id)
      if (!account.connected || account.connectionKey !== before.connectionKey) throw Object.assign(new Error('Enterprise account changed.'), { status: 409 })
      account = { ...account, user, revision: (account.revision || 0) + 1 }
    }
    return readBrokerState()
  })
  registerJsonRoute(connection, LOCAL_PATHS.inspectBase, ['POST'], async (request) => {
    const body = await readJson(request)
    const state = broker && await brokerState()
    return inspectedBase(state?.configuredBase ?? normalizeEnterpriseServerUrl(String(body?.base ?? ''), inspectUrlOptions()))
  })

  const completeSessionLoginWithTicket = async (ticket) => {
    if (!ticket) throw Object.assign(new Error('A one-time login code is required.'), { status: 400 })
    if (!sessionPending || Date.now() > sessionPending.expiresAt) {
      throw Object.assign(new Error('No enterprise login is waiting for a code.'), { status: 409 })
    }
    const pending = sessionPending
    const tokenRes = await fetch(`${pending.base}${API_PATHS.token}`, {
      method: 'POST', redirect: 'error',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        grant_type: 'identity_ticket',
        identity_ticket: ticket,
        auth_id: sessionPending.authId,
        code_verifier: sessionPending.codeVerifier
      })
    })
    if (!tokenRes.ok) {
      const payload = await tokenRes.json().catch(() => ({}))
      const errorMsg = payload.error || payload.status_message || `Login verification failed (${tokenRes.status}).`
      console.warn('[enterprise] token exchange failed', { status: tokenRes.status })
      throw Object.assign(new Error(errorMsg), { status: tokenRes.status })
    }
    const tokens = parseToken(await tokenRes.json(), pending.base)
    const catalog = await fetchSessionData(pending.base, tokens.access_token, () => sessionPending === pending)
    if (disposed || sessionPending !== pending) throw sessionChanged()
    sessionAuth = {
      base: pending.base,
      tokens,
      user: tokens.user,
      tenant: tokens.tenant
    }
    saveSessionToDisk(sessionAuth)
    sessionPending.callbackServer?.close?.()
    sessionPending = null
    const state = {
      connected: true,
      secureStorageAvailable: true,
      storageMode: 'session',
      ...catalog,
      connectionKey: randomUUID(),
      revision: (account.revision || 0) + 1,
      base: sessionAuth.base,
      user: tokens.user,
      tenant: tokens.tenant,
      modelsAvailable: catalog.models.length > 0,
      desktopVersion: process.env.DSH_DESKTOP_VERSION || '1.0.1',
      ...(account.navigation ? { navigation: account.navigation } : {})
    }
    if (account.connectionKey !== state.connectionKey) {
      webAuth?.invalidate()
      await market?.stop()
      await workbenches?.stop()
      capabilityPolicy?.reset()
      fallbackPolicy = { allowThirdPartyPlugins: false, allowThirdPartyWorkbenches: false, connectionKey: '' }
    }
    if ((!state.connected && account.connected) || account.connectionKey !== state.connectionKey) {
      workResources?.clear(); workSkills?.clear(); workCapabilities?.clear(); workDeliverables?.clear()
    }
    account = state
    ingestEnterpriseState(state)
    if (state.connected) {
      if (capabilityPolicy) await capabilityPolicy.refresh(state.connectionKey).catch(() => undefined)
      else await refreshFallbackPolicy(state.connectionKey)
    }
    return { ...state, ...thirdPartyFlags() }
  }

  const startSessionLogin = async (base) => {
    const configRes = await fetch(`${base}${API_PATHS.config}`, {
      headers: { accept: 'application/json' }
    })
    if (!configRes.ok) {
      throw Object.assign(new Error(`Failed to connect to enterprise platform (${configRes.status}).`), { status: configRes.status })
    }
    const config = parseConfig(await configRes.json())
    if (!config.enabled) throw Object.assign(new Error('Enterprise login is disabled on this platform.'), { status: 503 })

    sessionPending?.callbackServer?.close?.()
    const pkce = createPkceTransaction()
    let callbackServer = null
    try {
      callbackServer = await startEphemeralLoginCallbackServer(async ({ authId, state, identityTicket }) => {
        if (identityTicket && sessionPending && sessionPending.authId === authId && sessionPending.state === state) {
          try {
            await completeSessionLoginWithTicket(identityTicket)
          } catch (err) {
            console.warn('[enterprise] automatic callback ticket exchange failed', err)
          }
        }
      })
    } catch (err) {
      console.warn('[enterprise] failed to start ephemeral callback server', err)
    }

    const redirectUri = callbackServer?.redirectUri || 'http://127.0.0.1:49152/dsh/callback'
    const authRes = await fetch(`${base}${API_PATHS.authorizations}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        client_id: CLIENT_ID,
        redirect_uri: redirectUri,
        code_challenge: pkce.codeChallenge,
        code_challenge_method: 'S256',
        state: pkce.state,
        device_name: enterpriseProductName()
      })
    })
    if (!authRes.ok) {
      callbackServer?.close?.()
      const errorText = await authRes.text().catch(() => '')
      console.warn('[enterprise] authorization request failed', {
        status: authRes.status,
        url: `${base}${API_PATHS.authorizations}`,
        body: errorText
      })
      throw Object.assign(new Error(`Enterprise authorization failed (${authRes.status}).`), { status: authRes.status })
    }
    const authData = parseAuthorization(await authRes.json(), base)
    const expiresAt = Date.now() + authData.expires_in * 1000
    sessionPending = {
      base,
      codeVerifier: pkce.codeVerifier,
      state: pkce.state,
      authId: authData.auth_id,
      expiresAt,
      callbackServer
    }
    account = {
      ...account,
      base: account.connected ? account.base : base,
      phase: 'authorizing',
      revision: (account.revision || 0) + 1,
      loginExpiresAt: expiresAt
    }
    ingestEnterpriseState(account)
    return {
      authorizationUrl: authData.authorize_url,
      expiresIn: authData.expires_in,
      base
    }
  }

  registerJsonRoute(connection, LOCAL_PATHS.start, ['POST'], async (request) => {
    const body = await readJson(request)
    if (!broker && !webSessionMode) unavailable()
    const base = normalizeEnterpriseServerUrl(String(body?.base ?? ''), inspectUrlOptions())
    if (broker) {
      return brokerJson('/v1/login/start', {
        base,
        ...(body?.confirmInsecurePrivateHttp === true ? { confirmInsecurePrivateHttp: true } : {})
      })
    }
    return startSessionLogin(base)
  })
  registerJsonRoute(connection, LOCAL_PATHS.manual, ['POST'], async (request) => {
    const body = await readJson(request)
    if (!broker && !webSessionMode) unavailable()
    const ticket = String(body?.identityTicket ?? '').trim()
    if (broker) {
      const state = await applyAccountState(await brokerJson('/v1/login/manual', { identityTicket: ticket }))
      if (state.connected) {
        if (capabilityPolicy) await capabilityPolicy.refresh(state.connectionKey).catch(() => undefined)
        else await refreshFallbackPolicy(state.connectionKey)
      }
      return { ...state, ...thirdPartyFlags() }
    }
    return completeSessionLoginWithTicket(ticket)
  })
  registerJsonRoute(connection, LOCAL_PATHS.inspectDeepLink, ['POST'], async (request) => {
    const body = await readJson(request)
    const state = broker && await brokerState()
    const parsed = parseEnterpriseLoginDeepLink(String(body?.url ?? ''), {
      ...inspectUrlOptions(),
      requiredServerUrl: state?.configuredBase
    })
    return inspectedBase(parsed.serverUrl)
  })
  registerJsonRoute(connection, LOCAL_PATHS.confirmDeepLink, ['POST'], async (request) => {
    const body = await readJson(request)
    const base = normalizeEnterpriseServerUrl(String(body?.base ?? ''), inspectUrlOptions())
    if (broker) {
      return brokerJson('/v1/login/start', {
        base,
        ...(body?.confirmInsecurePrivateHttp === true ? { confirmInsecurePrivateHttp: true } : {})
      })
    }
    return startSessionLogin(base)
  })
  registerJsonRoute(connection, LOCAL_PATHS.refreshModels, ['POST'], async (request) => {
    await readJson(request)
    if (broker) {
      const state = await applyAccountState(await brokerJson('/v1/models/refresh', {}))
      return { ...state, ...thirdPartyFlags() }
    }
    if (sessionAuth) {
      return refreshSessionState()
    }
    return account
  })
  registerJsonRoute(connection, LOCAL_PATHS.refresh, ['POST'], async (request) => {
    await readJson(request)
    if (broker) {
      const state = await applyAccountState(await brokerJson('/v1/refresh', {}))
      return { ...state, ...thirdPartyFlags() }
    }
    if (sessionAuth) {
      return refreshSessionState()
    }
    return account
  })
  registerJsonRoute(connection, LOCAL_PATHS.logout, ['POST'], async (request) => {
    await readJson(request)
    let state
    if (broker) {
      state = await applyAccountState(await brokerJson('/v1/logout', {}))
      return { ...state, allowThirdPartyPlugins: false, allowThirdPartyWorkbenches: false }
    } else {
      webAuth?.invalidate()
      sessionAuth = null
      sessionPending?.callbackServer?.close?.()
      sessionPending = null
      saveSessionToDisk(null)
      state = { ...disabledState(), revision: (account.revision || 0) + 1 }
    }
    await market?.stop()
    await workbenches?.stop()
    capabilityPolicy?.reset()
    fallbackPolicy = { allowThirdPartyPlugins: false, allowThirdPartyWorkbenches: false, connectionKey: '' }
    if ((!state.connected && account.connected) || account.connectionKey !== state.connectionKey) { workResources?.clear(); workSkills?.clear(); workCapabilities?.clear(); workDeliverables?.clear() }
    account = state
    ingestEnterpriseState(state)
    return { ...state, allowThirdPartyPlugins: false, allowThirdPartyWorkbenches: false }
  })
  registerJsonRoute(connection, LOCAL_PATHS.chatHistory, ['GET'], async (request) => {
    const url = new URL(request.url, 'http://127.0.0.1')
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1)
    if (!broker) {
      const key = account.connectionKey
      const result = await readWebMetadata(`/api/v1/chat/list?page=${page}&limit=40`)
      if (disposed || !account.connected || account.connectionKey !== key) throw sessionChanged()
      if (!Array.isArray(result?.data) || result.data.length > 40 ||
        result.data.some(row => !row || !['number', 'string'].includes(typeof row.chat_id) || !String(row.chat_id).trim())) {
        throw new EnterpriseHttpError('Invalid TanTan-AI history.', { status: 502 })
      }
      const rawItems = result.data
      const items = rawItems.map(row => ({
        id: String(row.chat_id || ''),
        title: String(row.name || row.flow_name || '').slice(0, 500),
        updatedAt: String(row.update_time || row.create_time || '').slice(0, 50)
      })).filter(item => Boolean(item.id))
      return {
        epoch: account.revision || 1,
        items,
        hasMore: rawItems.length === 40
      }
    }
    throw new EnterpriseHttpError('Use the desktop chat history service.', { status: 501 })
  })
  registerJsonRoute(connection, LOCAL_PATHS.chatDelete, ['POST'], async (request) => {
    const body = await readJson(request)
    const id = String(body?.id || '').trim()
    if (!id) throw Object.assign(new Error('Chat id required.'), { status: 400 })
    if (!broker) {
      await enterpriseClient.requestJson(`/api/v1/chat/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      })
      return { epoch: body?.epoch ?? (account.revision || 1) }
    }
    return { epoch: body?.epoch ?? (account.revision || 1) }
  })
  // This observes accepted Host input and all model providers, independently of LLM selection.
  const usageSend = broker
    ? (body, signal) => requestBrokerJson(broker, '/v1/usage/events', body, signal)
    : createUsageHttpSender({ getState: () => account, getSessionAuth: ensureValidSessionAuth,
      refreshAfter401: refreshWebSession })
  usageTelemetry = createUsageTelemetry({ ctx, send: usageSend,
    runtime: process.env.DSH_WEB_RUNTIME === '1' ? 'web' : 'desktop',
    note: (reason, details) => console.warn('[enterprise-usage]', JSON.stringify({ reason, ...details })) })
  let usageStopped = false
  let usagePollTimer
  let usagePollController
  let usageCapabilityConnection = ''
  let usagePolling = false
  const pollUsage = async () => {
    if (usagePolling || usageStopped) return
    usagePolling = true
    const controller = new AbortController()
    usagePollController = controller
    const timeout = setTimeout(() => controller.abort(), 5000)
    const connectionKey = account.connectionKey
    try {
      if (broker) {
        const state = await brokerState()
        if (!usageStopped && state.revision >= account.revision) usageTelemetry.ingest(state)
      } else if (account.connected && sessionAuth && usageCapabilityConnection !== connectionKey) {
        const auth = await ensureValidSessionAuth()
        if (!auth?.base) return
        const response = await fetch(new URL(API_PATHS.config, auth.base), {
          headers: { accept: 'application/json' }, signal: controller.signal, redirect: 'error', cache: 'no-store'
        })
        if (!response.ok) {
          await response.body?.cancel()
          throw new Error('Optional usage capability unavailable.')
        }
        const config = parseConfig(await response.json())
        if (!usageStopped && account.connectionKey === connectionKey && sessionAuth?.base === auth.base) {
          const supported = config.enabled && config.usage_telemetry?.version === 1
          account = { ...account, usage_telemetry: supported ? { version: 1 } : undefined,
            usageTelemetryEpoch: supported ? 1 : undefined }
          usageCapabilityConnection = connectionKey
          usageTelemetry.ingest(account)
        }
      } else if (!usageStopped) {
        if (!account.connected) usageCapabilityConnection = ''
        usageTelemetry.ingest(account)
      }
    } catch {
      // Capability discovery is optional and cannot reject a prompt or replay a model call.
      if (!broker && !usageStopped && account.connectionKey === connectionKey) {
        account = { ...account, usage_telemetry: undefined, usageTelemetryEpoch: undefined }
        usageTelemetry.ingest(account)
      }
    } finally {
      usagePolling = false
      clearTimeout(timeout)
      if (usagePollController === controller) usagePollController = undefined
      if (!usageStopped) {
        usagePollTimer = setTimeout(() => { void pollUsage() }, 30_000)
        usagePollTimer.unref?.()
      }
    }
  }
  refreshUsageConnection = (state) => {
    if (!broker && state.connected && usageCapabilityConnection !== state.connectionKey && !usagePolling) {
      clearTimeout(usagePollTimer)
      void pollUsage()
    }
  }
  ctx.effect(() => () => {
    usageStopped = true
    clearTimeout(usagePollTimer)
    usagePollController?.abort()
    usageTelemetry.dispose()
  }, 'dsh-desktop-enterprise: usage telemetry')
  void pollUsage()
  const llm = ctx.llm
  if (llm) {
    const handle = startEnterpriseLlm(ctx, llm, broker, ensureValidSessionAuth, brokerState)
    ingestLlmState = handle.ingest
    ctx.provide?.('desktopEnterpriseModelDefaults', { resolve: handle.resolveDefault })
    if (typeof ctx.effect === 'function' && broker) {
      ctx.effect(() => handle.dispose, 'dsh-desktop-enterprise: poll broker state')
    }
  }
  if (!broker && sessionAuth) {
    ingestEnterpriseState(account)
    void refreshSessionState().catch((err) => {
      console.warn('[enterprise] failed to refresh restored session', err)
    })
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (webCtx) => {
      const proxyHandler = createEnterpriseProxyHandler({
        enterpriseClient
      })
      for (const prefix of PROXY_ROUTE_PREFIXES) {
        webCtx.effect(() => webCtx.webServer.register({
          kind: 'prefix',
          path: prefix,
          handler: proxyHandler
        }), `enterprise-proxy: ${prefix}`)
      }
    })
  }
}

function contentSafetyLocale(request) {
  const authority = request.headers.host
  const cookie = request.headers.cookie
  if (typeof authority !== 'string' || typeof cookie !== 'string') return undefined
  const name = 'dshEnterpriseSafetyLocale_' + encodeURIComponent(authority.toLowerCase())
  const values = cookie.split(';').map(part => part.trim()).filter(part => part.startsWith(name + '='))
  if (values.length !== 1) return undefined
  const value = values[0].slice(name.length + 1)
  if (value.length > 2048) return undefined
  try {
    const payload = JSON.parse(decodeURIComponent(value))
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)
      || Object.keys(payload).length !== 2 || !Object.hasOwn(payload, 'messages')
      || typeof payload.owner !== 'string'
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.owner)) return undefined
    const messages = payload.messages
    const codes = Object.keys(CONTENT_SAFETY_ERROR_COPY)
    if (!messages || typeof messages !== 'object' || Array.isArray(messages)
      || Object.keys(messages).length !== codes.length
      || !codes.every(code => typeof messages[code] === 'string'
        && Object.values(CONTENT_SAFETY_ERROR_COPY[code]).includes(messages[code]))) return undefined
    return Object.freeze(messages)
  } catch {
    // Locale is an optional display hint, never an authentication or model input.
    return undefined
  }
}

function startEnterpriseLlm(ctx, llm, broker, getSessionAuth, brokerState) {
  const safetyLocale = new AsyncLocalStorage()
  const disposeSafetyLocale = typeof ctx.on === 'function'
    ? ctx.on('connection/request', (request, _response, next) =>
      safetyLocale.run(contentSafetyLocale(request), next))
    : () => {}
  const safetyLocaleScope = createContentSafetyLocaleScope(ctx, () => safetyLocale.getStore())
  let latest = disabledState()
  let models = []
  let modelsAvailable = false
  let revision = -1
  let registration
  let timer
  let stopped = false
  const titles = createAuditTitleSync({
    ctx,
    async send(body, signal) {
      if (!broker) return { ok: true }
      const response = await fetch(new URL('/v1/audit/conversations/title', broker.origin), {
        method: 'POST', redirect: 'error', signal,
        headers: { authorization: `Bearer ${broker.capability}`, 'content-type': 'application/json' },
        body: JSON.stringify(body)
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw Object.assign(new Error('Audit title synchronization failed.'), { status: response.status })
      }
      return response.json()
    },
    note: (reason, details) => console.warn('[enterprise-audit-title]', JSON.stringify({ reason, ...details }))
  })
  const feedback = createAuditFeedbackSync({
    ctx,
    async send(body, signal) {
      if (!broker) throw new Error('Enterprise broker unavailable.')
      const response = await fetch(new URL('/v1/audit/message-feedback', broker.origin), {
        method: 'POST', redirect: 'error', signal,
        headers: { authorization: `Bearer ${broker.capability}`, 'content-type': 'application/json' },
        body: JSON.stringify(body)
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw Object.assign(new Error('Audit feedback synchronization failed.'), { status: response.status })
      }
      return response.json()
    },
    note: (reason, details) => console.warn('[enterprise-audit-feedback]', JSON.stringify({ reason, ...details })),
    reread: async () => { if (broker && !stopped) ingest(await brokerState()) }
  })
  const adapter = new EnterpriseLlmAdapter({
    providerName: () => latest.tenant?.name || latest.user?.display_name || 'TanTan-AI',
    models: () => modelsAvailable ? models : [],
    auditFields: () => latest.connected ? latest.audit_context?.fields ?? [] : [],
    resolveAuditSession: (id) => {
      titles.track(id)
      feedback.track(id)
      try {
        const header = ctx.get?.('sessions')?.get(id)?.header
        if (!header || header.id !== id) return undefined
        if (header.origin === 'subagent') return { session_origin: 'subagent', parent_conversation_id: header.parentSession }
        return header.origin === undefined ? { session_origin: 'main' } : undefined
      } catch {
        // Sessions are optional; unavailable provenance never blocks model generation.
        return undefined
      }
    },
    request: async (body, signal, headers) => {
      if (broker) return brokerChat(broker, body, signal, pickAttributionHeaders(headers))
      const session = await getSessionAuth?.()
      if (!session?.tokens?.access_token) unavailable()
      return fetch(`${session.base}${API_PATHS.chat}`, {
        method: 'POST',
        signal,
        headers: {
          authorization: `Bearer ${session.tokens.access_token}`,
          'content-type': 'application/json',
          ...pickAttributionHeaders(headers)
        },
        body: JSON.stringify(body)
      })
    },
    requestResponses: async (body, signal, headers, connectionKey) => {
      if (broker) return brokerChat(broker, body, signal, pickAttributionHeaders(headers), connectionKey)
      const session = await getSessionAuth?.()
      if (!session?.tokens?.access_token) unavailable()
      return fetch(`${session.base}${API_PATHS.responses}`, {
        method: 'POST',
        signal,
        headers: {
          authorization: `Bearer ${session.tokens.access_token}`,
          'content-type': 'application/json',
          ...pickAttributionHeaders(headers)
        },
        body: JSON.stringify({ ...body, connectionKey })
      })
    },
    connectionKey: () => latest.connectionKey,
    contentSafetyFormatterFor: options => safetyLocaleScope.formatterFor(options),
    onReplayDegrade: (reason) => ctx.logger?.info?.(`Enterprise Responses replay degraded: ${reason}`),
    readImage: (ref, signal) => ctx.get?.('attachments')?.readImageRequest?.(ref, {
      ...requestImageDimensions(ref.width, ref.height, 4_194_304),
      maxImageBytes: 5 * 1024 * 1024,
      imageTargetBytes: 5 * 1024 * 1024
    }, signal)
  })

  const ingest = (state) => {
    if (stopped || (broker && state.revision < revision)) return
    const sameAccount = state.connectionKey === latest.connectionKey && state.connected === latest.connected
    latest = state
    titles.ingest(state)
    feedback.ingest(state)
    if (sameAccount && state.revision === revision) return
    const nextRevision = Number.isSafeInteger(state.revision) ? state.revision : revision
    models = Array.isArray(state.models) ? state.models : []
    modelsAvailable = state.connected === true && state.modelsAvailable === true && models.length > 0
    if (modelsAvailable) {
      if (!registration) registration = llm.registerAdapter([BISHENG_PROVIDER_ROUTE], adapter)
      else registration.replace([BISHENG_PROVIDER_ROUTE])
    } else if (registration) {
      registration.replace([])
    }
    revision = nextRevision
  }

  const poll = async () => {
    if (stopped || !broker) return
    try {
      ingest(await brokerState())
    } catch {
      // Keep the last published catalog until the next local snapshot.
    }
    if (stopped) return
    const delay = ['authorizing', 'refreshing'].includes(latest.phase) || latest.auditRefreshing
      ? 1_000
      : latest.connected
        ? 30_000
        : 60_000
    timer = setTimeout(() => { void poll() }, delay)
    timer.unref?.()
  }
  if (broker) void poll()
  return {
    resolveDefault(configured) {
      if (stopped || !latest.connected || !modelsAvailable || !registration) return undefined
      if (configured.provider === BISHENG_PROVIDER_ROUTE && models.some(model => model.id === configured.model)) return configured
      return { provider: BISHENG_PROVIDER_ROUTE, model: models[0].id }
    },
    ingest(state) {
      if (stopped) return
      try {
        ingest(state)
      } catch {
        // Settings reads must not fail if adapter registration throws.
      }
    },
    dispose() {
      stopped = true
      disposeSafetyLocale()
      safetyLocaleScope.dispose()
      safetyLocale.disable()
      titles.dispose()
      feedback.dispose()
      if (timer) clearTimeout(timer)
      registration?.()
    }
  }
}
