/** Never mark a loaded user message as first while older history is paged out. */
export function openingUserMessageTarget(hasMore: boolean | undefined, order: readonly string[],
  kindAt: (key: string) => string | undefined,
  pendingInputs: readonly { readonly requestId?: string; readonly id?: string; readonly placement?: string }[]): {
    leadingUserKey: string | null
    leadingPendingId: string | null
  } {
  if (hasMore !== false) return { leadingUserKey: null, leadingPendingId: null }
  for (const key of order) if (kindAt(key) === 'user') return { leadingUserKey: key, leadingPendingId: null }
  const pending = pendingInputs.find(item => 'requestId' in item && item.placement === 'transcript')
  return { leadingUserKey: null, leadingPendingId: pending?.requestId ?? null }
}
