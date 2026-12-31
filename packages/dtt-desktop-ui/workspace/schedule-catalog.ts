import { useEffect, useMemo, useReducer, useState } from 'react'
import type { ScheduleCatalogEntry, ScheduleDeliveryRecord, ScheduleDeliveryHistoryRequest } from '@deepseek-ai/dsh-schedule/client'
import type {} from '@deepseek-ai/dsh-schedule/remote'
import type { RemoteResult, TypertRemoteNamespaceMap } from '@deepseek-ai/dsh-typert-protocol'

type ScheduleText = (key: string, params?: Record<string, string>) => string
export type SchedulesPageProps = {
  schedule: TypertRemoteNamespaceMap['schedule']
  subscribeChanged?: (listener: () => void) => (() => void) | void
  getLocale: () => string
  t: ScheduleText
}

// The RPC envelope reports transport success even for a rejected edit or delivery.
export function scheduleValue<T extends object>(result: RemoteResult<T> | T, t: ScheduleText): T {
  if (!result || typeof result !== 'object') throw new Error(t('actionFailed'))
  if ('ok' in result && !result.ok) throw new Error(result.error.message || t('actionFailed'))
  const value = 'ok' in result ? result.value : result
  if (!value || typeof value !== 'object') throw new Error(t('actionFailed'))
  if ('code' in value) {
    switch (value.code) {
      case 'schedule_conflict':
      case 'schedule_execution_pending':
      case 'schedule_not_found':
      case 'delivery_cursor_not_found':
        throw new Error(t(value.code))
      default:
        throw new Error(t('actionFailed'))
    }
  }
  return value
}

type DeliverySummary = {
  latest: string
  recent: Pick<ScheduleDeliveryRecord, 'messageId' | 'deliveredAt' | 'scheduledAt' | 'targetSessionId'>[]
  count: number
  incomplete: boolean
  error?: string
}

const HISTORY_CONCURRENCY = 4
const RECENT_LIMIT = 20

async function readDeliveries(
  { schedule, t }: Pick<SchedulesPageProps, 'schedule' | 't'>,
  id: ScheduleCatalogEntry['id'],
  latest: string,
  signal: AbortSignal
): Promise<DeliverySummary> {
  const summary: DeliverySummary = { latest, recent: [], count: 0, incomplete: false }
  const cursors = new Set<string>()
  let before: ScheduleDeliveryHistoryRequest['before']
  do {
    signal.throwIfAborted()
    const request = before ? { id, limit: 100, before } : { id, limit: 100 }
    const page = scheduleValue(await schedule.history(request), t)
    if ('code' in page || !Array.isArray(page.records)) throw new Error(t('historyFailed'))
    if (!before) {
      // The logs show receipt metadata. Do not retain copies of historical prompts.
      summary.recent = page.records.slice(0, RECENT_LIMIT).map(({ messageId, deliveredAt, scheduledAt, targetSessionId }) =>
        ({ messageId, deliveredAt, scheduledAt, targetSessionId }))
    }
    summary.count += page.records.length
    summary.incomplete ||= page.earlierRecordsPruned || page.earlierRecordsUnavailable
    before = page.nextBefore
    if (before) {
      if (cursors.has(before)) throw new Error(t('historyFailed'))
      cursors.add(before)
    }
  } while (before)
  return summary
}

type TaskId = ScheduleCatalogEntry['id']

// One pool per page. A change event may arrive while deliveries are still loading.
// Preserve reads for unchanged receipts and abandon obsolete pages after the current RPC.
function createHistoryReader(
  client: Pick<SchedulesPageProps, 'schedule' | 't'>,
  publish: (snapshot: Map<string, DeliverySummary>) => void
) {
  const cache = new Map<TaskId, DeliverySummary>()
  const running = new Map<AbortController, [TaskId, string]>()
  let queue: [TaskId, string][] = []
  let frame: number | undefined

  function flush() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    publish(new Map(cache))
  }

  async function worker() {
    let next
    while ((next = queue.pop())) {
      const [id, latest] = next
      const controller = new AbortController()
      running.set(controller, next)
      let summary: DeliverySummary
      try {
        summary = await readDeliveries(client, id, latest, controller.signal)
      } catch (cause) {
        summary = {
          latest, count: 0, recent: [], incomplete: true,
          error: cause instanceof Error ? cause.message : client.t('historyFailed')
        }
      } finally {
        running.delete(controller)
      }
      if (controller.signal.aborted) continue
      cache.set(id, summary)
      if (!queue.length) flush()
      else frame ??= requestAnimationFrame(flush)
    }
  }

  function update(rows: ScheduleCatalogEntry[]) {
    const needed = new Map<TaskId, string>()
    for (const task of rows) if (task.lastDelivery) needed.set(task.id, task.lastDelivery.messageId)
    // The Host appends and prunes history only when lastDelivery changes.
    for (const [id, summary] of cache) {
      if (summary.error || needed.get(id) !== summary.latest) cache.delete(id)
      else needed.delete(id)
    }
    for (const [controller, [id, latest]] of running) {
      if (!controller.signal.aborted && needed.get(id) === latest) needed.delete(id)
      else controller.abort()
    }
    queue = Array.from(needed).reverse()
    flush()
    for (let i = running.size; i < HISTORY_CONCURRENCY && queue.length; i++) void worker()
  }

  function stop() {
    queue = []
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    for (const controller of running.keys()) controller.abort()
  }

  return { update, stop }
}

export function useScheduleCatalog({ schedule, subscribeChanged, t }: SchedulesPageProps) {
  const [tasks, setTasks] = useState<ScheduleCatalogEntry[]>([])
  const [histories, setHistories] = useState(new Map<string, DeliverySummary>())
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [revision, refresh] = useReducer(value => value + 1, 0)
  const reader = useMemo(() => createHistoryReader({ schedule, t }, setHistories), [schedule, t])

  useEffect(() => subscribeChanged?.(refresh), [subscribeChanged])
  useEffect(() => reader.stop, [reader])
  useEffect(() => {
    let current = true
    async function load() {
      const rows = scheduleValue(await schedule.catalog(), t)
      if (!current) return
      if (!Array.isArray(rows)) throw new Error(t('catalogFailed'))
      setTasks(rows)
      setStatus('ready')
      setError('')
      reader.update(rows)
    }
    void load().catch(cause => {
      if (!current) return
      setStatus('error')
      setError(cause instanceof Error ? cause.message : t('catalogFailed'))
    })
    return () => { current = false }
  }, [reader, schedule, revision, t])

  function historyFor(task: ScheduleCatalogEntry) {
    const summary = histories.get(task.id)
    return summary?.latest === task.lastDelivery?.messageId ? summary : undefined
  }

  return { tasks, status, error, refresh, historyFor }
}
