import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:https'
import { createServer as createProxy, type RequestListener } from 'node:http'
import { connect, type Socket } from 'node:net'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { CancellationToken, type ProgressInfo } from 'builder-util-runtime'
import { afterEach, expect, it, vi } from 'vitest'
import { downloadUpdateHttp1, withUpdaterHttp1Download } from '../src/main/update/http1-download'

vi.mock('node:tls', async importOriginal => {
  const tls = await importOriginal<typeof import('node:tls')>()
  const fs = await import('node:fs')
  return { ...tls, getCACertificates: () => [fs.readFileSync(new URL('./fixtures/update-http1/server.crt', import.meta.url), 'utf8')] }
})

// Public, throwaway localhost certificate/key; never used by the application.
const credentials = {
  key: readFileSync(new URL('./fixtures/update-http1/server.key', import.meta.url)),
  cert: readFileSync(new URL('./fixtures/update-http1/server.crt', import.meta.url))
}
const payload = Buffer.alloc(256 * 1024, 97)
const sha512 = createHash('sha512').update(payload).digest('base64')
const cleanup: Array<() => Promise<void>> = []
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close()
})

async function listen(server: Server | ReturnType<typeof createProxy>) {
  const sockets = new Set<Socket>()
  server.on('connection', socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)) })
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  cleanup.push(async () => {
    for (const socket of sockets) socket.destroy()
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Expected a TCP test server')
  return address.port
}

async function fixture(handler: RequestListener = (_request, response) => {
  response.writeHead(200, { 'content-length': payload.length })
  response.end(payload)
}) {
  const port = await listen(createServer(credentials, handler))
  const directory = await mkdtemp(join(tmpdir(), 'update-http1-'))
  cleanup.unshift(() => rm(directory, { recursive: true, force: true }))
  return {
    url: new URL(`https://127.0.0.1:${port}/setup.exe`),
    destination: join(directory, 'setup.exe'),
    session: { resolveProxy: vi.fn(async () => 'DIRECT') },
    options: { cancellationToken: new CancellationToken(), sha512 }
  }
}

it('streams the whole installer over HTTP/1.1, reports progress and verifies SHA-512', async () => {
  const protocols: string[] = []
  const f = await fixture((request, response) => {
    protocols.push(request.httpVersion)
    response.writeHead(200, { 'content-length': payload.length })
    response.end(payload)
  })
  const progress: ProgressInfo[] = []
  await expect(downloadUpdateHttp1(f.url, f.destination, { ...f.options, onProgress: info => progress.push(info) }, f.session)).resolves.toBe(f.destination)
  expect(await readFile(f.destination)).toEqual(payload)
  expect(protocols).toEqual(['1.1'])
  expect(progress.at(-1)).toMatchObject({ percent: 100, transferred: payload.length, total: payload.length })
  expect(f.options.cancellationToken.listenerCount('cancel')).toBe(0)
})

it('rejects checksum failures and insecure initial or redirected URLs', async () => {
  const f = await fixture()
  await expect(downloadUpdateHttp1(f.url, f.destination, { ...f.options, sha512: createHash('sha512').update('wrong').digest('base64') }, f.session)).rejects.toMatchObject({ code: 'ERR_CHECKSUM_MISMATCH' })
  const insecure = new URL(f.url)
  insecure.protocol = 'http:'
  await expect(downloadUpdateHttp1(insecure, f.destination, f.options, f.session)).rejects.toThrow('require HTTPS')
  const redirect = await fixture((_request, response) => {
    response.writeHead(302, { location: insecure.href })
    response.end()
  })
  await expect(downloadUpdateHttp1(redirect.url, redirect.destination, redirect.options, redirect.session)).rejects.toThrow('require HTTPS')
})

it('strips credentials on cross-origin redirects and downloads the verified file', async () => {
  const received: Array<{ auth?: string; cookie?: string }> = []
  const target = await fixture((request, response) => {
    received.push({ auth: request.headers.authorization, cookie: request.headers.cookie })
    response.writeHead(200, { 'content-length': payload.length })
    response.end(payload)
  })
  const source = await fixture((_request, response) => { response.writeHead(302, { location: target.url.href }); response.end() })
  await downloadUpdateHttp1(source.url, source.destination, { ...source.options, headers: { authorization: 'Bearer fixture', cookie: 'fixture=1' } }, source.session)
  expect(received).toEqual([{ auth: undefined, cookie: undefined }])
  expect(await readFile(source.destination)).toEqual(payload)
})

it.each(['PROXY', 'HTTPS'] as const)('honors the updater session %s proxy route', async kind => {
  const target = await fixture()
  let tunnels = 0
  const proxy = kind === 'HTTPS' ? createServer(credentials) : createProxy()
  proxy.on('connect', (_request, client, head) => {
    tunnels += 1
    const upstream = connect(Number(target.url.port), '127.0.0.1', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) upstream.write(head)
      client.pipe(upstream).pipe(client)
    })
    upstream.on('error', () => client.destroy())
    client.on('error', () => upstream.destroy())
    client.on('close', () => upstream.destroy())
  })
  const proxyPort = await listen(proxy)
  target.session.resolveProxy.mockResolvedValue(`${kind} 127.0.0.1:${proxyPort}`)
  await downloadUpdateHttp1(target.url, target.destination, target.options, target.session)
  expect(tunnels).toBe(1)
  expect(await readFile(target.destination)).toEqual(payload)
})

it('cancels a transfer without reporting a downloaded installer', async () => {
  const token = new CancellationToken()
  const f = await fixture((_request, response) => {
    response.writeHead(200, { 'content-length': payload.length })
    response.write(payload.subarray(0, 1024))
    token.cancel()
  })
  await expect(downloadUpdateHttp1(f.url, f.destination, { ...f.options, cancellationToken: token }, f.session)).rejects.toThrow('cancelled')
  expect(token.listenerCount('cancel')).toBe(0)
})

it('resumes an interrupted stream at the bytes actually written and verifies the assembled file', async () => {
  const ranges: Array<string | undefined> = []
  const resumed = vi.fn()
  let attempts = 0
  const f = await fixture((request, response) => {
    attempts += 1
    ranges.push(request.headers.range)
    if (attempts === 1) {
      response.writeHead(200, { 'content-length': payload.length })
      response.write(payload.subarray(0, payload.length / 2))
      setTimeout(() => response.destroy(), 50)
      return
    }
    const start = Number(request.headers.range?.match(/^bytes=(\d+)-\d+$/u)?.[1])
    response.writeHead(206, {
      'content-length': payload.length - start,
      'content-range': `bytes ${start}-${payload.length - 1}/${payload.length}`
    })
    response.end(payload.subarray(start))
  })
  const progress: ProgressInfo[] = []
  await downloadUpdateHttp1(f.url, f.destination, { ...f.options, onProgress: info => progress.push(info) }, f.session, resumed)
  expect(resumed).toHaveBeenCalledOnce()
  expect(resumed.mock.calls[0]?.[0]).toBeGreaterThan(0)
  const offset = Number(resumed.mock.calls[0]?.[0])
  expect(ranges).toEqual(['bytes=0-524287', `bytes=${offset}-${offset + 524287}`])
  expect(await readFile(f.destination)).toEqual(payload)
  expect(progress.at(-1)).toMatchObject({ transferred: payload.length, total: payload.length, percent: 100 })
})

it('restarts safely when the server ignores Range instead of duplicating the prefix', async () => {
  let attempts = 0
  const f = await fixture((_request, response) => {
    attempts += 1
    response.writeHead(200, { 'content-length': payload.length })
    if (attempts === 1) {
      response.write(payload.subarray(0, payload.length / 2))
      setTimeout(() => response.destroy(), 50)
    } else response.end(payload)
  })
  await downloadUpdateHttp1(f.url, f.destination, f.options, f.session)
  expect(attempts).toBe(2)
  expect(await readFile(f.destination)).toEqual(payload)
})

it('rejects an inconsistent Content-Range rather than assembling the wrong bytes', async () => {
  const f = await fixture((_request, response) => {
    response.writeHead(206, { 'content-range': `bytes 10-19/${payload.length}`, 'content-length': 10 })
    response.end(payload.subarray(10, 20))
  })
  await expect(downloadUpdateHttp1(f.url, f.destination, f.options, f.session)).rejects.toThrow('invalid download byte range')
})

it('bounds recovery when every connection is interrupted', async () => {
  let attempts = 0
  const f = await fixture((_request, response) => { attempts += 1; response.destroy() })
  await expect(downloadUpdateHttp1(f.url, f.destination, f.options, f.session)).rejects.toBeInstanceOf(Error)
  expect(attempts).toBe(4)
}, 15_000)

it('cancels recovery backoff before another network request starts', async () => {
  let attempts = 0
  const f = await fixture((_request, response) => { attempts += 1; response.destroy() })
  await expect(downloadUpdateHttp1(f.url, f.destination, f.options, f.session, () => {
    f.options.cancellationToken.cancel()
  })).rejects.toThrow('cancelled')
  expect(attempts).toBe(1)
  expect(f.options.cancellationToken.listenerCount('cancel')).toBe(0)
})

it('assembles bounded ranges and reports progress against the complete file size', async () => {
  const large = Buffer.alloc(1280 * 1024, 98)
  const ranges: string[] = []
  const connections = new Set<Socket>()
  const f = await fixture((request, response) => {
    connections.add(request.socket)
    const range = request.headers.range ?? ''
    ranges.push(range)
    const match = /^bytes=(\d+)-(\d+)$/u.exec(range)
    const start = Number(match?.[1])
    const end = Math.min(Number(match?.[2]), large.length - 1)
    response.writeHead(206, { 'content-range': `bytes ${start}-${end}/${large.length}`, 'content-length': end - start + 1 })
    response.end(large.subarray(start, end + 1))
  })
  const progress: number[] = []
  await downloadUpdateHttp1(f.url, f.destination, {
    ...f.options, sha512: createHash('sha512').update(large).digest('base64'), onProgress: info => progress.push(info.percent)
  }, f.session)
  expect(ranges).toEqual(['bytes=0-524287', 'bytes=524288-1048575', 'bytes=1048576-1572863'])
  expect(progress).toEqual([40, 80, 100])
  expect(connections.size).toBe(1)
  expect(await readFile(f.destination)).toEqual(large)
})

it('restores the native NSIS transport after success or failure', async () => {
  for (const fail of [false, true]) {
    const original = vi.fn(async () => 'native')
    const updater = { httpExecutor: { download: original } }
    const action = withUpdaterHttp1Download(updater, { resolveProxy: async () => 'DIRECT' }, async () => {
      expect(updater.httpExecutor.download).not.toBe(original)
      if (fail) throw new Error('Signature rejected')
      return ['verified.exe']
    })
    if (fail) await expect(action).rejects.toThrow('Signature rejected')
    else await expect(action).resolves.toEqual(['verified.exe'])
    expect(updater.httpExecutor.download).toBe(original)
  }
})
