import { describe, it, expect, onTestFinished, vi } from 'vitest'
import http from 'node:http'
import https from 'node:https'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createEnterpriseProxyHandler, PROXY_ROUTE_PREFIXES } from '../packages/dsh-desktop-enterprise/enterprise-proxy.js'

const tlsFixture = {
  key: readFileSync(new URL('./fixtures/update-http1/server.key', import.meta.url)),
  cert: readFileSync(new URL('./fixtures/update-http1/server.crt', import.meta.url))
}

function startMockUpstream(handler, tls = false) {
  return new Promise((resolve) => {
    const server = tls ? https.createServer(tlsFixture, handler) : http.createServer(handler)
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port
      resolve({
        server,
        base: `${tls ? 'https' : 'http'}://127.0.0.1:${port}`,
        close: () => new Promise(res => {
          server.close(res)
          server.closeAllConnections()
        })
      })
    })
  })
}

describe('Enterprise Proxy Middleware', () => {
  it('preserves signed object URLs without adding bearer authorization', async () => {
    let received
    const upstream = await startMockUpstream((req, res) => {
      received = { url: req.url, authorization: req.headers.authorization, cookie: req.headers.cookie }
      res.writeHead(req.headers.authorization ? 400 : 200, { 'content-type': 'image/png' })
      res.end('image')
    })
    const handler = createEnterpriseProxyHandler({
      enterpriseClient: { _getSessionAuth: async () => ({ base: upstream.base, tokens: { access_token: 'token' } }), getWebSessionCookie: async () => 'cookie' }
    })
    const local = http.createServer(handler)
    await new Promise(resolve => local.listen(0, '127.0.0.1', resolve))
    try {
      const url = '/workspace/bisheng/icon/test?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=fixture&X-Amz-Signature=fixture'
      const response = await fetch(`http://127.0.0.1:${local.address().port}${url}`, { headers: { authorization: 'Bearer caller' } })
      expect(response.status).toBe(200)
      expect(received).toEqual({ url, authorization: undefined, cookie: undefined })
      expect(response.headers.get('set-cookie')).toBeNull()
    } finally {
      await new Promise(resolve => local.close(resolve))
      await upstream.close()
    }
  })

  it('defines the required proxy prefix paths', () => {
    expect(PROXY_ROUTE_PREFIXES).toContain('/workspace')
    expect(PROXY_ROUTE_PREFIXES).toContain('/api/v1')
    expect(PROXY_ROUTE_PREFIXES).toContain('/api/auth')
    expect(PROXY_ROUTE_PREFIXES).toContain('/api/user')
  })

  it('proxies requests and injects access_token_cookie and Authorization', async () => {
    let capturedHeaders = null
    const upstream = await startMockUpstream((req, res) => {
      capturedHeaders = req.headers
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'x-frame-options': 'DENY',
        'content-security-policy': "frame-ancestors 'none'",
        'content-security-policy-report-only': "script-src 'self'",
        'set-cookie': 'some_session=abc; Domain=remote.example.com; Path=/'
      })
      res.end('<html><body>Workspace App</body></html>')
    })

    try {
      const mockAuth = {
        base: upstream.base,
        tokens: { access_token: 'mock-access-token-123' }
      }

      const handler = createEnterpriseProxyHandler({
        getSessionAuth: async () => mockAuth,
        refreshSessionTokens: async () => {}
      })

      const localServer = http.createServer(handler)
      await new Promise(res => localServer.listen(0, '127.0.0.1', res))
      const localPort = localServer.address().port

      try {
        const clientRes = await fetch(`http://127.0.0.1:${localPort}/workspace/knowledge?embed=dsh&dshLocale=zh`, {
          headers: {
            'x-custom-client': 'test-1',
            cookie: 'dsh-auth-local=private; access_token_cookie=stale; preference=keep'
          }
        })

        expect(clientRes.status).toBe(200)
        const text = await clientRes.text()
        expect(text).toContain('Workspace App')
        expect(text).toContain('dshChatPresentation')
        expect(text).toContain('dshHostLocale')
        expect(text).toContain('dsh:locale')

        // Verify injected headers on upstream
        expect(capturedHeaders['x-custom-client']).toBe('test-1')
        expect(capturedHeaders.authorization).toBe('Bearer mock-access-token-123')
        expect(capturedHeaders.cookie).toContain('access_token_cookie=mock-access-token-123')
        expect(capturedHeaders.cookie).toContain('umi_locale=zh-CN')
        expect(capturedHeaders.cookie).toContain('preference=keep')
        expect(capturedHeaders.cookie).not.toMatch(/dsh-auth-|stale/)
        expect(capturedHeaders['accept-language']).toContain('zh-CN')

        expect(clientRes.headers.get('x-frame-options')).toBe('DENY')
        expect(clientRes.headers.get('content-security-policy')).toBe("frame-ancestors 'none'")
        expect(clientRes.headers.get('content-security-policy-report-only')).toBe("script-src 'self'")

        // Verify cleaned set-cookie and seeded locale cookie
        const setCookie = clientRes.headers.get('set-cookie')
        expect(setCookie).toContain('some_session=abc')
        expect(setCookie).toContain('umi_locale=zh-CN')
        expect(setCookie?.toLowerCase()).not.toContain('domain=')
      } finally {
        await new Promise(res => localServer.close(res))
      }
    } finally {
      await upstream.close()
    }
  })

  it('automatically refreshes token and retries on 401', async () => {
    let attempts = 0
    let tokensUsed = []

    const upstream = await startMockUpstream((req, res) => {
      const auth = req.headers.authorization
      if (req.url.startsWith('/api/v1/dsh/web-session')) {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ cookie: 'web-cookie-for-' + (auth?.split(' ')[1] || 'none'), expires_in: 300 }))
        return
      }
      attempts++
      tokensUsed.push(auth)

      if (auth?.includes('initial-expired-token')) {
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ detail: 'Token expired' }))
        return
      }

      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, attempts }))
    })

    try {
      let currentToken = 'initial-expired-token'
      const handler = createEnterpriseProxyHandler({
        getSessionAuth: async () => ({
          base: upstream.base,
          tokens: { access_token: currentToken }
        }),
        refreshSessionTokens: async () => {
          currentToken = 'fresh-valid-token'
        }
      })

      const localServer = http.createServer(handler)
      await new Promise(res => localServer.listen(0, '127.0.0.1', res))
      const localPort = localServer.address().port

      try {
        const clientRes = await fetch(`http://127.0.0.1:${localPort}/api/v1/user/info`, {
          method: 'GET'
        })

        expect(clientRes.status).toBe(200)
        const data = await clientRes.json()
        expect(data.ok).toBe(true)
        expect(attempts).toBe(2)
        expect(tokensUsed).toEqual(['Bearer web-cookie-for-initial-expired-token', 'Bearer web-cookie-for-fresh-valid-token'])
      } finally {
        await new Promise(res => localServer.close(res))
      }
    } finally {
      await upstream.close()
    }
  })

  it('redirects /workspace to login when no session is active', async () => {
    const handler = createEnterpriseProxyHandler({
      getSessionAuth: async () => null,
      refreshSessionTokens: async () => {}
    })

    const localServer = http.createServer(handler)
    await new Promise(res => localServer.listen(0, '127.0.0.1', res))
    const localPort = localServer.address().port

    try {
      const clientRes = await fetch(`http://127.0.0.1:${localPort}/workspace/c/new`, {
        redirect: 'manual'
      })
      expect(clientRes.status).toBe(302)
      expect(clientRes.headers.get('location')).toContain('login=enterprise')

      const apiRes = await fetch(`http://127.0.0.1:${localPort}/api/v1/user/info`)
      expect(apiRes.status).toBe(401)
    } finally {
      await new Promise(res => localServer.close(res))
    }
  })
})

async function proxyPair(handler, { upstreamTls, browserTls, getWebSessionCookie, ...options } = {}) {
  const upstream = await startMockUpstream(handler, upstreamTls)
  onTestFinished(() => upstream.close())
  const auth = { base: upstream.base, tokens: { access_token: 'fixture-oauth' } }
  const enterpriseClient = {
    _getSessionAuth: async () => auth,
    getWebSessionCookie: getWebSessionCookie ?? (async () => 'fixture-session')
  }
  const proxy = await startMockUpstream(createEnterpriseProxyHandler({ enterpriseClient, ...options }), browserTls)
  onTestFinished(() => proxy.close())
  return proxy.base
}

describe('Enterprise Web proxy security', () => {
  it('rejects untrusted upstream TLS before sending a request and keeps URL details private', async () => {
    const received = vi.fn((_req, res) => res.end('unexpected'))
    const base = await proxyPair(received, { upstreamTls: true })
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const response = await fetch(base + '/api/v1/test?private=fixture-value')
      expect(response.status).toBe(502)
      expect(received).not.toHaveBeenCalled()
      expect(await response.text()).not.toMatch(/fixture-|certificate|127\.0\.0\.1/)
      expect(JSON.stringify(warning.mock.calls)).not.toMatch(/fixture-|127\.0\.0\.1/)
    } finally {
      warning.mockRestore()
    }
  })

  it('protects seeded and upstream auth cookies over TLS without hiding the UI locale', async () => {
    const base = await proxyPair((_req, res) => {
      res.setHeader('set-cookie', [
        'refresh_token_cookie=refresh; Domain=remote.example; SameSite=Strict; Path=/',
        'dsh-auth-local=overwritten; Path=/'
      ])
      res.end('ok')
    }, { browserTls: true })
    const headers = await new Promise((resolve, reject) => {
      https.get(base + '/workspace/?dshLocale=en', {
        ca: tlsFixture.cert, headers: { 'x-forwarded-proto': 'http' }
      }, res => {
        res.resume()
        resolve(res.headers)
      }).on('error', reject)
    })
    const cookies = headers['set-cookie']
    expect(cookies).toHaveLength(3)
    for (const name of ['access_token_cookie', 'refresh_token_cookie']) {
      const value = cookies.find(cookie => cookie.startsWith(name + '='))
      expect(value).toMatch(/; HttpOnly/i)
      expect(value).toMatch(/; Secure/i)
      expect(value).not.toMatch(/domain=/i)
      expect(value).toContain(name === 'access_token_cookie' ? 'SameSite=Lax' : 'SameSite=Strict')
    }
    expect(headers['cache-control']).toBe('no-store')
    expect(cookies.find(cookie => cookie.startsWith('umi_locale=en-US'))).not.toMatch(/HttpOnly/i)
  })

  it('keeps a single upstream session cookie behind TLS termination and preserves deletions', async () => {
    const base = await proxyPair((_req, res) => {
      res.setHeader('set-cookie', 'access_token_cookie=; Max-Age=0; Path=/; Domain=platform.example')
      res.end('ok')
    })
    const response = await fetch(base + '/workspace/', { headers: { 'x-forwarded-proto': 'https' } })
    const auth = response.headers.getSetCookie().filter(cookie => cookie.startsWith('access_token_cookie='))
    expect(auth).toHaveLength(1)
    expect(auth[0]).toContain('Max-Age=0')
    expect(auth[0]).toMatch(/; HttpOnly/i)
    expect(auth[0]).toMatch(/; Secure/i)
    expect(auth[0]).not.toContain('fixture-session')
  })

  it('executes the shim with same-origin parent messaging and rejects other senders and locales', async () => {
    const base = await proxyPair((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<html><head lang="zh"></head><body>工作区</body></html>')
    })
    const response = await fetch(base + '/workspace/?dshLocale=en')
    const html = await response.text()
    expect(Number(response.headers.get('content-length'))).toBe(Buffer.byteLength(html))
    const parent = { postMessage: vi.fn() }
    const dataset = {}
    const window = {
      location: new URL(base + '/workspace/?dshLocale=en'), parent,
      addEventListener: vi.fn(), dispatchEvent: vi.fn()
    }
    runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
      window, document: { documentElement: { dataset } }, URLSearchParams, CustomEvent
    })
    expect(dataset.dshHostLocale).toBe('en')
    const message = window.addEventListener.mock.calls[0][1]
    const valid = { origin: base, source: parent, data: { channel: 'dsh:locale', locale: 'zh' } }
    message({ ...valid, origin: 'https://foreign.example' })
    message({ ...valid, source: {} })
    message({ ...valid, data: { ...valid.data, locale: 'unknown' } })
    expect(window.dispatchEvent).toHaveBeenCalledTimes(1)
    message(valid)
    expect(dataset.dshHostLocale).toBe('zh')
    window.dshChatPresentation.reportNavigation('route')
    window.dshChatPresentation.reportLanding('ready')
    expect(parent.postMessage.mock.calls).toEqual([
      [{ channel: 'enterprise-chat:navigation', navigation: 'route' }, base],
      [{ channel: 'enterprise-chat:landing', landing: 'ready' }, base]
    ])
  })

  it('limits declared and chunked requests and replays only a bounded body on 401', async () => {
    const received = []
    const base = await proxyPair(async (req, res) => {
      let data = ''
      for await (const chunk of req) data += chunk
      received.push([data, req.headers.authorization])
      res.writeHead(received.length === 1 ? 401 : 200)
      res.end('ok')
    }, {
      maxRequestBytes: 5,
      getWebSessionCookie: async fresh => fresh ? 'fresh' : 'old'
    })
    const path = base + '/api/files/test'
    async function * chunks(value) { yield '123'; yield value }
    for (const body of ['123456', chunks('456')]) {
      const response = await fetch(path, { method: 'POST', body, duplex: 'half' })
      expect(response.status).toBe(413)
    }
    expect(received).toEqual([])
    const response = await fetch(path, { method: 'POST', body: chunks('45'), duplex: 'half' })
    expect(response.status).toBe(200)
    expect(received).toEqual([['12345', 'Bearer old'], ['12345', 'Bearer fresh']])
  })

  it('bounds HTML buffering without limiting file downloads', async () => {
    const base = await proxyPair((req, res) => {
      if (req.url === '/workspace/file') res.setHeader('content-type', 'application/octet-stream')
      else res.setHeader('content-type', 'text/html')
      res.write('1234')
      res.end('5678')
    }, { maxHtmlBytes: 7 })
    expect((await fetch(base + '/workspace/')).status).toBe(502)
    expect(await (await fetch(base + '/workspace/file')).text()).toBe('12345678')
  })

  it('does not rewrite an HTML attachment or seed rejected credentials', async () => {
    const base = await proxyPair((req, res) => {
      if (req.url === '/workspace/denied') res.writeHead(403)
      else res.writeHead(200, { 'content-type': 'text/html', 'content-disposition': 'attachment' })
      res.end('<html>unchanged</html>')
    }, { maxHtmlBytes: 5 })
    const download = await fetch(base + '/workspace/download')
    expect(await download.text()).toBe('<html>unchanged</html>')
    const denied = await fetch(base + '/workspace/denied')
    expect(denied.status).toBe(403)
    expect(denied.headers.get('set-cookie')).toBeNull()
  })

  it('does not replay an upload into a different session after a 401', async () => {
    const calls = []
    const upstream = await startMockUpstream((req, res) => {
      if (req.url.endsWith('/web-session')) {
        res.end(JSON.stringify({ cookie: 'first-session', expires_in: 300 }))
        return
      }
      calls.push(req.url)
      res.writeHead(401)
      res.end()
    })
    onTestFinished(() => upstream.close())
    let auth = { base: upstream.base, tenant: { id: 'first' }, tokens: { access_token: 'first-token' } }
    const proxy = await startMockUpstream(createEnterpriseProxyHandler({
      getSessionAuth: async () => auth,
      refreshSessionTokens: async () => {
        auth = { base: upstream.base, tenant: { id: 'second' }, tokens: { access_token: 'second-token' } }
      }
    }))
    onTestFinished(() => proxy.close())
    const response = await fetch(proxy.base + '/api/files/upload', { method: 'POST', body: 'test' })
    expect(response.status).toBe(401)
    expect(calls).toEqual(['/api/files/upload'])
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('times out stalled headers and incomplete HTML before writing a successful response', async () => {
    const base = await proxyPair((req, res) => {
      if (req.url === '/workspace/') {
        res.writeHead(200, { 'content-type': 'text/html' })
        res.write('<html>')
      }
    }, { timeoutMs: 150 })
    for (const url of ['/api/v1/test', '/workspace/']) {
      const response = await fetch(base + url)
      expect(response.status).toBe(504)
      await response.text()
    }
  })
})
