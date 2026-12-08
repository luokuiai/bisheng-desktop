import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { configuredReasoningEfforts, nextReasoningEfforts, parseEffortList, reasoningEffortIds } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/model-capabilities'

describe('source-owned model reasoning declaration', () => {
  it('parses IDs, ignores blanks and trailing commas, and preserves case', () => {
    expect(parseEffortList(' low, ,High, ')).toEqual(['low', 'High'])
    expect(parseEffortList('')).toEqual([])
    expect(parseEffortList('low, medium, ')).toEqual(['low', 'medium'])
  })
  it('reads canonical mappings and treats false or missing as empty', () => {
    const model = { reasoningEfforts: { high: 'default', off: null, max: 'ultra' } }
    expect(configuredReasoningEfforts(model)).toEqual(model.reasoningEfforts)
    expect(reasoningEffortIds(model)).toEqual(['high', 'off', 'max'])
    expect(configuredReasoningEfforts({ reasoningEfforts: false })).toEqual({})
    expect(configuredReasoningEfforts({})).toEqual({})
  })
  it('reads legacy IDs only when canonical declarations are absent', () => {
    expect(reasoningEffortIds({ reasoning: { efforts: [{ id: 'low' }, { id: ' ' }, {}, { id: 'High' }] } })).toEqual(['low', 'High'])
    expect(reasoningEffortIds({ reasoningEfforts: { high: 'high' }, reasoning: { efforts: [{ id: 'legacy' }] } })).toEqual(['high'])
  })
  it('preserves wire aliases and null values while new IDs use identity mapping', () => {
    expect(nextReasoningEfforts({ reasoningEfforts: { off: null, high: 'default', max: 'ultra' } }, ['off', 'high', 'max', 'xhigh']))
      .toEqual({ off: null, high: 'default', max: 'ultra', xhigh: 'xhigh' })
    expect(nextReasoningEfforts({}, [])).toBeUndefined()
  })
  it('matches the locked adapter capability contract', async () => {
    const catalog = await readFile('node_modules/@deepseek-ai/dsh-llm-pi-ai/lib/types/catalog.d.ts', 'utf8')
    const config = await readFile('node_modules/@deepseek-ai/dsh-llm-pi-ai/lib/types/config.d.ts', 'utf8')
    expect(catalog).toMatch(/reasoningEfforts\?:\s*false\s*\|\s*PiAiReasoningEfforts/)
    expect(config).toMatch(/PiAiReasoningEfforts[\s\S]*from '\.\/catalog\.ts'/)
  })
})
