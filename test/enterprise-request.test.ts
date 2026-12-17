import { describe, expect, it, vi } from 'vitest'
import { requestJson } from '../packages/dsh-desktop-enterprise/contract.js'
import { requestEnterpriseJson, requestEnterpriseStream } from '../packages/dsh-desktop-enterprise/desktop/enterprise-request'

it('keeps the network error code and uses neutral copy for streaming and JSON transport failures', async () => {
  const fetchImpl = vi.fn(async () => { throw new TypeError('Failed to fetch') })
  const base = 'https://platform.example.com'
  const expected = { message: 'Could not reach the enterprise platform.', code: 'network_error' }
  await expect(requestEnterpriseStream(fetchImpl, base, '/api/v1/dsh/responses', { body: {}, accessToken: 'test-access-token' }))
    .rejects.toMatchObject(expected)
  await expect(requestEnterpriseJson(fetchImpl, base, '/api/v1/dsh/config', { uncertainOnTransport: true }))
    .rejects.toMatchObject({ ...expected, uncertain: true })
})

it('uses the same network error copy in the enterprise plugin transport', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'))
  try {
    await expect(requestJson('https://platform.example.com', '/api/v1/dsh/config')).rejects.toMatchObject({
      message: 'Could not reach the enterprise platform.',
      code: 'network_error'
    })
  } finally {
    fetchMock.mockRestore()
  }
})

describe('enterprise stream conversation metadata', () => {
  it.each(['/api/v1/dsh/chat/completions', '/api/v1/dsh/responses'])(
    'projects legacy attribution into the body for %s without changing model input', async (path) => {
      const messages = [{ role: 'user', content: 'hello' }]
      const body = { model: 'bisheng:42', stream: true, ...(path.endsWith('/responses') ? { input: messages } : { messages }) }
      const attribution = { 'x-dsh-conversation-id': 'session-1', 'x-dsh-request-purpose': 'chat' }
      const fetchImpl = vi.fn(async (_input: string, _init?: RequestInit) => new Response())
      await requestEnterpriseStream(fetchImpl, 'https://platform.example.com', path, {
        body, attribution, accessToken: 'test-access-token'
      })
      const init = fetchImpl.mock.calls[0]?.[1]
      expect(JSON.parse(String(init?.body))).toEqual({ ...body, audit_context: { conversation_id: 'session-1' } })
      expect(new Headers(init?.headers).get('x-dsh-conversation-id')).toBe('session-1')
      expect(body).not.toHaveProperty('audit_context')
    }
  )

  it('preserves body metadata and prefers its conversation ID over the header', async () => {
    const body = { model: 'bisheng:42', audit_context: { conversation_id: 'body-session', purpose: 'compaction' } }
    const fetchImpl = vi.fn(async (_input: string, _init?: RequestInit) => new Response())
    await requestEnterpriseStream(fetchImpl, 'https://platform.example.com', '/api/v1/dsh/responses', {
      body, attribution: { 'x-dsh-conversation-id': 'header-session' }, accessToken: 'test-access-token'
    })
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toEqual(body)
  })

  it('adds a missing conversation ID without dropping other audit metadata', async () => {
    const body = { model: 'bisheng:42', audit_context: { purpose: 'session-title' } }
    const fetchImpl = vi.fn(async (_input: string, _init?: RequestInit) => new Response())
    await requestEnterpriseStream(fetchImpl, 'https://platform.example.com', '/api/v1/dsh/responses', {
      body, attribution: { 'x-dsh-conversation-id': 'session-2' }, accessToken: 'test-access-token'
    })
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toEqual({
      ...body, audit_context: { purpose: 'session-title', conversation_id: 'session-2' }
    })
  })

  it('does not fabricate a conversation ID for requests without a session', async () => {
    const body = { model: 'bisheng:42', stream: true }
    const fetchImpl = vi.fn(async (_input: string, _init?: RequestInit) => new Response())
    await requestEnterpriseStream(fetchImpl, 'https://platform.example.com', '/api/v1/dsh/responses', {
      body, attribution: { 'user-agent': 'test-harness' }, accessToken: 'test-access-token'
    })
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toEqual(body)
  })

  it('keeps a stable ID across repeated calls and isolates different conversations', async () => {
    const fetchImpl = vi.fn(async (_input: string, _init?: RequestInit) => new Response())
    for (const conversationId of ['session-1', 'session-1', 'session-2']) {
      await requestEnterpriseStream(fetchImpl, 'https://platform.example.com', '/api/v1/dsh/responses', {
        body: { model: 'bisheng:42' }, attribution: { 'x-dsh-conversation-id': conversationId }, accessToken: 'test-access-token'
      })
    }
    expect(fetchImpl.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).audit_context.conversation_id))
      .toEqual(['session-1', 'session-1', 'session-2'])
  })

  it.each([null, [], 'invalid'])('rejects malformed audit context %j before sending', async (auditContext) => {
    const fetchImpl = vi.fn(async (_input: string, _init?: RequestInit) => new Response())
    await expect(requestEnterpriseStream(fetchImpl, 'https://platform.example.com', '/api/v1/dsh/responses', {
      body: { model: 'bisheng:42', audit_context: auditContext },
      attribution: { 'x-dsh-conversation-id': 'session-1' }, accessToken: 'test-access-token'
    })).rejects.toThrow('audit context must be a JSON object')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

it('classifies truncated responses without retrying writes or masking permission denials', async () => {
  for (const status of [200, 403]) {
    const fetchImpl = vi.fn(async () => new Response(new ReadableStream({
      start(controller) { controller.error(new DOMException('timeout', 'TimeoutError')) }
    }), { status }))
    await expect(requestEnterpriseJson(fetchImpl, 'https://platform.example.com', '/api/v1/dsh/profile', {
      method: 'POST', body: {}, uncertainOnTransport: true
    })).rejects.toMatchObject(status === 403
      ? { status, code: 'request_failed', uncertain: false, message: 'TanTan-AI rejected the request (403).' }
      : { code: 'network_error', type: 'timeout', uncertain: true })
    expect(fetchImpl).toHaveBeenCalledOnce()
  }
})
