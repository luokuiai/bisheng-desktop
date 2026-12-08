import { readFile } from 'node:fs/promises'
import { getBuiltinModels } from '@earendil-works/pi-ai/providers/all'
import { describe, expect, it } from 'vitest'
import { hasPatch } from './patch-path'
import { compareProviders } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/provider-order'

const PI_AI_ONBOARDING_PROVIDERS = [
  'openai',
  'anthropic',
  'google',
  'openrouter',
  'xai',
  'moonshotai-cn',
  'minimax-cn',
  'zai-coding-cn',
  'mistral',
  'groq',
  'together'
] as const

describe('desktop provider onboarding patch', () => {
  it.each(PI_AI_ONBOARDING_PROVIDERS)('%s has a bundled model catalog', (provider) => {
    expect(getBuiltinModels(provider).length).toBeGreaterThan(0)
  })

  it('uses source-owned provider ordering and leaves first-run registration to Desktop', async () => {
    expect(hasPatch('@deepseek-ai/dsh-client-ui-settings-models')).toBe(false)
    const entry = await readFile('packages/dsh-client-ui-source/ui-settings-models/src/client/index.ts', 'utf8')
    expect(entry).not.toContain("ctx.slots.inject('settings.onboarding'")
    expect(compareProviders({ provider: 'deepseek-official', displayName: 'DeepSeek' }, { provider: 'openai', displayName: 'OpenAI' })).toBeLessThan(0)
  })
})
