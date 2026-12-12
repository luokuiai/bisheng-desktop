import { mkdtemp } from 'node:fs/promises'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { EnterpriseService, type EnterpriseServiceNote } from '../packages/dsh-desktop-enterprise/desktop/enterprise-service'
import { createEnterpriseFetch, type EnterpriseFetch } from '../packages/dsh-desktop-enterprise/desktop/platform-fetch'
import type { EnterpriseUpload } from '../packages/dsh-desktop-enterprise/desktop/platform-upload'
import {
  ENTERPRISE_VAULT_FILENAME,
  type SafeStorageCryptoAdapter,
  SecureEnterpriseCredentialVault
} from '../packages/dsh-desktop-enterprise/desktop/secure-credential-vault'
import {
  createWorkDeliverableMultipart,
  parseWorkDeliverableProbeRequest,
  parseWorkDeliverableSpacesRequest,
  parseWorkDeliverableUploadQuery,
  parseWorkDeliverableUploadRequest,
  WORK_DELIVERABLE_MAX_UPLOAD_BYTES,
  type WorkDeliverableMultipart
} from '../packages/dsh-desktop-enterprise/desktop/work-deliverables'
import {
  WorkDeliverableError,
  isWorkDeliverableError
} from '../packages/dsh-desktop-enterprise/desktop/shared/work-deliverables'

const cleanups: Array<() => Promise<void>> = []
const cookie = 'signed-browser-cookie-host-only-123456'
const connectionKey = 'connection-key'

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
})

function memorySafeStorage(): SafeStorageCryptoAdapter {
  return {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'keychain',
    encryptString: (plainText) => Buffer.from(plainText, 'utf8'),
    decryptString: (encrypted) => Buffer.from(encrypted as Buffer).toString('utf8')
  }
}

async function createService(
  fetchImpl: EnterpriseFetch,
  base = 'http://127.0.0.1:45678',
  uploadImpl?: EnterpriseUpload
) {
  const directory = await mkdtemp(join(tmpdir(), 'enterprise-work-deliverables-'))
  const vault = new SecureEnterpriseCredentialVault(
    join(directory, ENTERPRISE_VAULT_FILENAME),
    memorySafeStorage()
  )
  const now = Date.now()
  await vault.replace(0, {
    base,
    token_type: 'Bearer',
    access_token: 'host-access-token',
    access_expires_at: new Date(now + 60 * 60_000).toISOString(),
    refresh_token: 'host-refresh-token',
    refresh_expires_at: new Date(now + 2 * 60 * 60_000).toISOString(),
    session_expires_at: new Date(now + 2 * 60 * 60_000).toISOString(),
    user: { id: 'user-1' },
    tenant: { id: 'tenant-1' }
  })
  const notes: EnterpriseServiceNote[] = []
  const service = new EnterpriseService({
    vault,
    fetchImpl: createEnterpriseFetch(async (input, init) => {
      const path = new URL(String(input)).pathname
      if (path === '/api/v1/dsh/models') return Response.json({ status_code: 200, data: [] })
      if (path === '/api/v1/dsh/profile') return Response.json({ status_code: 200, data: {} })
      if (path === '/api/v1/dsh/usage') {
        return Response.json({ status_code: 200, data: { used: 0, limit: 100 } })
      }
      if (path === '/api/v1/dsh/config') {
        return Response.json({ error: { code: 'not_found', message: 'Unavailable.' } }, { status: 404 })
      }
      return fetchImpl(input, init)
    }),
    allowInsecureLoopback: true,
    ...(uploadImpl === undefined ? {} : { uploadImpl }),
    note: (entry) => notes.push(entry)
  })
  await service.restore()
  cleanups.push(async () => service.stop())
  const key = service.snapshot().connectionKey
  if (!key) throw new Error('The test enterprise session did not connect.')
  return { service, notes, connectionKey: key }
}

function withWebSession(fetchImpl: EnterpriseFetch): EnterpriseFetch {
  return async (input, init) => {
    if (new URL(String(input)).pathname === '/api/v1/dsh/web-session') {
      return Response.json({ cookie, expires_in: 300 })
    }
    return fetchImpl(input, init)
  }
}

async function collect(stream: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const chunks: Uint8Array[] = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  return Buffer.concat(chunks)
}

async function* chunksOf(values: Uint8Array[]): AsyncGenerator<Uint8Array> {
  for (const value of values) yield value
}

function multipartFile(multipart: Pick<WorkDeliverableMultipart, 'boundary'>, bytes: Buffer, fileName: string): {
  header: Buffer
  file: Buffer
  footer: Buffer
} {
  const boundary = multipart.boundary
  const header = Buffer.from(
    `--${boundary}\r\n` +
    'Content-Disposition: form-data; name="file"; filename="' +
    `${fileName}"\r\n` +
    'Content-Type: application/octet-stream\r\n\r\n',
    'utf8'
  )
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8')
  expect(bytes.subarray(0, header.length)).toEqual(header)
  expect(bytes.subarray(bytes.length - footer.length)).toEqual(footer)
  return { header, file: bytes.subarray(header.length, bytes.length - footer.length), footer }
}

describe('enterprise Work deliverable spaces', () => {
  it('lists uploadable spaces with keyword and keeps the host cookie out of responses', async () => {
    const requests: Array<{ url: URL, headers: Headers }> = []
    let mode: 'ok' | 'malformed' | 'forbidden' = 'ok'
    const { service, connectionKey } = await createService(withWebSession(async (input, init) => {
      const url = new URL(String(input))
      requests.push({ url, headers: new Headers(init?.headers) })
      if (url.pathname !== '/api/v1/knowledge/space/uploadable') throw new Error(`Unexpected request: ${url.pathname}`)
      if (mode === 'forbidden') return new Response('private platform details', { status: 403 })
      if (mode === 'malformed') {
        return Response.json({ status_code: 200, data: { data: [{ id: 'bad', name: 'Policies' }] } })
      }
      return Response.json({
        status_code: 200,
        data: { data: [{ id: 7, name: ' Policies ', description: 'Team policies', icon: null }] }
      })
    }))

    expect(await service.workDeliverableSpaces({ connectionKey, keyword: 'policies' })).toEqual({
      spaces: [{ id: 7, name: 'Policies', description: 'Team policies' }]
    })
    const uploadable = requests.at(-1)
    expect(uploadable?.url.pathname).toBe('/api/v1/knowledge/space/uploadable')
    expect(uploadable?.url.searchParams.get('keyword')).toBe('policies')
    expect(uploadable?.headers.get('cookie')).toBe(`access_token_cookie=${cookie}`)
    expect(uploadable?.headers.has('authorization')).toBe(false)

    mode = 'malformed'
    await expect(service.workDeliverableSpaces({ connectionKey })).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      status: 502
    })
    mode = 'forbidden'
    const forbidden = await service.workDeliverableSpaces({ connectionKey }).catch((error: unknown) => error)
    expect(isWorkDeliverableError(forbidden)).toBe(true)
    if (isWorkDeliverableError(forbidden)) {
      expect(forbidden.code).toBe('SPACE_NOT_WRITABLE')
      expect(forbidden.status).toBe(403)
      expect(forbidden.message).not.toContain('private platform details')
      expect(forbidden.message).not.toContain(cookie)
    }
  })

  it('rejects invalid connection and space inputs before issuing a platform request', async () => {
    let calls = 0
    const { service, connectionKey } = await createService(withWebSession(async () => {
      calls += 1
      return Response.json({ status_code: 200, data: { data: [] } })
    }))
    await expect(service.workDeliverableSpaces({ connectionKey, spaceId: 1 })).rejects.toMatchObject({
      code: 'INVALID_REQUEST'
    })
    await expect(service.workDeliverableSpaces({ connectionKey: 'other', keyword: 'x' })).rejects.toMatchObject({
      code: 'ACCOUNT_CHANGED',
      status: 409
    })
    expect(calls).toBe(0)
    expect(() => parseWorkDeliverableSpacesRequest({ connectionKey, keyword: '' })).toThrow()
  })
})

describe('enterprise Work deliverable probe', () => {
  it('detects an exact root child and treats probe failures as advisory', async () => {
    let mode: 'present' | 'absent' | 'forbidden' | 'malformed' = 'present'
    const requests: URL[] = []
    const { service, connectionKey } = await createService(withWebSession(async (input) => {
      const url = new URL(String(input))
      requests.push(url)
      if (url.pathname !== '/api/v1/knowledge/space/7/children') throw new Error(`Unexpected request: ${url.pathname}`)
      if (mode === 'forbidden') return new Response('forbidden', { status: 403 })
      if (mode === 'malformed') return new Response('not json', { status: 200 })
      return Response.json({
        status_code: 200,
        data: {
          data: mode === 'present'
            ? [{ id: 1, name: 'report.pdf' }, { id: 2, name: 'other.pdf' }]
            : [{ id: 2, name: 'other.pdf' }]
        }
      })
    }))

    expect(await service.workDeliverableProbe({
      connectionKey,
      spaceId: 7,
      name: 'report.pdf'
    })).toEqual({ exists: true })
    // FastAPI rejects `parent_id=` as a non-integer; root means omitting it.
    expect(requests[0]?.searchParams.has('parent_id')).toBe(false)
    expect(requests[0]?.searchParams.get('file_type')).toBe('1')
    expect(requests[0]?.searchParams.get('page_size')).toBe('200')

    mode = 'absent'
    expect(await service.workDeliverableProbe({ connectionKey, spaceId: 7, name: 'report.pdf' }))
      .toEqual({ exists: false })
    mode = 'forbidden'
    expect(await service.workDeliverableProbe({ connectionKey, spaceId: 7, name: 'report.pdf' }))
      .toEqual({ exists: false })
    mode = 'malformed'
    expect(await service.workDeliverableProbe({ connectionKey, spaceId: 7, name: 'report.pdf' }))
      .toEqual({ exists: false })
  })

  it('still fails closed for account changes and malformed probe requests', async () => {
    let calls = 0
    const { service, connectionKey } = await createService(withWebSession(async () => {
      calls += 1
      return Response.json({ status_code: 200, data: [] })
    }))
    await expect(service.workDeliverableProbe({ connectionKey: 'other', spaceId: 7, name: 'a.pdf' }))
      .rejects.toMatchObject({ code: 'ACCOUNT_CHANGED', status: 409 })
    await expect(service.workDeliverableProbe({ connectionKey, spaceId: 0, name: 'a.pdf' }))
      .rejects.toMatchObject({ code: 'INVALID_REQUEST' })
    expect(() => parseWorkDeliverableProbeRequest({ connectionKey, spaceId: 7, name: '../escape.pdf' }))
      .toThrow('safely')
    expect(calls).toBe(0)
  })
})

describe('enterprise Work deliverable registration', () => {
  it('registers at the root with the management tenant from space info', async () => {
    const requests: Array<{ url: URL, headers: Headers, body?: unknown }> = []
    const { service, connectionKey } = await createService(withWebSession(async (input, init) => {
      const url = new URL(String(input))
      requests.push({
        url,
        headers: new Headers(init?.headers),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      })
      if (url.pathname === '/api/v1/knowledge/space/7/info') {
        return Response.json(
          { status_code: 200, data: { id: 7, name: 'Policies' } },
          { headers: { 'x-management-tenant': 'tenant-3' } }
        )
      }
      if (url.pathname === '/api/v1/knowledge/space/7/files') {
        return Response.json({
          status_code: 200,
          data: [{ id: 12, file_name: 'report.pdf', status: 2, is_pending_approval: false }]
        })
      }
      throw new Error(`Unexpected request: ${url.pathname}`)
    }))

    const result = await service.workDeliverableRegister({
      connectionKey,
      spaceId: 7,
      filePath: '/tmp/uploaded/report.pdf'
    })
    expect(result.records).toEqual([{
      id: 12,
      fileName: 'report.pdf',
      status: 2,
      isPendingApproval: false
    }])
    const info = requests.find((request) => request.url.pathname.endsWith('/info'))
    const register = requests.find((request) => request.url.pathname.endsWith('/files'))
    expect(info?.headers.get('cookie')).toBe(`access_token_cookie=${cookie}`)
    expect(register?.headers.get('cookie')).toBe(`access_token_cookie=${cookie}`)
    expect(register?.headers.get('x-management-tenant')).toBe('tenant-3')
    expect(register?.body).toEqual({ file_path: ['/tmp/uploaded/report.pdf'], parent_id: null })
  })

  it('omits the tenant header for older platforms and rejects malformed records', async () => {
    let includeTenant = false
    let malformed = false
    const headers: Headers[] = []
    const { service, connectionKey } = await createService(withWebSession(async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === '/api/v1/knowledge/space/7/info') {
        return Response.json({ status_code: 200, data: {} }, {
          headers: includeTenant ? { 'x-management-tenant': '3' } : {}
        })
      }
      if (url.pathname === '/api/v1/knowledge/space/7/files') {
        headers.push(new Headers(init?.headers))
        if (malformed) return Response.json({ status_code: 200, data: [{ id: 'bad', file_name: 'x' }] })
        return Response.json({ status_code: 200, data: [] })
      }
      throw new Error(`Unexpected request: ${url.pathname}`)
    }))

    await service.workDeliverableRegister({ connectionKey, spaceId: 7, filePath: '/tmp/x' })
    expect(headers.at(-1)?.has('x-management-tenant')).toBe(false)
    includeTenant = true
    await service.workDeliverableRegister({ connectionKey, spaceId: 7, filePath: '/tmp/x' })
    expect(headers.at(-1)?.get('x-management-tenant')).toBe('3')
    malformed = true
    await expect(service.workDeliverableRegister({ connectionKey, spaceId: 7, filePath: '/tmp/x' }))
      .rejects.toMatchObject({ code: 'INVALID_RESPONSE', status: 502 })
  })

  it('maps space permission failures without leaking platform details', async () => {
    const { service, connectionKey } = await createService(withWebSession(async (input) => {
      const url = new URL(String(input))
      if (url.pathname === '/api/v1/knowledge/space/7/info') {
        return new Response('cookie=secret local=/home/user/private', { status: 403 })
      }
      throw new Error(`Unexpected request: ${url.pathname}`)
    }))
    const error = await service.workDeliverableRegister({ connectionKey, spaceId: 7, filePath: '/tmp/x' })
      .catch((value: unknown) => value)
    expect(isWorkDeliverableError(error)).toBe(true)
    if (isWorkDeliverableError(error)) {
      expect(error.code).toBe('SPACE_NOT_WRITABLE')
      expect(error.status).toBe(403)
      expect(error.message).not.toContain('secret')
      expect(error.message).not.toContain('/home/user')
    }
  })
})

describe('enterprise Work deliverable streaming upload', () => {
  it('forwards a chunked multipart body with strict length and tenant headers', async () => {
    let uploaded: {
      headers: Headers
      bytes: Buffer
      fileName: string
    } | undefined
    const { service, connectionKey } = await createService(withWebSession(async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === '/api/v1/knowledge/space/7/info') {
        return Response.json({ status_code: 200, data: {} }, {
          headers: { 'x-management-tenant': 'tenant-3' }
        })
      }
      if (url.pathname === '/api/v1/knowledge/upload/7') {
        const headers = new Headers(init?.headers)
        const bytes = await collect(init?.body as AsyncIterable<Uint8Array>)
        uploaded = { headers, bytes, fileName: '报告.pdf' }
        return Response.json({
          status_code: 200,
          data: { file_path: '/tmp/uploaded/report.pdf', file_name: '报告.pdf', repeat: false }
        })
      }
      throw new Error(`Unexpected request: ${url.pathname}`)
    }))

    const body = [Buffer.from([0x25]), Buffer.from([0x50, 0x44]), Buffer.from([0x46])]
    const result = await service.workDeliverableUpload(
      { connectionKey, spaceId: 7, fileName: '报告.pdf', sizeBytes: 4 },
      chunksOf(body)
    )
    expect(result).toEqual({
      upload: { filePath: '/tmp/uploaded/report.pdf', fileName: '报告.pdf', repeat: false }
    })
    if (!uploaded) throw new Error('The upload was not sent.')
    expect(uploaded.headers.get('content-length')).toBe(String(uploaded.bytes.length))
    expect(uploaded.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/u)
    expect(uploaded.headers.get('cookie')).toBe(`access_token_cookie=${cookie}`)
    expect(uploaded.headers.get('x-management-tenant')).toBe('tenant-3')
    const boundary = uploaded.headers.get('content-type')?.split('boundary=')[1]
    if (!boundary) throw new Error('Missing multipart boundary.')
    const text = uploaded.bytes.toString('utf8')
    expect(text).toContain(`--${boundary}\r\n`)
    expect(text).toContain('Content-Disposition: form-data; name="file"; filename="报告.pdf"')
    const parsed = multipartFile({ boundary }, uploaded.bytes, '报告.pdf')
    expect(parsed.file).toEqual(Buffer.concat(body))
  })

  it('accepts an empty file and rejects a body that exceeds the declared size', async () => {
    const seen: Buffer[] = []
    const { service, connectionKey } = await createService(withWebSession(async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === '/api/v1/knowledge/space/7/info') {
        return Response.json({ status_code: 200, data: {} })
      }
      if (url.pathname === '/api/v1/knowledge/upload/7') {
        seen.push(await collect(init?.body as AsyncIterable<Uint8Array>))
        return Response.json({
          status_code: 200,
          data: { file_path: '/tmp/uploaded/empty.txt', file_name: 'empty.txt', repeat: false }
        })
      }
      throw new Error(`Unexpected request: ${url.pathname}`)
    }))

    expect(await service.workDeliverableUpload(
      { connectionKey, spaceId: 7, fileName: 'empty.txt', sizeBytes: 0 },
      chunksOf([])
    )).toMatchObject({ upload: { fileName: 'empty.txt' } })
    expect(seen[0]?.toString('latin1')).toContain('filename="empty.txt"')

    const tooLarge = await service.workDeliverableUpload(
      { connectionKey, spaceId: 7, fileName: 'empty.txt', sizeBytes: 4 },
      chunksOf([Buffer.from('hello')])
    ).catch((error: unknown) => error)
    expect(isWorkDeliverableError(tooLarge)).toBe(true)
    if (isWorkDeliverableError(tooLarge)) {
      expect(tooLarge.code).toBe('BODY_TOO_LARGE')
      expect(tooLarge.status).toBe(413)
    }

    const short = await service.workDeliverableUpload(
      { connectionKey, spaceId: 7, fileName: 'empty.txt', sizeBytes: 4 },
      chunksOf([Buffer.from('he')])
    ).catch((error: unknown) => error)
    expect(isWorkDeliverableError(short)).toBe(true)
    if (isWorkDeliverableError(short)) expect(short.code).toBe('INVALID_REQUEST')
  })

  it('streams through the injected transport with the signed session headers', async () => {
    const seen: { url: string, headers: Record<string, string>, bytes: Buffer }[] = []
    const uploadImpl: EnterpriseUpload = async (url, init) => {
      const chunks: Uint8Array[] = []
      for await (const chunk of init.body) chunks.push(chunk)
      seen.push({ url, headers: init.headers, bytes: Buffer.concat(chunks) })
      return {
        status: 200,
        header: () => undefined,
        text: JSON.stringify({
          status_code: 200,
          data: { file_path: '/tmp/uploaded/a.txt', file_name: 'a.txt', repeat: false }
        })
      }
    }
    const { service, connectionKey } = await createService(withWebSession(async (input) => {
      const url = new URL(String(input))
      if (url.pathname === '/api/v1/knowledge/space/7/info') {
        return Response.json({ status_code: 200, data: {} }, {
          headers: { 'x-management-tenant': 'tenant-3' }
        })
      }
      throw new Error(`Unexpected request: ${url.pathname}`)
    }), undefined, uploadImpl)

    const result = await service.workDeliverableUpload(
      { connectionKey, spaceId: 7, fileName: 'a.txt', sizeBytes: 3 },
      chunksOf([Buffer.from('abc')])
    )
    expect(result).toEqual({
      upload: { filePath: '/tmp/uploaded/a.txt', fileName: 'a.txt', repeat: false }
    })
    expect(seen).toHaveLength(1)
    expect(seen[0]?.url).toBe('http://127.0.0.1:45678/api/v1/knowledge/upload/7')
    expect(seen[0]?.headers.cookie).toBe(`access_token_cookie=${cookie}`)
    expect(seen[0]?.headers['x-management-tenant']).toBe('tenant-3')
    expect(seen[0]?.headers['content-length']).toBeUndefined()
    expect(seen[0]?.headers['content-type']).toMatch(/^multipart\/form-data; boundary=/u)
    expect(seen[0]?.bytes.toString('utf8')).toContain('name="file"; filename="a.txt"')
  })

  it('maps a rejected streamed upload to UPLOAD_FAILED', async () => {
    const uploadImpl: EnterpriseUpload = async () => ({
      status: 500,
      header: () => undefined,
      text: JSON.stringify({ error: 'boom' })
    })
    const { service, connectionKey } = await createService(withWebSession(async (input) => {
      const url = new URL(String(input))
      if (url.pathname === '/api/v1/knowledge/space/7/info') {
        return Response.json({ status_code: 200, data: {} })
      }
      throw new Error(`Unexpected request: ${url.pathname}`)
    }), undefined, uploadImpl)

    const failure = await service.workDeliverableUpload(
      { connectionKey, spaceId: 7, fileName: 'a.txt', sizeBytes: 3 },
      chunksOf([Buffer.from('abc')])
    ).catch((error: unknown) => error)
    expect(isWorkDeliverableError(failure)).toBe(true)
    if (isWorkDeliverableError(failure)) {
      expect(failure.code).toBe('UPLOAD_FAILED')
      expect(failure.status).toBe(500)
    }
  })

  it('streams through the real fetch implementation with an exact content length', async () => {
    const received: Buffer[] = []
    let requestHeaders: IncomingHttpHeaders = {}
    const server = createServer((request, response) => {
      if (request.url === '/api/v1/dsh/web-session') {
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ cookie, expires_in: 300 }))
        return
      }
      if (request.url === '/api/v1/knowledge/space/7/info') {
        response.writeHead(200, {
          'content-type': 'application/json',
          'x-management-tenant': 'tenant-3'
        })
        response.end(JSON.stringify({ status_code: 200, data: {} }))
        return
      }
      if (request.url === '/api/v1/knowledge/upload/7') {
        requestHeaders = request.headers
        request.on('data', (chunk) => received.push(Buffer.from(chunk)))
        request.on('end', () => {
          response.writeHead(200, { 'content-type': 'application/json' })
          response.end(JSON.stringify({
            status_code: 200,
            data: { file_path: '/tmp/uploaded/x.bin', file_name: 'x.bin', repeat: false }
          }))
        })
        return
      }
      response.writeHead(404)
      response.end()
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })
    cleanups.push(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    })
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('The test server did not listen.')
    const { service, connectionKey } = await createService(
      createEnterpriseFetch(globalThis.fetch),
      `http://127.0.0.1:${address.port}`
    )
    const file = Buffer.alloc(256 * 1024, 7)
    const result = await service.workDeliverableUpload(
      { connectionKey, spaceId: 7, fileName: 'payload.bin', sizeBytes: file.length },
      chunksOf([file.subarray(0, 1024), file.subarray(1024)])
    )
    expect(result).toMatchObject({ upload: { fileName: 'x.bin' } })
    const bytes = Buffer.concat(received)
    expect(requestHeaders['content-length']).toBe(String(bytes.length))
    expect(requestHeaders['x-management-tenant']).toBe('tenant-3')
    expect(bytes.includes(file.subarray(0, 64))).toBe(true)
    expect(bytes.length).toBeGreaterThan(file.length)
  })

  it('aborts a streaming upload, maps upstream failures, and validates the size limit', async () => {
    let mode: 'ok' | 'forbidden' = 'ok'
    const { service, connectionKey } = await createService(withWebSession(async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === '/api/v1/knowledge/space/7/info') {
        return Response.json({ status_code: 200, data: {} })
      }
      if (url.pathname === '/api/v1/knowledge/upload/7') {
        if (mode === 'forbidden') {
          await collect(init?.body as AsyncIterable<Uint8Array>)
          return new Response('cookie=secret /home/user/private', { status: 403 })
        }
        await collect(init?.body as AsyncIterable<Uint8Array>)
        return Response.json({ status_code: 200, data: { file_path: '/tmp/x', file_name: 'x', repeat: false } })
      }
      throw new Error(`Unexpected request: ${url.pathname}`)
    }))

    mode = 'forbidden'
    const forbidden = await service.workDeliverableUpload(
      { connectionKey, spaceId: 7, fileName: 'x', sizeBytes: 1 },
      chunksOf([Buffer.from('x')])
    ).catch((error: unknown) => error)
    expect(isWorkDeliverableError(forbidden)).toBe(true)
    if (isWorkDeliverableError(forbidden)) {
      expect(forbidden.code).toBe('UPLOAD_FAILED')
      expect(forbidden.status).toBe(403)
      expect(forbidden.message).not.toContain('secret')
      expect(forbidden.message).not.toContain('/home/user')
    }

    await expect(service.workDeliverableUpload(
      {
        connectionKey,
        spaceId: 7,
        fileName: 'x',
        sizeBytes: WORK_DELIVERABLE_MAX_UPLOAD_BYTES + 1
      },
      chunksOf([])
    )).rejects.toMatchObject({ code: 'BODY_TOO_LARGE', status: 413 })

    const controller = new AbortController()
    async function* aborting(): AsyncGenerator<Uint8Array> {
      yield Buffer.from('a')
      controller.abort(new WorkDeliverableError('CANCELLED', 'The save request was cancelled.', 499))
      yield Buffer.from('b')
    }
    const cancelled = await service.workDeliverableUpload(
      { connectionKey, spaceId: 7, fileName: 'x', sizeBytes: 2 },
      aborting(),
      controller.signal
    ).catch((error: unknown) => error)
    expect(isWorkDeliverableError(cancelled)).toBe(true)
    if (isWorkDeliverableError(cancelled)) expect(cancelled.code).toBe('CANCELLED')
  })
})

describe('Work deliverable request and multipart validation', () => {
  it('only accepts complete, unique upload queries and bounded sizes', () => {
    const tokenQuery = new URLSearchParams({
      connectionKey: 'connection-key',
      spaceId: '7',
      fileName: '报告.pdf',
      sessionId: 'session-1'
    })
    expect(parseWorkDeliverableUploadQuery(tokenQuery)).toEqual({
      connectionKey: 'connection-key',
      spaceId: 7,
      fileName: '报告.pdf',
      sessionId: 'session-1'
    })
    expect(() => parseWorkDeliverableUploadQuery(new URLSearchParams({
      connectionKey: 'connection-key',
      spaceId: '0',
      fileName: 'x',
      sessionId: 'session-1'
    }))).toThrow('space')
    expect(() => parseWorkDeliverableUploadQuery(new URLSearchParams({
      connectionKey: 'connection-key',
      spaceId: '7',
      fileName: '../x',
      sessionId: 'session-1'
    }))).toThrow('safely')
    const extra = new URLSearchParams(tokenQuery)
    extra.set('destination', 'https://other.test')
    expect(() => parseWorkDeliverableUploadQuery(extra)).toThrow('invalid')
    const duplicate = new URLSearchParams(tokenQuery)
    duplicate.append('spaceId', '8')
    expect(() => parseWorkDeliverableUploadQuery(duplicate)).toThrow('invalid')
    expect(() => parseWorkDeliverableUploadRequest({
      connectionKey: 'connection-key',
      spaceId: 7,
      fileName: 'x',
      sizeBytes: WORK_DELIVERABLE_MAX_UPLOAD_BYTES + 1
    })).toThrow('too large')
  })

  it('streams empty, byte-boundary and over-limit files without buffering', async () => {
    const empty = createWorkDeliverableMultipart({
      fileName: 'empty.txt',
      sizeBytes: 0,
      body: chunksOf([]),
      boundary: 'testboundary123'
    })
    const emptyBytes = await collect(empty.body)
    expect(emptyBytes.length).toBe(empty.contentLength)
    expect(emptyBytes.toString('latin1')).toBe(
      '--testboundary123\r\n' +
      'Content-Disposition: form-data; name="file"; filename="empty.txt"\r\n' +
      'Content-Type: application/octet-stream\r\n\r\n' +
      '\r\n--testboundary123--\r\n'
    )

    const data = Buffer.from('quarterly report')
    const multipart = createWorkDeliverableMultipart({
      fileName: 'report.final.v2.pdf',
      sizeBytes: data.length,
      body: chunksOf([...data].map((byte) => Uint8Array.of(byte))),
      boundary: 'testboundary123'
    })
    const bytes = await collect(multipart.body)
    const parsed = multipartFile(multipart, bytes, 'report.final.v2.pdf')
    expect(parsed.file).toEqual(data)
    expect(bytes.length).toBe(multipart.contentLength)

    const over = createWorkDeliverableMultipart({
      fileName: 'report.pdf',
      sizeBytes: 4,
      body: chunksOf([Buffer.from('hello')]),
      boundary: 'testboundary123'
    })
    await expect(collect(over.body)).rejects.toMatchObject({ code: 'BODY_TOO_LARGE', status: 413 })

    const controller = new AbortController()
    controller.abort(new WorkDeliverableError('CANCELLED', 'Cancelled.', 499))
    const aborted = createWorkDeliverableMultipart({
      fileName: 'report.pdf',
      sizeBytes: 1,
      body: chunksOf([Buffer.from('x')]),
      boundary: 'testboundary123',
      signal: controller.signal
    })
    await expect(collect(aborted.body)).rejects.toMatchObject({ code: 'CANCELLED' })
  })

  it('escapes quotes in the multipart filename and rejects unsafe names', () => {
    const multipart = createWorkDeliverableMultipart({
      fileName: 'report"final".pdf',
      sizeBytes: 0,
      body: chunksOf([]),
      boundary: 'testboundary123'
    })
    expect(multipart.contentLength).toBeGreaterThan(0)
    return collect(multipart.body).then((bytes) => {
      expect(bytes.toString('latin1')).toContain('filename="report%22final%22.pdf"')
    })
  })
})
