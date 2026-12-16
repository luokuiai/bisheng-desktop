import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Agent, request } from 'node:https'
import type { IncomingMessage, OutgoingHttpHeaders } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { getCACertificates, type ConnectionOptions } from 'node:tls'
import { HttpsProxyAgent } from 'https-proxy-agent'
import { CancellationError, HttpExecutor, ProgressCallbackTransform, type DownloadOptions } from 'builder-util-runtime'
import type { Session } from 'electron'

type UpdateNetworkSession = Pick<Session, 'resolveProxy'>
interface DownloadExecutor {
  download(url: URL, destination: string, options: DownloadOptions): Promise<string>
}
const DOWNLOAD_SEGMENT_BYTES = 512 * 1024

function assertHttps(url: URL): void {
  if (url.protocol !== 'https:' || !url.href.startsWith(`${url.origin}/`)) {
    throw new Error('Update downloads and redirects require HTTPS without embedded credentials.')
  }
}

function proxyAgent(proxy: string): Agent | HttpsProxyAgent<string> {
  const route = proxy.split(';')[0]?.trim()
  if (route === 'DIRECT') return new Agent({ keepAlive: true, maxSockets: 1 })
  const match = /^(PROXY|HTTPS) (\S+)$/u.exec(route ?? '')
  if (!match) throw new Error('The updater HTTP/1.1 fallback requires a direct or HTTP(S) proxy route.')
  if (match[1] === 'HTTPS') {
    return new HttpsProxyAgent<'https:'>(new URL(`https://${match[2]}`), {
      keepAlive: true, maxSockets: 1,
      ALPNProtocols: ['http/1.1'], ca: [...getCACertificates('default'), ...getCACertificates('system')]
    })
  }
  return new HttpsProxyAgent<'http:'>(new URL(`http://${match[2]}`), { keepAlive: true, maxSockets: 1 })
}

/** A streaming HTTP/1.1 fallback used only after Chromium's update transfer fails. */
export async function downloadUpdateHttp1(url: URL, destination: string, options: DownloadOptions, session: UpdateNetworkSession, resuming?: (offset: number) => void): Promise<string> {
  assertHttps(url)
  if (!options.sha512) throw new Error('The updater HTTP/1.1 fallback requires a SHA-512 digest.')
  const controller = new AbortController()
  const cancel = (): void => controller.abort()
  if (options.cancellationToken.cancelled) throw new CancellationError()
  options.cancellationToken.on('cancel', cancel)
  const originalHeaders: OutgoingHttpHeaders = { ...options.headers }
  for (const key of Object.keys(originalHeaders)) {
    if (['host', 'range', 'if-range'].includes(key.toLowerCase())) delete originalHeaders[key]
  }
  let totalSize: number | undefined
  const agents = new Map<string, Agent | HttpsProxyAgent<string>>()
  const transfer = async (offset: number): Promise<void> => {
    let current = url
    const requestedEnd = offset + DOWNLOAD_SEGMENT_BYTES - 1
    // Keep each fallback response bounded; the gateway has reset long-lived
    // full-file streams even after renegotiating HTTP/1.1.
    let headers: OutgoingHttpHeaders = { ...originalHeaders, range: `bytes=${offset}-${requestedEnd}` }
    for (let redirects = 0; redirects <= 10; redirects += 1) {
      assertHttps(current)
      const route = await session.resolveProxy(current.href)
      let agent = agents.get(route)
      if (!agent) {
        agent = proxyAgent(route)
        agents.set(route, agent)
      }
      let response: IncomingMessage | undefined
      try {
        if (options.cancellationToken.cancelled) throw new CancellationError()
        response = await new Promise<IncomingMessage>((resolve, reject) => {
          const tlsOptions: ConnectionOptions = {
            ALPNProtocols: ['http/1.1'],
            // Keep corporate roots installed in the OS available to the fallback.
            ca: [...getCACertificates('default'), ...getCACertificates('system')]
          }
          const req = request(current, { ...tlsOptions, method: 'GET', headers, agent, signal: controller.signal }, resolve)
          req.once('error', reject)
          req.setTimeout(60_000, () => req.destroy(Object.assign(new Error('The update download timed out.'), { code: 'ETIMEDOUT' })))
          req.end()
        })
        const status = response.statusCode ?? 0
        if (status >= 300 && status < 400 && response.headers.location) {
          if (redirects === 10) throw new Error('Too many update download redirects.')
          const next = new URL(response.headers.location, current)
          assertHttps(next)
          const redirectedHeaders = HttpExecutor.prepareRedirectUrlOptions(next.href, {
            protocol: current.protocol, hostname: current.hostname, port: current.port,
            path: current.pathname + current.search, headers
          }).headers
          if (redirectedHeaders && 'length' in redirectedHeaders) throw new Error('Unexpected update redirect headers.')
          headers = redirectedHeaders ?? {}
          current = next
          continue
        }
        let start = offset
        let responseSize = Number(response.headers['content-length'])
        if (status === 206) {
          const range = /^bytes (\d+)-(\d+)\/(\d+)$/u.exec(response.headers['content-range'] ?? '')
          const rangeStart = Number(range?.[1]), rangeEnd = Number(range?.[2]), rangeTotal = Number(range?.[3])
          if (!range || ![rangeStart, rangeEnd, rangeTotal].every(Number.isSafeInteger) ||
              rangeStart !== offset || rangeEnd < rangeStart || rangeEnd >= rangeTotal ||
              rangeEnd !== Math.min(requestedEnd, rangeTotal - 1) ||
              (totalSize !== undefined && rangeTotal !== totalSize) ||
              (Number.isFinite(responseSize) && responseSize !== rangeEnd - rangeStart + 1)) {
            throw new Error('The update server returned an invalid download byte range.')
          }
          totalSize = rangeTotal
          responseSize = rangeEnd - rangeStart + 1
        } else if (status === 200) {
          // A server may ignore Range. Restart instead of appending a second copy.
          start = 0
          totalSize = Number.isSafeInteger(responseSize) && responseSize > 0 ? responseSize : undefined
        } else {
          throw new Error(`The update download failed (HTTP ${status}).`)
        }
        const completeSize = totalSize
        const report = options.onProgress
        const progress = report && completeSize && responseSize > 0
          ? [new ProgressCallbackTransform(responseSize, options.cancellationToken, info => report({
            ...info, total: completeSize, transferred: start + info.transferred,
            percent: (start + info.transferred) / completeSize * 100
          }))] : []
        await pipeline([
          response, ...progress, createWriteStream(destination, { flags: start > 0 ? 'a' : 'w' })
        ], { signal: controller.signal })
        if (Number.isSafeInteger(responseSize) && responseSize > 0 && (await stat(destination)).size !== start + responseSize) {
          throw Object.assign(new Error('The update transfer ended before the complete file arrived.'), { code: 'ERR_STREAM_PREMATURE_CLOSE' })
        }
        return
      } catch (error) {
        // Discard the failed pool and TLS session cache before resolving a new
        // connection; keep-alive is useful only while the stream is healthy.
        agent.destroy()
        agents.delete(route)
        throw error
      } finally {
        response?.destroy()
      }
    }
    throw new Error('Too many update download redirects.')
  }
  try {
    let offset = 0
    let resumes = 0
    for (;;) {
      try {
        const previousOffset = offset
        await transfer(offset)
        offset = (await stat(destination)).size
        if (totalSize === undefined || offset === totalSize) break
        if (offset <= previousOffset) throw new Error('The update server returned no additional download bytes.')
      } catch (error) {
        if (options.cancellationToken.cancelled || resumes >= 3 || !(error instanceof Error) ||
            !('code' in error) || !['ECONNRESET', 'ETIMEDOUT', 'ERR_STREAM_PREMATURE_CLOSE', 'EPIPE'].includes(String(error.code))) throw error
        resumes += 1
        try {
          offset = (await stat(destination)).size
        } catch (fileError) {
          if (!(fileError instanceof Error) || !('code' in fileError) || fileError.code !== 'ENOENT') throw fileError
          offset = 0
        }
        if (totalSize !== undefined && offset === totalSize) break
        resuming?.(offset)
        await delay(1_000 * 2 ** (resumes - 1), undefined, { signal: controller.signal })
      }
    }
    // Hash the assembled file, including resumed segments, before NSIS/DMG
    // staging or signature verification can mark it as downloaded.
    const hash = createHash('sha512')
    for await (const chunk of createReadStream(destination, { signal: controller.signal })) hash.update(chunk)
    if (hash.digest('base64') !== options.sha512) {
      throw Object.assign(new Error('The downloaded update failed SHA-512 verification.'), { code: 'ERR_CHECKSUM_MISMATCH' })
    }
    return destination
  } catch (error) {
    if (options.cancellationToken.cancelled) throw new CancellationError()
    throw error
  } finally {
    for (const agent of agents.values()) agent.destroy()
    options.cancellationToken.removeListener('cancel', cancel)
  }
}

function isDownloadExecutor(value: unknown): value is DownloadExecutor {
  return typeof value === 'object' && value !== null && 'download' in value && typeof value.download === 'function'
}

/** Preserve NSIS's own download task, signature verification and staging lifecycle. */
export async function withUpdaterHttp1Download<T>(updater: unknown, session: UpdateNetworkSession, download: () => Promise<T>, resuming?: (offset: number) => void): Promise<T> {
  // electron-updater 6.8's runtime exposes this executor, but omits it from its
  // declarations. Validate only this narrow capability at the adapter boundary.
  const executor = typeof updater === 'object' && updater !== null && 'httpExecutor' in updater ? updater.httpExecutor : undefined
  if (!isDownloadExecutor(executor)) throw new Error('The installed updater does not expose the expected download transport.')
  const original = executor.download
  executor.download = (url, destination, options) => downloadUpdateHttp1(url, destination, options, session, resuming)
  try {
    return await download()
  } finally {
    executor.download = original
  }
}
