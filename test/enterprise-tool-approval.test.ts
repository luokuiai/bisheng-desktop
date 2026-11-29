/** 企业工具审批：图像生成画板会话免二次询问，普通会话仍询问，委派会话拒绝。 */
import { expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import { ToolRuntime } from '@deepseek-ai/dsh-tools'
import { Session, SessionId } from '@deepseek-ai/dsh-session'
// @ts-expect-error Enterprise runtime plugin is authored as JavaScript.
import { applyWorkCapabilities } from '../packages/dsh-desktop-enterprise/work-capabilities.js'

const TOOL = 'mcp__bisheng__bisheng_tool_43'

/** Load the enterprise capability layer with one fake enterprise tool and no broker. */
async function createHarness(sessionId: string) {
  const ctx = new Context(), forks: any[] = []
  for (const plugin of [SystemPrompt, ToolRuntime]) { const fork = ctx.plugin(plugin as any, {}); await fork; forks.push(fork) }
  const session = Session.create(SessionId(sessionId) as any)
  const agent = { id: session.id, session }
  const approval = vi.fn(async (_request: any) => 'allowed-once')
  ctx.provide('approval', { request: approval } as any)
  const fork = ctx.plugin({
    inject: ['tools'],
    apply(scoped: Context) {
      applyWorkCapabilities({
        tools: scoped.tools,
        sessions: { get: (id: string) => (id === session.id ? session : undefined) },
        connection: { fetch: { register: () => () => {} } },
        on: scoped.on.bind(scoped),
        effect: scoped.effect.bind(scoped),
        logger: scoped.logger
      }, {
        state: () => ({ connected: false, connectionKey: undefined }),
        refreshState: async () => {},
        request: async () => { throw new Error('no broker in this test') }
      })
      scoped.tools.register({
        name: TOOL,
        description: 'fake enterprise image tool',
        parameters: { type: 'object', properties: { prompt: { type: 'string' } }, required: ['prompt'] },
        output: {
          schema: { type: 'object', properties: { content: { type: 'array', items: {} } }, required: ['content'], additionalProperties: false },
          render: (_args: unknown, value: any) => value.content
        },
        execute: async () => ({ content: [{ type: 'text', text: 'generated' }] })
      } as any)
    }
  })
  await fork
  forks.push(fork)
  const call = (caller = agent) => ctx.tools.execute({
    name: TOOL, arguments: { prompt: 'a guitar' }, callId: 'call-1' as any,
    signal: new AbortController().signal, agent: caller as any
  })
  return {
    approval, call,
    dispose: async () => { for (const disposed of forks.reverse()) await disposed.dispose() }
  }
}

it('skips the enterprise approval for an image board session', async () => {
  const harness = await createHarness('image-board-2f0c8f2e-6b39-4e7a-9a52-1c0b6f43d5aa')
  try {
    const result = await harness.call()
    expect(result.isError, JSON.stringify(result)).toBe(false)
    expect(harness.approval).not.toHaveBeenCalled()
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
    const result = await harness.call({ id: 'child', session: { id: 'child', header: { delegationDepth: 1 } } } as any)
    expect(result.isError).toBe(true)
    expect(harness.approval).not.toHaveBeenCalled()
  } finally { await harness.dispose() }
})
