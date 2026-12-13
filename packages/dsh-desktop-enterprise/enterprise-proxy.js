import http from 'node:http'
import https from 'node:https'
import { pipeline } from 'node:stream/promises'
import { resolveEnterpriseUrl } from './deep-link.js'
import { EnterpriseClient } from './enterprise-client.js'

export const PROXY_ROUTE_PREFIXES = Object.freeze([
  '/workspace',
  '/api/v1',
  '/api/auth',
  '/api/user',
  '/api/files',
  '/api/share',
  '/api/keys',
  '/api/agents',
  '/api/assistants',
  '/api/messages'
])

const MAX_REQUEST_BYTES = 64 * 1024 * 1024
const MAX_HTML_BYTES = 8 * 1024 * 1024

// Only the same-origin parent may receive navigation or change the locale.
// The upstream CSP remains authoritative, including restrictions on inline code.
const WORKSPACE_SHIM = `<script>(() => {
  const origin = window.location.origin
  const parent = window.parent
  function setLocale(locale) {
    if (locale !== 'zh' && locale !== 'en') return
    document.documentElement.dataset.dshHostLocale = locale
    window.dispatchEvent(new CustomEvent('dsh:locale', { detail: { locale } }))
  }
  setLocale(new URLSearchParams(window.location.search).get('dshLocale') === 'en' ? 'en' : 'zh')
  if (origin === 'null') return
  window.addEventListener('message', event => {
    if (event.origin !== origin || event.source !== parent) return
    const data = event.data
    if (data?.channel === 'dsh:locale' || data?.type === 'dsh:locale') setLocale(data.locale)
  })
  window.dshChatPresentation ??= {
    reportNavigation(navigation) { parent.postMessage({ channel: 'enterprise-chat:navigation', navigation }, origin) },
    reportLanding(landing) { parent.postMessage({ channel: 'enterprise-chat:landing', landing }, origin) }
  }
})()</script>`

function injectWorkspaceShim(html) {
  if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, tag => tag + WORKSPACE_SHIM)
  if (/<html\b[^>]*>/i.test(html)) return html.replace(/<html\b[^>]*>/i, tag => tag + '<head>' + WORKSPACE_SHIM + '</head>')
  return WORKSPACE_SHIM + html
}

function localCookie(value, secure) {
  const [pair, ...attrs] = value.split(';')
  const name = pair.split('=', 1)[0].trim()
  if (!name || /^dsh-auth-/i.test(name)) return null
  const parts = attrs.map(attr => attr.trim()).filter(attr => attr && !/^domain\s*=/i.test(attr))
  if (/^(?:access|refresh)_token_cookie$/i.test(name)) {
    if (!parts.some(attr => /^HttpOnly$/i.test(attr))) parts.push('HttpOnly')
    if (secure && !parts.some(attr => /^Secure$/i.test(attr))) parts.push('Secure')
    if (!parts.some(attr => /^SameSite\s*=/i.test(attr))) parts.push('SameSite=Lax')
  }
  return [pair, ...parts].join('; ')
}

function responseHeaders(req, upstream, workspace, locale, webCookie) {
  const headers = { ...upstream.headers }
  delete headers.connection
  delete headers['keep-alive']
  delete headers['transfer-encoding']
  // A TLS terminator can require Secure, but forwarding headers can never
  // downgrade the security of a TLS socket or an upstream Secure cookie.
  const secure = req.socket.encrypted || /^https(?:,|$)/i.test(req.headers['x-forwarded-proto'])
  const cookies = (headers['set-cookie'] ?? []).map(value => localCookie(value, secure)).filter(Boolean)
  if (workspace && upstream.statusCode < 400) {
    cookies.push('umi_locale=' + (locale === 'en' ? 'en-US' : 'zh-CN') + '; Path=/; SameSite=Lax')
    if (webCookie && !cookies.some(value => /^access_token_cookie\s*=/i.test(value))) {
      cookies.push(localCookie('access_token_cookie=' + webCookie + '; Path=/', secure))
    }
  }
  if (cookies.length) headers['set-cookie'] = cookies
  else delete headers['set-cookie']
  if (cookies.some(value => /^(?:access|refresh)_token_cookie\s*=/i.test(value))) headers['cache-control'] = 'no-store'
  return headers
}

async function readBounded(stream, limit) {
  if (Number(stream.headers['content-length']) > limit) return null
  const chunks = []
  let bytes = 0
  // On overflow the caller must still be able to send a 413 on this socket.
  for await (const chunk of stream.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length
    if (bytes > limit) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, bytes)
}

function fail(res, status, message) {
  if (res.destroyed || res.writableEnded) return
  if (res.headersSent) return res.destroy()
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify({ error: message }))
}

function requestHeaders(req, target, body, signedObject, token, retry) {
  const headers = { ...req.headers, host: target.host }
  for (const key of ['connection', 'keep-alive', 'content-length', 'transfer-encoding', 'proxy-authorization', 'upgrade', 'expect']) {
    delete headers[key]
  }
  if (body) headers['content-length'] = String(body.length)
  if (signedObject) {
    delete headers.authorization
    delete headers.cookie
    return headers
  }
  const cookies = (headers.cookie || '').split(';').map(part => part.trim())
    .filter(part => part && !/^(?:dsh-auth-|access_token_cookie\s*=)/i.test(part))
  cookies.push(`access_token_cookie=${token}`)
  const locale = target.searchParams.get('dshLocale')
  if (locale === 'zh' || locale === 'en') {
    headers['accept-language'] = locale === 'zh' ? 'zh-CN,zh;q=0.9,en;q=0.8' : 'en-US,en;q=0.9'
    if (!cookies.some(part => part.startsWith('umi_locale='))) cookies.push('umi_locale=' + (locale === 'en' ? 'en-US' : 'zh-CN'))
  }
  headers.cookie = cookies.join('; ')
  if (retry || !headers.authorization) headers.authorization = `Bearer ${token}`
  return headers
}

function requestUpstream(target, method, headers, body, signal) {
  const transport = target.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const outgoing = transport.request(target, {
      method, headers, signal, rejectUnauthorized: true
    }, resolve)
    // Cancellation may also emit an error after headers, while the response
    // stream is already handling the disconnect.
    outgoing.once('error', reject)
    outgoing.end(body)
  })
}

async function relayResponse(req, res, upstream, {
  workspace, target, webCookie, maxHtmlBytes, deadline, timeoutMs, timeout
}) {
  const result = responseHeaders(req, upstream, workspace, target.searchParams.get('dshLocale'), webCookie)
  if (workspace && upstream.statusCode === 200 &&
      /^text\/html(?:\s*;|$)/i.test(result['content-type']) &&
      (!result['content-encoding'] || result['content-encoding'] === 'identity') &&
      !/^attachment\b/i.test(result['content-disposition'])) {
    const html = await readBounded(upstream, maxHtmlBytes)
    if (!html) {
      upstream.destroy()
      return fail(res, 502, 'Enterprise HTML response too large.')
    }
    const modified = injectWorkspaceShim(html.toString('utf8'))
    delete result.etag
    delete result['content-md5']
    result['content-length'] = Buffer.byteLength(modified)
    res.writeHead(200, result)
    return res.end(modified)
  }
  clearTimeout(deadline)
  upstream.setTimeout(timeoutMs, timeout)
  res.writeHead(upstream.statusCode, result)
  await pipeline(upstream, res)
}

/** Limits apply to buffered uploads and HTML only. Downloads and SSE stay streamed. */
export function createEnterpriseProxyHandler({
  getSessionAuth, refreshSessionTokens, enterpriseClient,
  maxRequestBytes = MAX_REQUEST_BYTES, maxHtmlBytes = MAX_HTML_BYTES, timeoutMs = 60_000
}) {
  const client = enterpriseClient || new EnterpriseClient({ getSessionAuth, refreshSessionTokens })

  return async function handleEnterpriseProxy(req, res) {
    const workspace = req.method === 'GET' && req.url.startsWith('/workspace')
    let auth
    try {
      auth = await client._getSessionAuth()
    } catch {
      console.warn('[enterprise-proxy] failed to obtain session auth')
    }
    if (!auth?.base || !auth?.tokens?.access_token) {
      if (workspace) {
        res.writeHead(302, { location: '/?login=enterprise', 'cache-control': 'no-store' })
        return res.end()
      }
      return fail(res, 401, 'Enterprise session not available or expired.')
    }

    let target
    try {
      target = resolveEnterpriseUrl(req.url, auth.base)
    } catch {
      return fail(res, 400, 'Enterprise request origin is invalid.')
    }
    const signedObject = workspace && target.pathname.startsWith(resolveEnterpriseUrl('/workspace/bisheng/', auth.base).pathname) &&
      ['X-Amz-Algorithm', 'X-Amz-Credential', 'X-Amz-Signature'].every(key => target.searchParams.has(key))

    let body
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      try {
        body = await readBounded(req, maxRequestBytes)
        if (!body) {
          req.resume()
          res.setHeader('connection', 'close')
          return fail(res, 413, 'Enterprise request body too large.')
        }
      } catch {
        return fail(res, 400, 'Failed to read request body.')
      }
    }

    const controller = new AbortController()
    const { signal } = controller
    const disconnect = () => controller.abort()
    const timeout = () => {
      controller.abort()
      fail(res, 504, 'Enterprise upstream timed out.')
    }
    res.once('close', disconnect)
    // Include cookie exchange, DNS, TLS and the one permitted auth retry in
    // the header deadline. After headers, streams use an idle timeout.
    const deadline = setTimeout(timeout, timeoutMs)
    try {
      let webCookie = signedObject ? null : await client.getWebSessionCookie(false, auth)
      for (let attempt = 0; attempt < 2; attempt++) {
        signal.throwIfAborted()
        if (client._sameSession) {
          const current = await client._getSessionAuth()
          if (!client._sameSession(auth, current) || current.tokens?.access_token !== auth.tokens.access_token) {
            return fail(res, 409, 'Enterprise session changed.')
          }
        }
        if (webCookie && (typeof webCookie !== 'string' || /[;\s\x00-\x1f\x7f]/.test(webCookie))) {
          return fail(res, 502, 'Invalid enterprise session cookie.')
        }
        const headers = requestHeaders(req, target, body, signedObject, webCookie || auth.tokens.access_token, attempt > 0)
        if (workspace && !signedObject) headers['accept-encoding'] = 'identity'
        const upstream = await requestUpstream(target, req.method, headers, body, signal)
        if (upstream.statusCode === 401 && !attempt && !signedObject) {
          upstream.destroy()
          const replacement = await client.getWebSessionCookie(true, auth)
          if (replacement && replacement !== webCookie) {
            webCookie = replacement
          } else {
            const fresh = await client.refreshAfter401?.(auth)
            if (!fresh || fresh.base !== auth.base) return fail(res, 401, 'Enterprise session refresh failed.')
            auth = fresh
            webCookie = await client.getWebSessionCookie(true, auth)
          }
          continue
        }

        await relayResponse(req, res, upstream, {
          workspace: workspace && !signedObject, target, webCookie, maxHtmlBytes, deadline, timeoutMs, timeout
        })
        return
      }
    } catch (error) {
      if (signal.aborted) return
      controller.abort()
      console.warn('[enterprise-proxy] upstream request failed', error.code ?? 'PROXY_ERROR')
      fail(res, 502, 'Enterprise upstream request failed.')
    } finally {
      clearTimeout(deadline)
      res.off('close', disconnect)
    }
  }
}
