import { describe, expect, it } from 'vitest'
import { searchableModelEntries } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/model-catalog-search'
import { compareProviders } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/provider-order'
import { isHttpUrl } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/endpoint'

describe('source-owned model catalog', () => {
  const models = [{ id: 'qwen-max', name: 'Qwen Max' }, { id: 'deepseek-v4-pro', name: 'DeepSeek Pro' }, { id: 'openai/luna', name: 'Luna' }]
  it('searches ids and names without changing the indexes addressed by edits', () => {
    expect(searchableModelEntries(models, 'MAX')).toEqual([{ model: models[0], index: 0 }])
    expect(searchableModelEntries(models, 'deepseek-v4')).toEqual([{ model: models[1], index: 1 }])
    expect(searchableModelEntries(models, 'luna')).toEqual([{ model: models[2], index: 2 }])
    expect(searchableModelEntries(models, 'missing')).toEqual([])
    expect(searchableModelEntries(models, ' ')).toEqual(models.map((model, index) => ({ model, index })))
  })
  it('puts common providers first and sorts remaining display names', () => {
    const providers = [{ provider: 'zeta', displayName: 'Zeta' }, { provider: 'openai', displayName: 'OpenAI' },
      { provider: 'alpha', displayName: 'Alpha' }, { provider: 'deepseek-official', displayName: 'DeepSeek' }]
    expect(providers.sort(compareProviders).map(provider => provider.provider)).toEqual(['deepseek-official', 'openai', 'alpha', 'zeta'])
  })
  it.each(['https://example.test/v1', 'http://127.0.0.1:8080'])('accepts adapter endpoint %s', value => {
    expect(isHttpUrl(value)).toBe(true)
    expect(isHttpUrl(value, true)).toBe(true)
  })
  it.each(['file:///test', 'bad url', ' https://example.test', 'https://user@example.test', 'https://:secret@example.test'])('rejects invalid or credential-bearing endpoint %s', value => {
    expect(isHttpUrl(value)).toBe(false)
  })
  it('keeps the stricter DeepSeek query/fragment restriction', () => {
    expect(isHttpUrl('https://example.test/v1?api-version=2026')).toBe(true)
    expect(isHttpUrl('https://example.test/v1?api-version=2026', true)).toBe(false)
    expect(isHttpUrl('https://example.test/v1#fragment', true)).toBe(false)
  })
})
