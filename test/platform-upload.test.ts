import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import type { ClientRequest, IncomingMessage } from 'electron'
import { createElectronEnterpriseUpload } from '../packages/dsh-desktop-enterprise/desktop/platform-upload'

class FakeRequest extends EventEmitter {
  chunkedEncoding = false
  readonly headers: Record<string, string> = {}
  readonly written: Buffer[] = []
  ended = false
  aborted = false

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value
  }

  write(chunk: Buffer, _encoding?: string, callback?: () => void): void {
    this.written.push(Buffer.from(chunk))
    queueMicrotask(() => callback?.())
  }

  end(): void {
    this.ended = true
  }

  abort(): void {
    this.aborted = true
  }
}

function fakeResponse(status: number, chunks: string[], headers: Record<string, string[]> = {}): EventEmitter {
  const response = Object.assign(new EventEmitter(), { statusCode: status, headers })
  queueMicrotask(() => {
    for (const chunk of chunks) response.emit('data', Buffer.from(chunk))
    response.emit('end')
  })
  return response
}

async function* bodyOf(values: string[]): AsyncGenerator<Uint8Array> {
  for (const value of values) yield Buffer.from(value)
}

function uploaderFor(request: FakeRequest) {
  return createElectronEnterpriseUpload(() => request as unknown as ClientRequest)
}

describe('Electron enterprise upload transport', () => {
  it('streams the body with chunked framing and drops the caller content-length', async () => {
    const request = new FakeRequest()
    request.end = () => {
      request.ended = true
      request.emit('response', fakeResponse(200, ['{"status_code":200,"data":{"ok":true}}'], {
        'x-management-tenant': ['tenant-9']
      }) as unknown as IncomingMessage)
    }
    const result = await uploaderFor(request)('https://example.test/upload', {
      headers: { cookie: 'a=b', 'content-type': 'multipart/form-data; boundary=x', 'content-length': '99' },
      body: bodyOf(['one', 'two'])
    })
    expect(request.chunkedEncoding).toBe(true)
    expect(request.headers['content-length']).toBeUndefined()
    expect(request.headers.cookie).toBe('a=b')
    expect(request.written.map(chunk => chunk.toString('utf8'))).toEqual(['one', 'two'])
    expect(result.status).toBe(200)
    expect(result.header('X-Management-Tenant')).toBe('tenant-9')
    expect(JSON.parse(result.text)).toEqual({ status_code: 200, data: { ok: true } })
  })

  it('resolves non-2xx responses so the service can map the status', async () => {
    const request = new FakeRequest()
    request.end = () => {
      request.ended = true
      request.emit('response', fakeResponse(413, ['{"error":"too large"}']) as unknown as IncomingMessage)
    }
    const result = await uploaderFor(request)('https://example.test/upload', {
      headers: {},
      body: bodyOf(['x'])
    })
    expect(result.status).toBe(413)
  })

  it('aborts the request when the signal fires', async () => {
    const request = new FakeRequest()
    const controller = new AbortController()
    const pending = uploaderFor(request)('https://example.test/upload', {
      headers: {},
      body: bodyOf(['x']),
      signal: controller.signal
    })
    controller.abort(new Error('stop'))
    await expect(pending).rejects.toThrow('stop')
    expect(request.aborted).toBe(true)
  })

  it('rejects a response above the configured limit', async () => {
    const request = new FakeRequest()
    request.end = () => {
      request.ended = true
      request.emit('response', fakeResponse(200, ['{"data":"', 'x'.repeat(64), '" }']) as unknown as IncomingMessage)
    }
    await expect(uploaderFor(request)('https://example.test/upload', {
      headers: {},
      body: bodyOf(['x']),
      maxResponseBytes: 32
    })).rejects.toThrow('too large')
  })
})
