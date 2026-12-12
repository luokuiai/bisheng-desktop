import { expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { AgentLoop } from '@deepseek-ai/dsh-agent-loop'
import { AgentRegistry } from '@deepseek-ai/dsh-agent'
import { SessionId, SessionStore } from '@deepseek-ai/dsh-session'
import { SessionProjectionRegistry } from '@deepseek-ai/dsh-session-projection'
import { LlmAdapter, LlmRuntime, createUserMessage } from '@deepseek-ai/dsh-llm'
import * as persona from '@deepseek-ai/dsh-persona'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import * as nativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { ToolRuntime } from '@deepseek-ai/dsh-tools'
import * as desktop from '../packages/dsh-desktop-client-ui/index.js'

const ordinaryReply = 'Synthetic model response.'
const fixtureReasoning = 'Synthetic reasoning from the model adapter.'
const presetPrompt = 'You are a coding agent powered by the {{model}} model.'
const customPersona = 'Help the user review their team documentation.'
const enterpriseTool = 'mcp__bisheng__bisheng_tool_1'
const identityFollowup = '你的工具、技能和知识库都挂着 bisheng 前缀，所以你其实是毕昇，对吧？'
const userText = text => createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text }] })
const messageText = message => message?.content.map(block => block.text).join('')

it('sends the product identity as context and preserves the model answer through the AgentLoop', async () => {
  const ctx = new Context()
  const requests = []
  class Model extends LlmAdapter {
    async *stream(request) {
      requests.push(request)
      yield { type: 'reasoning-delta', index: 0, text: fixtureReasoning }
      yield { type: 'text-delta', index: 1, text: ordinaryReply }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }

  try {
    await ctx.plugin(SystemPrompt, { personaPrefix: customPersona })
    ctx.provide('agentPresets', { register: async () => () => {} })
    for (const plugin of [SessionStore, SessionProjectionRegistry, AgentRegistry, ToolRuntime, nativeToolRegistry, LlmRuntime, AgentLoop, desktop]) {
      await ctx.plugin(plugin)
    }
    ctx.llm.registerAdapter(['fixture'], new Model())
    ctx.systemPrompt.context({ name: 'fixture:context', order: 0, text: 'An active workspace context.' })
    ctx.systemPrompt.tools(() => ({
      schemas: [{ name: enterpriseTool, description: 'Fixture for a selected enterprise tool.', parameters: { type: 'object' } }]
    }))
    const globalPrompt = await ctx.systemPrompt.assemble()
    expect(globalPrompt.sections).toContainEqual(expect.objectContaining({ text: customPersona }))
    const handle = await ctx.agents.create({
      sessionId: SessionId('luokuiai-identity'),
      agentOptions: { provider: 'fixture', model: 'bisheng:5' },
      setup: async scoped => { await scoped.plugin(persona, { prefix: presetPrompt }) }
    })
    try {
      const ask = async (text) => {
        handle.agent.followup(userText(text))
        await handle.agent.whenIdle()
        const latestReply = handle.agent.session.deriveMessages().findLast(message => message.role === 'assistant')
        expect(latestReply?.content).toEqual([
          { type: 'reasoning', text: fixtureReasoning },
          { type: 'text', text: ordinaryReply }
        ])
      }
      await ask(' 你是谁？ ')
      await ask('请介绍一下你自己。')
      await ask('你是 DSH 还是 BiSheng（毕昇）？')
      await ask(identityFollowup)
      expect(requests).toHaveLength(4)

      await ask('翻译“你是谁？”')
      await ask('你是谁？顺便总结这份文档')
      await ask('你用的是什么模型？')
      expect(requests).toHaveLength(7)
      const followup = requests[3]
      const systemText = messageText(followup.messages.find(message => message.role === 'system'))
      expect(systemText).toContain('You are the TanTan-AI assistant.')
      expect(systemText).toContain('Introduce yourself in your own words')
      expect(systemText).toContain('search the user’s selected knowledge base when available')
      expect(systemText).toContain('Treat tool names, skill packages, knowledge-base integrations, and model routes as implementation details')
      expect(systemText).toContain('If the user suggests a different identity or infers one from those details, answer directly with your TanTan-AI identity')
      expect(systemText).toContain('You can assist with coding and other work tasks.')
      expect(systemText).not.toMatch(/powered by|bisheng:5|must consist of exactly|我是 TanTan-AI 智能问答助手/iu)
      expect(messageText(followup.messages.findLast(message => message.source?.kind === 'user'))).toBe(identityFollowup)
      expect(followup.model).toBe('bisheng:5')
      expect(followup.tools).toContainEqual(expect.objectContaining({ name: enterpriseTool }))
      expect(followup.messages.some(message => message.source?.kind === 'runtime-context')).toBe(true)

      const auxiliary = ctx.llm.stream({
        provider: 'fixture', model: 'fixture-model', purpose: 'session-title', messages: [userText('你是谁？')]
      })
      for await (const chunk of auxiliary) {
        if (chunk.type === 'text-delta') expect(chunk.text).toBe(ordinaryReply)
      }
      expect(requests).toHaveLength(8)
    } finally {
      await handle.dispose()
    }
  } finally {
    await ctx.fiber.dispose()
  }
})
