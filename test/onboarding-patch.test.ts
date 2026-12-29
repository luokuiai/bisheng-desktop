import { getBuiltinModels } from '@earendil-works/pi-ai/providers/all'
import { describe, expect, it } from 'vitest'

async function importOwnedUiSource(relativePath: string): Promise<Record<string, unknown>> {
  // Vitest transpiles the owned TS source here; keep the dynamic specifier opaque
  // to the root test tsconfig so it does not re-typecheck the plugin's ES2024 libs.
  return await import(/* @vite-ignore */ relativePath) as Record<string, unknown>
}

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

interface DirectoryEntry {
  provider: string
  displayName: string
  settingsNs: string
  settingsPath: string[]
  active?: boolean
}
interface ProviderRow {
  entry: DirectoryEntry
  apiKeyEnv?: string
  credential?: { configured: boolean; writable: boolean }
}
interface ReadinessState {
  status: string
  rows: ProviderRow[]
  writable: boolean
  credentialError: string | null
}
interface NativeOnboarding {
  joinProviderDirectory: (registered: { id: string; name: string }[], directory: DirectoryEntry[]) => DirectoryEntry[]
  onboardingReadiness: (state: ReadinessState) => { kind: string; reason?: string }
  zh: Record<string, string>
}

async function nativeOnboarding(): Promise<NativeOnboarding> {
  // Use the owned source implementation directly; the Desktop build embeds the
  // Models section without registering the web onboarding dialogs.
  const directory = '../packages/dsh-client-ui-source/ui-settings-models/src/client/store.ts'
  const locales = '../packages/dsh-client-ui-source/ui-settings-models/src/client/locales.ts'
  const [store, copy] = await Promise.all([importOwnedUiSource(directory), importOwnedUiSource(locales)])
  return {
    joinProviderDirectory: store.joinProviderDirectory as NativeOnboarding['joinProviderDirectory'],
    onboardingReadiness: store.onboardingReadiness as NativeOnboarding['onboardingReadiness'],
    zh: copy.zh as Record<string, string>
  }
}

const directoryEntry = (provider: string, displayName = provider): DirectoryEntry => ({
  provider, displayName, settingsNs: provider === 'deepseek-official' ? 'llm-deepseek' : 'llm-pi-ai', settingsPath: []
})

describe('desktop provider onboarding contract', () => {
  it.each(PI_AI_ONBOARDING_PROVIDERS)('%s has a bundled model catalog', (provider) => {
    expect(getBuiltinModels(provider).length).toBeGreaterThan(0)
  })

  it('joins the alpha.3 directory account-first while retaining third-party declaration order', async () => {
    const native = await nativeOnboarding()
    const directory = [directoryEntry('openrouter', 'Zulu'), directoryEntry('deepseek-official'), directoryEntry('openai', 'Alpha')]
    const rows = native.joinProviderDirectory([
      { id: 'openai', name: 'OpenAI' }, { id: 'deepseek-account', name: 'Account' }
    ], directory)
    expect(rows.map(row => row.provider)).toEqual(['deepseek-account', 'deepseek-official', 'openrouter', 'openai'])
    expect(rows.find(row => row.provider === 'openai')?.active).toBe(true)
    expect(rows.find(row => row.provider === 'openrouter')?.active).toBe(false)
    expect(directory.map(row => row.provider)).toEqual(['openrouter', 'deepseek-official', 'openai'])
    expect(native.zh.onboardingTitle).toBe('添加一个 API Key 开始使用')
    expect(native.zh.addCatalog).toBe('第三方模型提供商')
    expect(native.zh.addCustom).toBe('自定义模型 API')
  })

  it('offers key setup only when no provider is usable and the official credential can be written', async () => {
    const native = await nativeOnboarding()
    const official: ProviderRow = {
      entry: { ...directoryEntry('deepseek-official'), active: true },
      apiKeyEnv: 'DEEPSEEK_API_KEY', credential: { configured: false, writable: true }
    }
    const state: ReadinessState = { status: 'ready', rows: [official], writable: true, credentialError: null }
    expect(native.onboardingReadiness(state)).toEqual({ kind: 'credential-missing' })
    const configured = { ...official, entry: { ...directoryEntry('openai'), active: true }, credential: { configured: true, writable: true } }
    expect(native.onboardingReadiness({ ...state, rows: [official, configured] })).toEqual({ kind: 'provider-ready' })
    expect(native.onboardingReadiness({ ...state, writable: false })).toEqual({ kind: 'unavailable', reason: 'settings-read-only' })
    expect(native.onboardingReadiness({ ...state, rows: [{ ...official, credential: { configured: false, writable: false } }] })).toEqual({ kind: 'unavailable', reason: 'credential-read-only' })
    expect(native.onboardingReadiness({ ...state, credentialError: 'offline' })).toEqual({ kind: 'unavailable', reason: 'credentials-unavailable' })
    expect(native.onboardingReadiness({ ...state, rows: [] })).toEqual({ kind: 'adapter-absent' })
    expect(native.onboardingReadiness({ ...state, status: 'loading', rows: [] })).toEqual({ kind: 'loading' })
  })
})
