/** Retain source indexes: editing a filtered row must update its original position. */
export function searchableModelEntries<T extends Record<string, unknown>>(models: readonly T[], query: string) {
  const needle = query.trim().toLowerCase()
  return models.map((model, index) => ({ model, index })).filter(({ model }) => !needle
    || [model.id, model.name].some(value => typeof value === 'string' && value.toLowerCase().includes(needle)))
}
