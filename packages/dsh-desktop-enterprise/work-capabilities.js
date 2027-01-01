import { createMcpToolDefinition } from '@deepseek-ai/dsh-mcp-client'
import { createWorkMcpSession, readMcpPages } from './work-mcp.js'

const PREFIX = 'mcp__work__'
const LEGACY_PREFIX = 'mcp__bisheng__'
const brandFreeToolName = name => {
  if (typeof name !== 'string') return name
  const raw = name.startsWith(PREFIX) ? name.slice(PREFIX.length)
    : name.startsWith(LEGACY_PREFIX) ? name.slice(LEGACY_PREFIX.length) : name
  return raw.startsWith('bisheng_tool_') ? `tool_${raw.slice('bisheng_tool_'.length)}` : raw
}
const canonicalClientToolName = name => `${PREFIX}${brandFreeToolName(name)}`
const isEnterpriseClientToolName = name => typeof name === 'string' && (name.startsWith(PREFIX) || name.startsWith(LEGACY_PREFIX))
/** Account-bound enterprise tools; no credential reaches Agent context. */
export function applyWorkCapabilities(ctx, { request, state, refreshState, workToolApproval = 'ask' }) {
  let generation = 0, connectionKey, stopped = false, syncing, refreshing, ready = false
  let signature = '', disposeTools = [], pickerTools = []
  const toolNames = new Map()
  const approvalToolNames = new Set()
  let lifetime = new AbortController()
  const mcpSession = createWorkMcpSession(request)
  let failedSync
  const assertAccount = key => {
    const account = state()
    if (stopped || !account.connected || account.connectionKey !== key) throw new Error('Enterprise account changed.')
  }
  const mainSession = exec => {
    const session = exec.agent?.session
    return session && (session.header?.delegationDepth ?? 0) === 0 && ctx.sessions.get(session.id) === session
  }
  let preparedTurns = new WeakMap()
  const clear = () => {
    preparedTurns = new WeakMap()
    failedSync = undefined
    generation++
    mcpSession.close()
    lifetime.abort()
    lifetime = new AbortController()
    for (const dispose of disposeTools) dispose()
    disposeTools = []; pickerTools = []; signature = ''; connectionKey = undefined; ready = false
    toolNames.clear(); approvalToolNames.clear()
  }
  const rpc = async (key, signal, use) => {
    assertAccount(key)
    const result = await mcpSession.use(key, lifetime.signal, signal, use)
    assertAccount(key)
    return result
  }
  const synchronize = async (attempt) => {
    if (stopped) throw new Error('Enterprise capability synchronization stopped.')
    const started = generation
    // A direct Web account read can synchronously request a warmup. Publish
    // the in-flight promise first so that nested syncs join this attempt.
    await Promise.resolve().then(refreshState)
    if (stopped || generation !== started) throw new Error('Enterprise capability synchronization expired.')
    const account = state()
    if (!account.connected || !account.connectionKey) { clear(); return }
    if (connectionKey && connectionKey !== account.connectionKey) { clear(); attempt.generation = generation }
    const key = account.connectionKey, epoch = generation
    const catalog = await rpc(key, undefined, async client => ({ tools: await readMcpPages(params => client.listTools(params, { cacheMode: 'bypass' }), 'tools') }))
    if (generation !== epoch || stopped) throw new Error('Enterprise capability synchronization expired.')
    const nextSignature = JSON.stringify([key, catalog])
    if (signature === nextSignature) { ready = true; return }
    const names = new Set()
    const definitions = catalog.tools.map(tool => {
      const rawName = tool.name
      if (typeof rawName !== 'string' || !rawName.trim() || rawName.length > 128) throw new Error('Invalid enterprise tool name.')
      const name = brandFreeToolName(rawName)
      if (!name.trim() || names.has(name)) throw new Error('Invalid enterprise tool name.')
      names.add(name)
      return createMcpToolDefinition(ctx, {
        name: PREFIX + name, rawName, description: [tool.title, tool.description].filter(value => typeof value === 'string' && value.trim()).filter((value, index, values) => values.indexOf(value) === index).join(' — ') || PREFIX + name,
        inputSchema: tool.inputSchema,
        call: async (args, exec) => {
          if (!mainSession(exec)) throw new Error('An active main Work task is required.')
          await refreshState()
          if (generation !== epoch) throw new Error('Enterprise capability authorization expired.')
          return rpc(key, exec.signal, client => client.callTool({ name: rawName, arguments: args }, { signal: exec.signal, timeout: 65_000 }))
        }
      })
    })
    for (const dispose of disposeTools) dispose()
    disposeTools = []
    try { for (const definition of definitions) disposeTools.push(ctx.tools.register(definition)) }
    catch (error) { clear(); throw error }
    toolNames.clear(); approvalToolNames.clear()
    for (const tool of catalog.tools) {
      const clientName = PREFIX + brandFreeToolName(tool.name)
      approvalToolNames.add(clientName)
      const id = tool._meta?.['work.tool_id'] ?? tool._meta?.['bisheng.tool_id']
      if (Number.isSafeInteger(id) && id > 0) toolNames.set(id, clientName)
    }
    pickerTools = catalog.tools.map(tool => ({ name: PREFIX + brandFreeToolName(tool.name), label: tool.title || brandFreeToolName(tool.name), description: tool.description || '' }))
    connectionKey = key; signature = nextSignature; ready = true
  }
  const sync = ({ force = false } = {}) => {
    // State reads and the Work screen can ask repeatedly. Only an explicit refresh
    // downloads the catalog again after the current account is ready.
    if (!force && ready && connectionKey === state().connectionKey) return Promise.resolve()
    if (syncing) return syncing
    // Ordinary account reads can be frequent. Retain a failed attempt briefly
    // so unsupported servers cannot trigger a request loop; explicit refresh retries.
    const key = state().connectionKey
    if (!force && failedSync && failedSync.key === key && Date.now() < failedSync.until) return Promise.reject(failedSync.error)
    const attempt = { generation }
    syncing = synchronize(attempt).catch(error => {
      // An expired attempt must not clear a later account's state.
      if (generation === attempt.generation) {
        clear()
        failedSync = { key, error, until: Date.now() + 30_000 }
      }
      throw error
    }).finally(() => { syncing = undefined })
    return syncing
  }
  // A request already in flight may have read the catalog before a saved toggle.
  // Join it, then start a fresh read shared by callers at this boundary.
  const refresh = async () => {
    preparedTurns = new WeakMap()
    ready = false
    const operation = (async () => {
      if (syncing) await syncing.catch(() => undefined)
      await sync({ force: true })
    })()
    refreshing = operation
    try { await operation } finally { if (refreshing === operation) refreshing = undefined }
  }
  const turnIdentity = (agent, key) => `${agent?.phase?.kind === 'running' ? agent.phase.turn : ''}:${key}`
  ctx.on('system-prompt/prepare', async ({ agent, signal }) => {
    const account = state()
    if (mainSession({ agent }) && account.connected) {
      signal?.throwIfAborted()
      const expectedTurn = account.connectionKey ? turnIdentity(agent, account.connectionKey) : ''
      if (signal && expectedTurn && connectionKey === account.connectionKey && preparedTurns.get(signal) === expectedTurn) {
        return
      }
      try {
        await refresh()
        if (signal && connectionKey) preparedTurns.set(signal, turnIdentity(agent, connectionKey))
      } catch (error) {
        signal?.throwIfAborted()
        // Catalog failures do not block unrelated conversations.
        ctx.logger.warn('Enterprise Work capabilities: %s', error.message)
      }
      signal?.throwIfAborted()
    }
  })

  // The picker and submission validator use the same fresh permission-filtered
  // catalog as native registration. References contain an account fingerprint,
  // keeping a draft owned by the account that selected its tools.
  ctx.connection.fetch.register({
    path: '/api/enterprise.work-tools', methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      try {
        const text = await request.text()
        if (text.length > 16384) throw new Error('Tool selection is too large.')
        const body = JSON.parse(text)
        if (!body || typeof body !== 'object' || Object.keys(body).some(key => !['operation', 'names', 'connectionKey'].includes(key))) throw new Error('Invalid tool request.')
        if (!['catalog', 'validate', 'refresh'].includes(body.operation)) throw new Error('Unknown tool operation.')
        // Opening the picker repeats the full MCP handshake. Reuse the catalog warmed
        // at sign-in; validation and explicit refresh still read the server again.
        if (body.operation === 'catalog') {
          if (refreshing) await refreshing.catch(() => undefined)
          const current = ready && connectionKey === state().connectionKey
          if (!current) {
            if (syncing) await syncing
            if (!(ready && connectionKey === state().connectionKey)) await sync()
          }
        } else await refresh()
        if (body.operation === 'refresh') return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } })
        assertAccount(connectionKey)
        if (!connectionKey) throw new Error('Connect your enterprise account in Settings.')
        if (body.operation === 'validate') {
          if (body.connectionKey !== connectionKey) throw new Error('Enterprise account changed. Select tools again.')
          if (!Array.isArray(body.names) || body.names.length > 50 || body.names.some(name => typeof name !== 'string' || !pickerTools.some(tool => tool.name === canonicalClientToolName(name)))) throw new Error('A selected tool is unavailable. Enable it in Tools & Skills or update your selection.')
          return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } })
        }
        return Response.json({ tools: pickerTools, connectionKey }, { headers: { 'cache-control': 'no-store' } })
      } catch (error) { return Response.json({ error: error.message }, { status: 400 }) }
    }
  })

  ctx.tools.guard(exec => exec.name.startsWith(PREFIX) && !mainSession(exec) ? 'Enterprise tools require an active main Work task.' : undefined)
  ctx.on('approval/request', async (request, next) => {
    const account = state()
    if (
      workToolApproval === 'auto_once'
      && ready
      && account.connected
      && connectionKey === account.connectionKey
      && isEnterpriseClientToolName(request.toolName)
      && approvalToolNames.has(canonicalClientToolName(request.toolName))
      && mainSession(request)
    ) return 'allowed-once'
    return next()
  }, { prepend: true })
  ctx.on('tools/pre-execute', async (exec, next) => {
    if (!exec.name.startsWith(PREFIX)) return next()
    if (!mainSession(exec)) return { kind: 'deny', reason: 'Enterprise tools require an active main Work task.' }
    const decision = await next()
    if (decision.kind !== 'allow') return decision
    if (ctx.reflect?.get('permissionPresets')?.current(exec.agent.session) === 'danger-full-access') return decision
    return { kind: 'ask', reason: 'Use the enterprise tool with the displayed arguments.',
      displayReason: { en: 'Run this enterprise tool with these arguments?', zh: '使用这些参数调用企业工具？' } }
  })
  void sync().catch(error => ctx.logger.warn('Enterprise Work capabilities: %s', error.message))
  ctx.effect(() => async () => {
    stopped = true; clear()
  })
  // Resolve numeric bundle dependencies against a fresh catalog, never guess an invocation name.
  return { sync, refresh, clear, resolveToolName: async id => { await sync(); return toolNames.get(id) } }
}
