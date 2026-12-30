import type { CancellationToken } from 'builder-util-runtime'
import type { UpdateStatus } from '../../../src/shared/contracts'
import { reduceUpdateStatus as reduce, type UpdateStateEvent } from '../../../src/main/update/update-state'

export { initialUpdateStatus, normalizeReleaseNotes, type UpdateStateEvent } from '../../../src/main/update/update-state'

type Transfer = Pick<CancellationToken, 'cancel' | 'cancelled'>

// The updater serializes downloads. A manual recheck during cancellation must
// wait for its lock to be released, even if the old transport finishes late.
let pending: Promise<UpdateStatus> | undefined
let release: (() => void) | undefined

export function recheckAfterDownload(check: () => Promise<UpdateStatus>): Promise<UpdateStatus> {
  return pending ??= new Promise<void>(resolve => { release = resolve }).then(check)
}

export function finishDownload(): void {
  release?.()
  release = undefined
  pending = undefined
}

export function reduceUpdateStatus(current: UpdateStatus, event: UpdateStateEvent, transfer?: Transfer): UpdateStatus {
  if (event.type === 'reset' && transfer && !transfer.cancelled) transfer.cancel()
  // A transport may still resolve or reject after cancellation. Neither path
  // may revive the dismissed offer, even if a later check sees the same version.
  if (event.type === 'downloaded' && (!transfer || transfer.cancelled || current.phase !== 'downloading')) return current
  if (event.type === 'error' && transfer?.cancelled) return current
  return reduce(current, event)
}
