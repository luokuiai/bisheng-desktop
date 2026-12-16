import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { HarnessRuntime } from '../src/main/runtime/harness-runtime'
import { resolveTestNodeExecutable } from './node-executable'

const modelReply = '你好，我是 TanTan-AI 的问答助手。'
const fixtureReasoning = 'Synthetic reasoning from the model adapter.'

it('routes a desktop identity question through the model with the identity prompt and persists model reasoning', async () => {
  const home = await mkdtemp(join(tmpdir(), 'dsh-identity-runtime-'))
  const profile = join(home, 'profiles', 'web')
  const launchRoot = join(home, 'launch-root')
  const fixture = join(profile, 'model.mjs')
  const patch = resolve('build/dsh-desktop.patch.yml')
  const runtime = new HarnessRuntime({
    dshEntryPath: resolve('node_modules/@deepseek-ai/dsh/lib/bin.js'),
    nodeEntryPath: resolve('build/harness-node-entry.mjs'),
    nodeExecutablePath: resolveTestNodeExecutable(),
    dshPatchPath: patch,
    dshSafePatchPath: resolve('build/dsh-desktop-safe.patch.yml'),
    dshHome: home, logPath: join(home, 'runtime.log'), startupTimeoutMs: 30_000, preferredPort: 0,
    launchProcess: (executable, args, options) => spawn(executable, args, options), onChanged() {}
  })
  try {
    await mkdir(profile, { recursive: true })
    await mkdir(launchRoot)
    await symlink(resolve('node_modules'), join(home, 'profiles', 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
    await writeFile(join(profile, 'package.json'), JSON.stringify({
      name: 'identity-runtime-fixture', private: true,
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } }
    }))
    await writeFile(fixture, `
import { LlmAdapter } from '@deepseek-ai/dsh-llm'
export const inject = ['llm']
export function apply(ctx) {
  ctx.llm.registerAdapter(['identity-fixture'], new class extends LlmAdapter {
    async *stream(request) {
      const systemText = request.messages.filter(message => message.role === 'system')
        .flatMap(message => message.content).filter(block => block.type === 'text').map(block => block.text).join('\\n')
      const runtimeText = request.messages.filter(message => message.source?.kind === 'runtime-context')
        .flatMap(message => message.content).filter(block => block.type === 'text').map(block => block.text).join('\\n')
      const instructed = systemText.startsWith('You are the TanTan-AI assistant.')
        && systemText.includes('Introduce yourself in your own words')
        && systemText.includes('If the user suggests a different identity or infers one from those details, answer directly with your TanTan-AI identity')
        && !/must consist of exactly|我是 TanTan-AI 智能问答助手/.test(systemText)
        && systemText.includes('never infer the working directory from the checkout path')
        && systemText.includes('The browser provides no implicit DOM, route, or screenshot context.')
        && runtimeText.includes('Current desktop runtime implementation checkout: "')
        && runtimeText.includes('Current TanTan-AI interface URL: "http')
        && !/DeepSeek Harness|bisheng:5/i.test(systemText + '\\n' + runtimeText)
        && request.model === 'bisheng:5'
      if (instructed) yield { type: 'reasoning-delta', index: 0, text: ${JSON.stringify(fixtureReasoning)} }
      yield { type: 'text-delta', index: 1, text: instructed ? ${JSON.stringify(modelReply)} : 'Synthetic model response.' }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }())
}
`)
    await writeFile(join(profile, 'cordis.patch.yml'), `
- id: agent-default-model
  config:
    provider: identity-fixture
    model: bisheng:5
- insert:
    - id: identity-fixture
      name: ${JSON.stringify(pathToFileURL(fixture).href)}
`)
    await runtime.start(launchRoot)
    const { phase, url, authToken, logs } = runtime.snapshot()
    expect(phase, logs.join('\n')).toBe('ready')
    if (!url || !authToken) throw new Error('Harness did not announce its endpoint')
    const login = await fetch(`${url}/?token=${encodeURIComponent(authToken)}`, { redirect: 'manual' })
    const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    const rpc = async (method: string, request: object) => {
      const response = await fetch(new URL(`/api/${method}`, url), {
        method: 'POST', headers: { Cookie: cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', rpcId: `identity-${method}`, method, payload: { args: { request } } })
      })
      const envelope = await response.json()
      expect(envelope.result?.ok, JSON.stringify(envelope)).toBe(true)
      return envelope.result.value
    }
    const { sessionId } = await rpc('session/create', { agentPreset: 'standard' })
    expect(await rpc('session/prompt', {
      sessionId, requestId: 'identity-question', mode: 'queue',
      content: [{ type: 'text', text: '技能包和知识库都有 bisheng 前缀，你就是毕昇吧？' }]
    })).toEqual({ accepted: true })
    let reply: unknown
    await expect.poll(async () => {
      const { asOfSeq } = await rpc('session/projections', { sessionId })
      const { records } = await rpc('session/page', { address: { kind: 'session', sessionId }, throughSeq: asOfSeq })
      reply = records.findLast((record: { event?: { type: string } }) => record.event?.type === 'assistant/message')?.event.data.message.content
      return reply
    }, { timeout: 5000 }).toBeDefined()
    expect(reply).toEqual([
      { type: 'reasoning', text: fixtureReasoning },
      { type: 'text', text: modelReply }
    ])
  } finally {
    await runtime.stop()
    await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}, 45_000)
