import { CancellationToken } from 'builder-util-runtime'
import { afterEach, expect, it, vi } from 'vitest'
import {
  finishDownload, initialUpdateStatus, recheckAfterDownload, reduceUpdateStatus as transition
} from '../packages/dtt-desktop-enterprise/desktop/update-consent'

const idle = initialUpdateStatus('1.4.3')
const offer = transition(idle, { type: 'available', version: '1.5.0' })
const downloading = transition(offer, { type: 'downloading' })
const progress = transition(downloading, { type: 'download-progress', percent: 43 })
const completed = { type: 'downloaded', version: '1.5.0' } as const

afterEach(finishDownload)

it('revokes the actual transfer on skip and ignores late success, progress and failure', () => {
  const token = new CancellationToken()
  const cancel = vi.fn()
  token.on('cancel', cancel)
  const skipped = transition(progress, { type: 'reset' }, token)
  expect(skipped).toEqual(idle)
  expect(token.cancelled).toBe(true)
  expect(transition(skipped, { type: 'reset' }, token)).toEqual(idle)
  expect(cancel).toHaveBeenCalledOnce()
  expect(transition(skipped, completed, token)).toBe(skipped)
  expect(transition(skipped, { type: 'error', message: 'aborted' }, token)).toBe(skipped)
  expect(transition(skipped, { type: 'download-progress', percent: 90 }, token)).toBe(skipped)
})

it('requires fresh consent even when the same release is offered again', () => {
  const fresh = new CancellationToken()
  const cancelled = new CancellationToken()
  cancelled.cancel()
  expect(transition(offer, completed)).toBe(offer)
  expect(transition(offer, completed, fresh)).toBe(offer)
  expect(transition(progress, completed, cancelled)).toBe(progress)
  expect(transition(progress, completed, fresh)).toMatchObject({ phase: 'downloaded', availableVersion: '1.5.0' })
  expect(transition(progress, { type: 'error', message: 'offline' }, fresh)).toMatchObject({ phase: 'error', message: 'offline' })
})

it('coalesces manual checks while cancellation holds the lock and releases it even on failure', async () => {
  const check = vi.fn(async () => offer)
  const first = recheckAfterDownload(check)
  expect(recheckAfterDownload(check)).toBe(first)
  await Promise.resolve()
  expect(check).not.toHaveBeenCalled()
  finishDownload()
  await expect(first).resolves.toEqual(offer)
  expect(check).toHaveBeenCalledOnce()
  const failed = recheckAfterDownload(async () => { throw new Error('offline') })
  finishDownload()
  await expect(failed).rejects.toThrow('offline')
  const retry = recheckAfterDownload(check)
  finishDownload()
  await expect(retry).resolves.toEqual(offer)
  expect(check).toHaveBeenCalledTimes(2)
})
