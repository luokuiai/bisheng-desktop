/** Familiar routes first, then every remaining directory entry by display name. */
export const SETTINGS_PROVIDER_PRIORITY = [
  'deepseek-official', 'deepseek', 'openai', 'anthropic', 'google', 'openrouter', 'xai',
  'moonshotai-cn', 'moonshotai', 'minimax-cn', 'minimax', 'zai-coding-cn', 'zai', 'mistral', 'groq', 'together',
]
const rank = new Map(SETTINGS_PROVIDER_PRIORITY.map((provider, index) => [provider, index]))

export function compareProviders(left: { provider: string; displayName: string }, right: { provider: string; displayName: string }): number {
  return (rank.get(left.provider) ?? Number.MAX_SAFE_INTEGER) - (rank.get(right.provider) ?? Number.MAX_SAFE_INTEGER)
    || left.displayName.localeCompare(right.displayName)
}
