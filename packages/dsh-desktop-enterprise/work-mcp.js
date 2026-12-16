import { Client } from '@modelcontextprotocol/client'

/** MCP SDK transport over the authenticated, fixed-operation Desktop broker. */
export class WorkBrokerTransport {
  constructor(request, connectionKey, signal) {
    this.request = request
    this.connectionKey = connectionKey
    this.controller = new AbortController()
    this.inFlight = new Map()
    this.signal = signal ? AbortSignal.any([signal, this.controller.signal]) : this.controller.signal
  }
  async start() { this.signal.throwIfAborted() }
  setProtocolVersion(version) { this.protocolVersion = version }
  async send(message, options) {
    // Abort the matching in-flight HTTP call locally when the SDK cancels a request;
    // stateless upstream calls have no separate server session for cancellation notifications.
    if (message.method === 'notifications/cancelled') {
      const requestId = message.params?.requestId
      if (requestId !== undefined) this.inFlight.get(requestId)?.abort()
      return
    }
    const perRequest = message.id !== undefined ? new AbortController() : undefined
    if (perRequest) this.inFlight.set(message.id, perRequest)
    const signals = [this.signal]
    if (perRequest) signals.push(perRequest.signal)
    if (options?.requestSignal) signals.push(options.requestSignal)
    const signal = signals.length === 1 ? this.signal : AbortSignal.any(signals)
    try {
      signal.throwIfAborted()
      const response = await this.request({ connectionKey: this.connectionKey, message,
        ...(this.protocolVersion ? { protocolVersion: this.protocolVersion } : {}) }, signal)
      signal.throwIfAborted()
      if (response) this.onmessage?.(response)
    } finally {
      if (perRequest && this.inFlight.get(message.id) === perRequest) this.inFlight.delete(message.id)
    }
  }
  async close() {
    this.controller.abort()
    for (const controller of this.inFlight.values()) controller.abort()
    this.inFlight.clear()
    this.onclose?.()
  }
}

export async function withWorkMcp(request, connectionKey, signal, use) {
  const client = new Client({ name: 'bisheng-desktop-work', version: '1.0.0' })
  const transport = new WorkBrokerTransport(request, connectionKey, signal)
  try {
    await client.connect(transport)
    return await use(client)
  } finally { await client.close() }
}

function awaitWithSignal(promise, signal) {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(signal.reason ?? new DOMException('This operation was aborted', 'AbortError'))
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new DOMException('This operation was aborted', 'AbortError'))
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      value => { signal.removeEventListener('abort', onAbort); resolve(value) },
      error => { signal.removeEventListener('abort', onAbort); reject(error) }
    )
  })
}

/** Reuse one initialized MCP client per active enterprise connection lifetime. */
export function createWorkMcpSession(request) {
  let active = null
  const evictEntry = (entry, force = false) => {
    if (!entry) return
    entry.evicted = true
    if (active === entry) active = null
    if (force || entry.inFlight === 0) {
      void entry.client.close().catch(() => undefined)
    }
  }
  return {
    async use(connectionKey, lifetimeSignal, requestSignal, fn) {
      requestSignal?.throwIfAborted()
      lifetimeSignal?.throwIfAborted()
      if (active && (active.evicted || active.connectionKey !== connectionKey || active.lifetimeSignal !== lifetimeSignal || active.transport.signal.aborted)) {
        evictEntry(active, true)
      }
      let entry = active
      if (!entry) {
        const client = new Client({ name: 'bisheng-desktop-work', version: '1.0.0' })
        const transport = new WorkBrokerTransport(request, connectionKey, lifetimeSignal)
        entry = {
          connectionKey,
          lifetimeSignal,
          client,
          transport,
          inFlight: 0,
          evicted: false,
          ready: client.connect(transport).catch(error => {
            evictEntry(entry, true)
            throw error
          })
        }
        active = entry
      }
      await awaitWithSignal(entry.ready, requestSignal)
      requestSignal?.throwIfAborted()
      lifetimeSignal?.throwIfAborted()
      entry.inFlight += 1
      try {
        return await fn(entry.client)
      } catch (error) {
        // Evict the shared client so subsequent calls reconnect cleanly, without
        // aborting sibling concurrent tool calls currently sharing this entry.
        if (!requestSignal?.aborted) evictEntry(entry, false)
        throw error
      } finally {
        entry.inFlight -= 1
        if (entry.evicted && entry.inFlight === 0) {
          void entry.client.close().catch(() => undefined)
        }
      }
    },
    close() {
      evictEntry(active, true)
    }
  }
}

/** Complete pagination with cursor-cycle and catalog-size bounds. */
export async function readMcpPages(fetchPage, field) {
  const rows = [], cursors = new Set()
  let cursor
  do {
    const page = await fetchPage(cursor ? { cursor } : undefined)
    if (!Array.isArray(page[field])) throw new Error('Invalid enterprise capability catalog.')
    rows.push(...page[field])
    if (rows.length > 5000) throw new Error('Enterprise capability catalog exceeds the limit.')
    cursor = page.nextCursor
    if (cursor && (typeof cursor !== 'string' || cursors.has(cursor))) throw new Error('Invalid enterprise catalog cursor.')
    cursors.add(cursor)
  } while (cursor)
  return rows
}
