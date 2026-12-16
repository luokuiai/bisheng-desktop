import type { ClientRequest, ClientRequestConstructorOptions } from 'electron'

const DEFAULT_MAX_RESPONSE_BYTES = 2 * 1024 * 1024

export interface EnterpriseUploadResult {
  status: number
  header(name: string): string | undefined
  text: string
}

export interface EnterpriseUploadInit {
  headers: Record<string, string>
  body: AsyncIterable<Uint8Array>
  signal?: AbortSignal
  maxResponseBytes?: number
}

export type EnterpriseUpload = (url: string, init: EnterpriseUploadInit) => Promise<EnterpriseUploadResult>

/**
 * Chromium's fetch rejects a streamed request body (`net::ERR_INVALID_ARGUMENT`
 * in Electron 43), and it owns `Content-Length`, so a large upload cannot use
 * the fetch path. `net.request` with chunked framing keeps the same network
 * stack while streaming chunks from the caller.
 */
export function createElectronEnterpriseUpload(
  createRequest: (options: ClientRequestConstructorOptions) => ClientRequest
): EnterpriseUpload {
  return (url, init) => new Promise<EnterpriseUploadResult>((resolve, reject) => {
    const limit = init.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES
    const request = createRequest({ method: 'POST', url })
    request.chunkedEncoding = true
    for (const [name, value] of Object.entries(init.headers)) {
      // Chromium rejects a caller-supplied length for a streamed body.
      if (name.toLowerCase() !== 'content-length') request.setHeader(name, value)
    }
    let settled = false
    const finish = <T>(callback: (value: T) => void, value: T): void => {
      if (settled) return
      settled = true
      init.signal?.removeEventListener('abort', onAbort)
      callback(value)
    }
    const fail = (error: unknown): void => {
      finish(reject, error instanceof Error ? error : new Error(String(error)))
    }
    function onAbort(): void {
      request.abort()
      fail(init.signal?.reason ?? Object.assign(new Error('The knowledge upload was aborted.'), { name: 'AbortError' }))
    }
    if (init.signal?.aborted) {
      onAbort()
      return
    }
    init.signal?.addEventListener('abort', onAbort, { once: true })
    request.on('error', fail)
    request.on('response', (response) => {
      const chunks: Buffer[] = []
      let bytes = 0
      response.on('data', (chunk: Buffer) => {
        if (settled) return
        bytes += chunk.length
        if (bytes > limit) {
          request.abort()
          fail(new Error('The knowledge upload response is too large.'))
          return
        }
        chunks.push(chunk)
      })
      response.on('end', () => {
        finish(resolve, {
          status: response.statusCode,
          header(name: string) {
            const key = Object.keys(response.headers)
              .find(candidate => candidate.toLowerCase() === name.toLowerCase())
            const value = key === undefined ? undefined : response.headers[key]
            return Array.isArray(value) ? value.join(', ') : value
          },
          text: Buffer.concat(chunks).toString('utf8')
        })
      })
      response.on('error', fail)
      response.on('aborted', () => fail(new Error('The knowledge upload response was interrupted.')))
    })
    void (async () => {
      try {
        for await (const chunk of init.body) {
          if (settled) return
          init.signal?.throwIfAborted()
          await new Promise<void>((written) => { request.write(Buffer.from(chunk), undefined, written) })
        }
        if (!settled) request.end()
      } catch (error) {
        request.abort()
        fail(error)
      }
    })()
  })
}
