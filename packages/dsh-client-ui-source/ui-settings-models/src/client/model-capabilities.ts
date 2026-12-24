export function imageInputEnabled(model: Record<string, unknown>, field: string): boolean {
  const modalities = model[field]
  return Array.isArray(modalities) && modalities.includes('image')
}

export function imageInputModalities(enabled: boolean): string[] {
  return enabled ? ['text', 'image'] : ['text']
}

export function configuredReasoningEfforts(model: Record<string, unknown>): Record<string, unknown> {
  const configured = model.reasoningEfforts
  return configured !== null && typeof configured === 'object' && !Array.isArray(configured)
    ? configured as Record<string, unknown> : {}
}

export function parseEffortList(text: string): string[] {
  return [...new Set(text.split(',').map(value => value.trim()).filter(Boolean))]
}

/** Keep old rows readable until an edit migrates them to the adapter's canonical field. */
export function reasoningEffortIds(model: Record<string, unknown>): string[] {
  const configuredIds = Object.keys(configuredReasoningEfforts(model))
  if (configuredIds.length) return configuredIds
  const reasoning = model.reasoning
  if (reasoning === null || typeof reasoning !== 'object' || !('efforts' in reasoning) || !Array.isArray(reasoning.efforts)) return []
  return reasoning.efforts.flatMap((level: unknown) => level !== null && typeof level === 'object'
    && 'id' in level && typeof level.id === 'string' && level.id.trim() ? [level.id] : [])
}

export function nextReasoningEfforts(model: Record<string, unknown>, ids: string[]): Record<string, unknown> | undefined {
  if (!ids.length) return undefined
  const configured = configuredReasoningEfforts(model)
  return Object.fromEntries(ids.map(id => [id, Object.hasOwn(configured, id) ? configured[id] : id]))
}
