import { Context } from '@deepseek-ai/cordis'
import { AgentRegistry } from '@deepseek-ai/dsh-agent'
import { AgentLoop } from '@deepseek-ai/dsh-agent-loop'
import { createUserMessage, LlmRuntime } from '@deepseek-ai/dsh-llm'
import { SessionId, SessionStore } from '@deepseek-ai/dsh-session'
import { SessionProjectionRegistry } from '@deepseek-ai/dsh-session-projection'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import * as nativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import * as todoPlugin from '@deepseek-ai/dsh-tool-todo'
import { defineTool, ToolRuntime } from '@deepseek-ai/dsh-tools'
import { describe, expect, it } from 'vitest'
import * as desktopPlugin from '../packages/dsh-desktop-client-ui/index.js'
import { EnterpriseLlmAdapter } from '../packages/dsh-desktop-enterprise/openai.js'

const stale = [
  { content: 'Write the report', status: 'in_progress' },
  { content: 'Verify the report', status: 'pending' }
]
const complete = stale.map(todo => ({ ...todo, status: 'completed' }))
const partial = [complete[0], stale[1]]
const reminderSource = 'desktop-todo-reconciliation'

function stream(delta, finishReason) {
  const chunk = (delta, finish_reason) => 'data: ' + JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })
  return new Response([chunk(delta, null), chunk({}, finishReason), 'data: [DONE]'].join('\n\n') + '\n\n', {
    headers: { 'content-type': 'text/event-stream' }
  })
}

const answer = () => stream({ content: 'The report is ready.' }, 'stop')
const checked = () => stream({ content: 'Checklist reviewed.' }, 'stop')
const toolCall = (name, args, id) => stream({
  tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }]
}, 'tool_calls')
const write = (todos, id = 'call_plan') => () => toolCall('todo_write', { todos }, id)

async function runTurn(replies, { desktop = true, origin } = {}) {
  const ctx = new Context()
  const events = []
  const requests = []
  try {
    for (const service of [SessionStore, SessionProjectionRegistry, AgentRegistry, SystemPrompt, ToolRuntime, LlmRuntime, AgentLoop]) {
      await ctx.plugin(service)
    }
    await ctx.plugin(nativeToolRegistry)
    await ctx.plugin(todoPlugin, { allowParallelInProgress: false })
    if (desktop) {
      ctx.provide('agentPresets', { register: async () => () => {} })
      await ctx.plugin(desktopPlugin)
    }
    ctx.on('session/event', (_session, event) => { events.push(event) })
    ctx.tools.register(defineTool({
      name: 'finish_work', description: 'Conclude the turn without another model request.',
      parameters: {},
      output: { schema: { type: 'boolean' }, render: () => [{ type: 'text', text: 'Done' }] },
      async execute(_args, execution) {
        execution.concludeTurn()
        return true
      }
    }))

    ctx.llm.registerAdapter(['fixture'], new EnterpriseLlmAdapter({
      providerName: () => 'Fixture', connectionKey: () => 'todo-fixture',
      models: () => [{ id: 'bisheng:1', display_name: 'Fixture', capabilities: { streaming: true, tools: true } }],
      request: async request => {
        const reply = replies[requests.length]
        requests.push(request)
        return reply ? reply(handle.agent) : new Response('Unexpected model request', { status: 400 })
      }
    }))
    const handle = await ctx.agents.create({
      sessionId: SessionId('todo-fixture'),
      ...(origin ? { meta: { origin } } : {}),
      agentOptions: { provider: 'fixture', model: 'bisheng:1' }
    })
    try {
      handle.agent.followup(createUserMessage({
        source: { kind: 'user' }, content: [{ type: 'text', text: 'Write and verify a report.' }]
      }))
      await handle.agent.whenIdle()
      return {
        events,
        requestCount: requests.length,
        todos: ctx.sessionProjections.snapshot(handle.agent.session, ['todos']).values.todos,
        reminders: events.filter(event => event.type === 'user/message' && event.data.source.kind === reminderSource),
        end: events.find(event => event.type === 'turn/end')?.data.reason?.kind
      }
    } finally {
      await handle.dispose()
    }
  } finally {
    await ctx.fiber.dispose()
  }
}

describe('Work todo reconciliation in the stock AgentLoop', () => {
  it('reproduces successful turns leaving a stale list without the desktop hook', async () => {
    const turn = await runTurn([write(stale), answer], { desktop: false })
    expect(turn).toMatchObject({ requestCount: 2, todos: stale, reminders: [], end: 'completed' })
  })

  it.each([
    { label: 'all items verified', todos: complete },
    { label: 'some items still pending', todos: partial }
  ])('records the model’s reconciled list before the same turn ends ($label)', async ({ todos }) => {
    const turn = await runTurn([write(stale), answer, write(todos, 'call_reconcile'), checked])
    expect(turn).toMatchObject({ requestCount: 4, todos, end: 'completed' })
    expect(turn.reminders).toHaveLength(1)
    expect(turn.reminders[0].data.content[0].text).toMatch(/Mark only verified work completed/)
    const writes = turn.events.filter(event => event.type === 'todo/write')
    expect(writes.map(event => event.data.todos)).toEqual([stale, todos])
    expect(writes[1].seq).toBeGreaterThan(turn.reminders[0].seq)
    expect(writes[1].seq).toBeLessThan(turn.events.find(event => event.type === 'turn/end').seq)
    expect(turn.events.filter(event => event.type === 'turn/start')).toHaveLength(1)
  })

  it('ends after one reminder when the model leaves the list unchanged', async () => {
    const turn = await runTurn([write(stale), answer, checked])
    expect(turn).toMatchObject({ requestCount: 3, todos: stale, end: 'completed' })
    expect(turn.reminders).toHaveLength(1)
  })

  it.each([
    ['no list', [answer], null, 'completed'],
    ['an already completed list', [write(complete), answer], complete, 'completed'],
    ['a tool ending the turn explicitly', [write(stale), () => toolCall('finish_work', {}, 'call_finish')], stale, 'completed'],
    ['a truncated answer', [write(stale), () => stream({ content: 'Partial answer' }, 'length')], stale, 'max-tokens'],
    ['a model error', [write(stale), () => new Response('Fixture failure', { status: 400 })], stale, 'error'],
    ['a cancelled turn', [write(stale), agent => { agent.cancel({ kind: 'user' }); return answer() }], stale, 'aborted']
  ])('does not add a request for %s', async (_name, replies, todos, end) => {
    const turn = await runTurn(replies)
    expect(turn).toMatchObject({ requestCount: replies.length, todos, reminders: [], end })
  })

  it('does not add a request for a subagent', async () => {
    const turn = await runTurn([write(stale), answer], { origin: 'subagent' })
    expect(turn).toMatchObject({ requestCount: 2, todos: stale, reminders: [], end: 'completed' })
  })
})
