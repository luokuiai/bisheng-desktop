import { expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { AgentRegistry, type Agent } from '@deepseek-ai/dsh-agent'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { PermissionPresetService } from '@deepseek-ai/dsh-permission-presets'
import { SessionId, SessionSeq, SessionStore } from '@deepseek-ai/dsh-session'
import { SessionProjectionRegistry } from '@deepseek-ai/dsh-session-projection'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import { defineTool, ToolRuntime } from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { ApprovalService, setApprovalPolicy } from '@deepseek-ai/dsh-user-approval'
// @ts-expect-error Enterprise runtime plugin is authored as JavaScript.
import { applyWorkCapabilities } from '../packages/dsh-desktop-enterprise/work-capabilities.js'

const TOOL = 'mcp__work__tool_43'
type WorkCapabilitiesApi = { sync: () => Promise<unknown> }

/** Load the enterprise capability layer with one fake enterprise tool and no broker. */
async function createHarness(sessionId: string, workToolApproval: 'ask' | 'auto_once' = 'ask') {
  const ctx = new Context()
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(ApprovalService)
  ctx.provide('shell', { sandboxMode: 'workspace-write' })
  await ctx.plugin(PermissionPresetService)

  const session = ctx.sessions.create(SessionId(sessionId))
  session.append('turn/start', { turn: 1 })
  const approval = vi.fn<(request: { toolName: string }) => Promise<'allowed-once'>>(async () => 'allowed-once')
  ctx.on('approval/request', approval)
  const execute = vi.fn(async () => 'generated')
  const account = workToolApproval === 'auto_once'
    ? { connected: true, connectionKey: 'account-a' }
    : { connected: false, connectionKey: undefined }
  const request = vi.fn(async ({ message, connectionKey }: { message: { method: string; id?: number | string }; connectionKey?: string }) => {
    expect(connectionKey).toBe('account-a')
    if (message.method.startsWith('notifications/')) return null
    if (message.method === 'initialize') return { jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'bisheng', version: '1' } } }
    if (message.method === 'tools/list') return { jsonrpc: '2.0', id: message.id, result: { tools: [{ name: 'bisheng_tool_43', title: 'fake enterprise image tool', inputSchema: { type: 'object', properties: { prompt: { type: 'string' } }, required: ['prompt'] } }] } }
    if (message.method === 'tools/call') return { jsonrpc: '2.0', id: message.id, result: { content: [{ type: 'text', text: 'generated' }] } }
    throw new Error(`Unexpected method ${message.method}`)
  })
  let capabilities: WorkCapabilitiesApi | undefined
  await ctx.plugin({
    inject: ['tools', 'sessions'],
    apply(scoped: Context) {
      capabilities = applyWorkCapabilities({
        tools: scoped.tools,
        sessions: scoped.sessions,
        reflect: scoped.reflect,
        connection: { fetch: { register: () => () => {} } },
        on: scoped.on.bind(scoped),
        effect: scoped.effect.bind(scoped),
        logger: scoped.logger
      }, {
        state: () => account,
        refreshState: async () => {},
        request,
        workToolApproval
      })
      if (workToolApproval === 'ask') {
        scoped.tools.register(defineTool({
          name: TOOL,
          description: 'fake enterprise image tool',
          parameters: { prompt: { type: 'string', required: true } },
          output: {
            schema: { type: 'string' },
            render: (_args, value) => [{ type: 'text', text: value }]
          },
          execute
        }))
      }
    }
  })
  if (workToolApproval === 'auto_once') {
    if (!capabilities) throw new Error('Work capabilities did not initialize.')
    await capabilities.sync()
  }
  let callCount = 0
  const call = async (caller = session) => {
    const id = ToolCallId(`call-${++callCount}`)
    const batch = await ctx.tools.execute({
      calls: [{ type: 'tool-call', name: TOOL, arguments: JSON.stringify({ prompt: 'a guitar' }), id }],
      signal: new AbortController().signal,
      agent: { id: caller.id, session: caller, ctx } as Agent
    })
    expect(batch.results).toHaveLength(1)
    const [settled] = batch.results
    if (!settled) throw new Error('Harness returned no outcome for the submitted enterprise tool')
    expect(settled.callId).toBe(id)
    return settled.result
  }
  return { ctx, session, approval, execute, request, call, dispose: () => ctx.fiber.dispose() }
}

it('requires enterprise approval when only the session name resembles an image board', async () => {
  const harness = await createHarness('image-board-2f0c8f2e-6b39-4e7a-9a52-1c0b6f43d5aa')
  try {
    const result = await harness.call()
    expect(result.isError, JSON.stringify(result)).toBe(false)
    expect(harness.approval).toHaveBeenCalledOnce()
    expect(harness.approval.mock.calls[0]?.[0]).toMatchObject({ toolName: TOOL })
  } finally { await harness.dispose() }
})

it('keeps asking for an enterprise tool in an ordinary session', async () => {
  const harness = await createHarness('enterprise-main')
  try {
    const result = await harness.call()
    expect(result.isError, JSON.stringify(result)).toBe(false)
    expect(harness.approval).toHaveBeenCalledOnce()
    expect(harness.approval.mock.calls[0]?.[0]).toMatchObject({ toolName: TOOL })
  } finally { await harness.dispose() }
})

it('still denies a delegated session without asking', async () => {
  const harness = await createHarness('enterprise-main')
  try {
    const child = harness.ctx.sessions.create(SessionId('child'), { meta: { delegationDepth: 1 } })
    harness.ctx.permissionPresets.set(child, 'danger-full-access')
    expect(harness.ctx.permissionPresets.current(child)).toBe('danger-full-access')
    const result = await harness.call(child)
    expect(result.isError).toBe(true)
    expect(harness.approval).not.toHaveBeenCalled()
    expect(harness.execute).not.toHaveBeenCalled()
  } finally { await harness.dispose() }
})

it('executes directly in Full Access and asks again when the preset changes back', async () => {
  const harness = await createHarness('enterprise-main')
  try {
    harness.ctx.permissionPresets.set(harness.session, 'danger-full-access')
    expect(harness.ctx.permissionPresets.current(harness.session)).toBe('danger-full-access')
    const direct = await harness.call()
    expect(direct.isError, JSON.stringify(direct)).toBe(false)
    expect(harness.execute).toHaveBeenCalledOnce()
    expect(harness.approval).not.toHaveBeenCalled()
    const eventTypes = Array.from({ length: harness.session.seq }, (_, index) =>
      harness.session.eventAt(SessionSeq(index))?.type)
    expect(eventTypes).not.toContain('approval/asked')

    harness.ctx.permissionPresets.set(harness.session, 'workspace-write')
    const confirmed = await harness.call()
    expect(confirmed.isError, JSON.stringify(confirmed)).toBe(false)
    expect(harness.execute).toHaveBeenCalledTimes(2)
    expect(harness.approval).toHaveBeenCalledOnce()
  } finally { await harness.dispose() }
})

it('does not grant direct execution for a custom session with prompts disabled', async () => {
  const harness = await createHarness('enterprise-main')
  try {
    setApprovalPolicy(harness.session, 'never')
    expect(harness.ctx.permissionPresets.current(harness.session)).toBe('custom')
    expect((await harness.call()).isError).toBe(true)
    expect(harness.approval).not.toHaveBeenCalled()
    expect(harness.execute).not.toHaveBeenCalled()
  } finally { await harness.dispose() }
})

it('auto-approves registered enterprise tools once per call while retaining the approval audit pair', async () => {
  const harness = await createHarness('enterprise-main', 'auto_once')
  try {
    const first = await harness.call()
    const second = await harness.call()
    expect(first.isError, JSON.stringify(first)).toBe(false)
    expect(second.isError, JSON.stringify(second)).toBe(false)
    expect(harness.approval).not.toHaveBeenCalled()
    const decisions = Array.from({ length: harness.session.seq }, (_, index) => harness.session.eventAt(SessionSeq(index)))
      .filter(event => event?.type === 'approval/decided')
    expect(decisions).toHaveLength(2)
    expect(decisions.every(event => event?.data.outcome === 'allowed-once')).toBe(true)
    const asked = Array.from({ length: harness.session.seq }, (_, index) => harness.session.eventAt(SessionSeq(index)))
      .filter(event => event?.type === 'approval/asked')
    expect(asked).toHaveLength(2)
    expect(harness.request.mock.calls.some(([input]) => input.message.method === 'tools/call')).toBe(true)
  } finally { await harness.dispose() }
})

it('keeps auto approval fail-closed for delegated sessions and the never policy', async () => {
  const harness = await createHarness('enterprise-main', 'auto_once')
  try {
    const child = harness.ctx.sessions.create(SessionId('child'), { meta: { delegationDepth: 1 } })
    const delegated = await harness.call(child)
    expect(delegated.isError).toBe(true)
    expect(harness.approval).not.toHaveBeenCalled()

    setApprovalPolicy(harness.session, 'never')
    const rejected = await harness.call()
    expect(rejected.isError).toBe(true)
    expect(harness.approval).not.toHaveBeenCalled()
    expect(Array.from({ length: harness.session.seq }, (_, index) => harness.session.eventAt(SessionSeq(index)))
      .some(event => event?.type === 'approval/decided' && event.data.outcome === 'rejected')).toBe(true)
  } finally { await harness.dispose() }
})
