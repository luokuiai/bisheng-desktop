import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Drawer, DrawerBody, DrawerFooter, DrawerHeader } from '@luokui/ui/components/base/drawer/drawer.tsx'
import {
  RiAddLine, RiCalendarScheduleLine, RiCheckLine, RiClockwiseLine, RiErrorWarningLine,
  RiFileList3Line, RiPlayLine, RiRefreshLine, RiSearchLine, RiSparkling2Line,
} from '@remixicon/react'

type ScheduleTask = {
  id: string
  kind?: string
  title?: string
  prompt?: string
  status?: 'active' | 'paused' | 'ended'
  scheduledAt?: string
  updatedAt?: string
  time?: string
  timeZone?: string
  weekdays?: number[]
  expression?: string
  everySeconds?: number
  rrule?: string
  target?: { kind?: string; sessionId?: string; create?: { cwd?: string; agentPreset?: string } }
  lastDelivery?: { scheduledAt?: string; deliveredAt?: string; messageId?: string; targetSessionId?: string }
  deliveryHistory?: { records?: Array<{ scheduledAt?: string; deliveredAt?: string; messageId?: string; targetSessionId?: string; prompt?: string }> }
  executionActive?: boolean
}

type ScheduleResult<T> = { ok?: boolean; value?: T; error?: { message?: string; code?: string } } | T
type HistoryRecord = { scheduledAt?: string; deliveredAt?: string; messageId?: string; targetSessionId?: string; prompt?: string }
type HistoryPage = { records?: HistoryRecord[] }

type ScheduleApi = {
  catalog: () => Promise<ScheduleResult<ScheduleTask[]>>
  history: (request: { id: string; limit: number }) => Promise<ScheduleResult<HistoryPage>>
  run: (request: { id: string }) => Promise<ScheduleResult<ScheduleTask>>
  edit: (request: { id: string; action: 'update' | 'delete'; patch?: { active?: boolean }; expectedUpdatedAt?: string | null }) => Promise<ScheduleResult<ScheduleTask>>
  create: (request: { title: string; prompt: string; timing: unknown }) => Promise<ScheduleResult<ScheduleTask>>
}

type SchedulesPageProps = {
  schedule: ScheduleApi
  subscribeChanged?: (listener: () => void) => (() => void) | void
  getLocale?: () => string
}

function resultValue<T>(result: ScheduleResult<T>): T | undefined {
  if (result && typeof result === 'object' && 'ok' in result) {
    const typed = result as { ok?: boolean; value?: T; error?: { message?: string; code?: string } }
    if (typed.ok === true) return typed.value
    return undefined
  }
  return result as T | undefined
}

function resultError(result: unknown, fallback: string): string {
  if (result && typeof result === 'object') {
    const record = result as { error?: { message?: string; code?: string } }
    return record.error?.message || record.error?.code || fallback
  }
  return fallback
}

const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']

function formatTime(value: unknown): string {
  if (typeof value !== 'string' || !value) return ''
  return value.slice(0, 5)
}

function parseRRule(task: ScheduleTask): string {
  const rrule = task.rrule || ''
  const dtstart = /DTSTART[^:]*:(\d{8}T\d{6})/.exec(rrule)?.[1]
  const time = dtstart ? `${dtstart.slice(9, 11)}:${dtstart.slice(11, 13)}` : ''
  const byday = /BYDAY=([A-Z,]+)/.exec(rrule)?.[1]
  const map: Record<string, string> = { MO: '一', TU: '二', WE: '三', TH: '四', FR: '五', SA: '六', SU: '日' }
  const days = byday ? byday.split(',').map(day => map[day]).filter(Boolean) : []
  const frequency = /FREQ=([A-Z]+)/.exec(rrule)?.[1]
  if (days.length === 0 && frequency === 'DAILY') return `每天 ${time}`.trim()
  const prefix = days.length === 0 ? (frequency === 'DAILY' ? '每天' : '') : days.length === 5 && days.join('') === '一二三四五' ? '工作日' : `周${days.join('、')}`
  return `${prefix} ${time}`.trim() || '自定义定时'
}

function formatFrequency(task: ScheduleTask, zh: boolean): string {
  const kind = task.kind || ''
  if (kind === 'daily') return `${zh ? '每天' : 'Daily'} ${formatTime(task.time)}`
  if (kind === 'weekly') {
    const days = (task.weekdays || []).map(day => WEEKDAY_LABELS[day - 1] ?? '').join('、')
    return `${zh ? `每周${days}` : `Weekly ${days}`} ${formatTime(task.time)}`
  }
  if (kind === 'every') return `${zh ? '每' : 'Every'} ${Math.max(1, Math.round((task.everySeconds || 60) / 60))} ${zh ? '分钟' : 'min'}`
  if (kind === 'cron') return `Cron ${task.expression || ''}`.trim()
  if (kind === 'rrule') return parseRRule(task)
  if (kind === 'at' || kind === 'after') return task.scheduledAt ? formatDateTime(task.scheduledAt, zh) : (zh ? '单次触发' : 'Once')
  return zh ? '定时触发' : 'Scheduled'
}

function formatDateTime(value: string | undefined, zh: boolean): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en-US', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(date)
}

function relativeTime(value: string | undefined, zh: boolean): string {
  if (!value) return zh ? '尚未运行' : 'Not run yet'
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return value
  const delta = Date.now() - time
  const future = delta < 0
  const abs = Math.abs(delta)
  const minute = 60_000
  const hour = 3_600_000
  const day = 86_400_000
  let amount = 1
  let unit = zh ? '分钟' : 'min'
  if (abs >= day) { amount = Math.round(abs / day); unit = zh ? '天' : 'd' }
  else if (abs >= hour) { amount = Math.round(abs / hour); unit = zh ? '小时' : 'h' }
  else amount = Math.max(1, Math.round(abs / minute))
  if (zh) return future ? `${amount}${unit}后` : `${amount}${unit}前`
  return future ? `in ${amount}${unit}` : `${amount}${unit} ago`
}

function targetLabel(task: ScheduleTask, zh: boolean): string {
  const kind = task.target?.kind
  if (kind === 'session') return zh ? '已有会话 · Bot' : 'Existing chat · Bot'
  if (kind === 'new_once') return zh ? '自动创建会话 · Bot' : 'New chat · Bot'
  return zh ? '自动创建会话 · Bot' : 'New chat · Bot'
}

function historyCount(task: ScheduleTask): number {
  const count = task.deliveryHistory?.records?.length
  if (typeof count === 'number') return count
  return task.lastDelivery ? 1 : 0
}

function categoryOf(task: ScheduleTask): 'scheduled' | 'event' | 'subscription' {
  const text = `${task.title || ''} ${task.prompt || ''}`
  if (/订阅|频道|简报|资讯|政策/.test(text)) return 'subscription'
  if ((task.target?.kind === 'session') || /事件|触发|巡检|监控/.test(text)) return 'event'
  return 'scheduled'
}

const CSS = `
.dshSchedulesPage {
  --sched-bg: var(--dsh-workspace-main-surface, var(--dsw-alias-bg-layer-1));
  --sched-card: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 55%, transparent);
  --sched-card-hover: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 82%, transparent);
  --sched-ink: var(--dsw-alias-label-primary);
  --sched-muted: var(--dsw-alias-label-secondary);
  --sched-subtle: var(--dsw-alias-label-tertiary);
  --sched-line: color-mix(in srgb, var(--dsw-alias-border-l2) 55%, transparent);
  --sched-accent: var(--dsh-accent-600, var(--dsw-alias-state-business-primary));
  --sched-accent-ink: var(--dsw-alias-label-primary-foreground, #fff);
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--sched-bg);
  color: var(--sched-ink);
  font-family: var(--font-inter, "PingFang SC", "Microsoft YaHei", sans-serif);
}

[data-dsh-schedule-portal] {
  --sched-bg: var(--dsh-workspace-main-surface, var(--dsw-alias-bg-layer-1));
  --sched-card: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 55%, transparent);
  --sched-card-hover: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 82%, transparent);
  --sched-ink: var(--dsw-alias-label-primary);
  --sched-muted: var(--dsw-alias-label-secondary);
  --sched-subtle: var(--dsw-alias-label-tertiary);
  --sched-line: color-mix(in srgb, var(--dsw-alias-border-l2) 55%, transparent);
  --sched-accent: var(--dsh-accent-600, var(--dsw-alias-state-business-primary));
}
.dshSchedulesScroll { flex: 1; min-height: 0; overflow-y: auto; }
.dshSchedulesBanner {
  position: relative;
  min-height: 220px;
  overflow: hidden;
  background:
    radial-gradient(circle at 88% 20%, color-mix(in srgb, var(--sched-accent) 15%, transparent) 0 76px, transparent 77px),
    radial-gradient(circle at 93% 44%, color-mix(in srgb, var(--sched-accent) 18%, transparent) 0 44px, transparent 45px),
    radial-gradient(circle at 80% 12%, color-mix(in srgb, var(--sched-accent) 10%, transparent) 0 120px, transparent 121px),
    linear-gradient(135deg, color-mix(in srgb, var(--dsw-alias-bg-module-platform) 22%, transparent), transparent 64%);
}
.dshSchedulesBanner::after {
  content: "";
  position: absolute;
  right: 9%; top: 40px;
  width: 120px; height: 120px;
  border-radius: 50%;
  border: 14px solid color-mix(in srgb, var(--sched-accent) 42%, transparent);
  box-shadow: 0 0 0 20px color-mix(in srgb, var(--sched-accent) 12%, transparent);
  transform: rotate(-22deg) scaleY(.48);
  opacity: .55;
  pointer-events: none;
}
.dshSchedulesBannerInner {
  position: relative; z-index: 1;
  width: 100%; max-width: 1160px; margin: 0 auto;
  padding: 34px 28px 30px;
  display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
}
.dshSchedulesEyebrow { color: var(--sched-accent); font-size: 12px; font-weight: 500; letter-spacing: .02em; }
.dshSchedulesBanner h1 { margin: 0; font-size: 30px; line-height: 38px; font-weight: 600; letter-spacing: -.02em; }
.dshSchedulesBanner p { margin: 0; max-width: 520px; color: var(--sched-muted); font-size: 14px; line-height: 22px; }
.dshSchedulesBannerActions { display: flex; align-items: center; gap: 12px; margin-top: 8px; flex-wrap: wrap; }
.dshSchedulesPrimary {
  display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 14px;
  border: 0; border-radius: 10px; background: var(--sched-accent); color: #fff;
  font: inherit; font-size: 13px; font-weight: 500; cursor: pointer;
  box-shadow: 0 6px 16px -10px color-mix(in srgb, var(--sched-accent) 70%, transparent);
}
.dshSchedulesPrimary:hover { filter: brightness(1.06); }
.dshSchedulesStats { color: var(--sched-subtle); font-size: 12px; line-height: 20px; font-variant-numeric: tabular-nums; }
.dshSchedulesContent {
  width: 100%; max-width: 1160px; margin: 0 auto;
  padding: 14px 28px 40px;
  display: flex; flex-direction: column; gap: 12px;
}
.dshSchedulesToolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.dshSchedulesTabs { display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 55%, transparent); }
.dshSchedulesTab {
  height: 30px; padding: 0 12px; border: 0; border-radius: 8px; background: transparent;
  color: var(--sched-muted); font: inherit; font-size: 13px; line-height: 18px; cursor: pointer;
  display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;
}
.dshSchedulesTab[data-selected="true"] { background: var(--sched-bg); color: var(--sched-ink); font-weight: 500; box-shadow: 0 1px 2px rgb(0 0 0 / 8%); }
.dshSchedulesTabCount { color: var(--sched-subtle); font-size: 11px; font-variant-numeric: tabular-nums; }
.dshSchedulesSearch { position: relative; display: flex; align-items: center; width: 260px; max-width: 100%; }
.dshSchedulesSearch svg { position: absolute; left: 11px; color: var(--sched-subtle); pointer-events: none; }
.dshSchedulesSearch input {
  width: 100%; height: 34px; box-sizing: border-box; padding: 0 12px 0 32px;
  border: 0.5px solid var(--sched-line); border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 50%, transparent);
  color: var(--sched-ink); font: inherit; font-size: 13px; outline: none;
}
.dshSchedulesSearch input:focus { border-color: var(--sched-accent); }
.dshSchedulesCategories { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dshSchedulesChip {
  height: 28px; padding: 0 12px; border: 0; border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 55%, transparent);
  color: var(--sched-muted); font: inherit; font-size: 12px; cursor: pointer;
}
.dshSchedulesChip[data-selected="true"] { background: color-mix(in srgb, var(--sched-accent) 14%, transparent); color: var(--sched-accent); font-weight: 500; }
.dshSchedulesNotice { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); color: var(--dsw-alias-state-error-primary); font-size: 13px; }
.dshSchedulesNotice button { margin-left: auto; }
.dshSchedulesGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 4px; }
.dshSchedulesCard {
  position: relative; display: flex; flex-direction: column; gap: 12px; min-height: 186px;
  padding: 20px; border-radius: 16px; background: var(--sched-card); cursor: pointer;
  transition: background-color .15s ease;
}
.dshSchedulesCard:hover { background: var(--sched-card-hover); }
.dshSchedulesCardHead { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.dshSchedulesCardTitleWrap { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.dshSchedulesCardIcon {
  display: grid; place-items: center; width: 36px; height: 36px; flex: none; border-radius: 11px;
  background: var(--sched-bg); color: var(--sched-accent); box-shadow: 0 1px 2px rgb(0 0 0 / 6%);
}
.dshSchedulesCardTitle { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; color: var(--sched-ink); overflow-wrap: anywhere; }
.dshSchedulesCardMeta { margin: 3px 0 0; font-size: 12px; line-height: 18px; color: var(--sched-subtle); overflow-wrap: anywhere; }
.dshSchedulesCardPrompt { margin: 0; font-size: 13px; line-height: 20px; color: var(--sched-muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 40px; }
.dshSchedulesCardFoot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: auto; flex-wrap: wrap; }
.dshSchedulesCardStatus { display: inline-flex; align-items: center; gap: 7px; min-width: 0; font-size: 12px; line-height: 18px; color: var(--sched-subtle); }
.dshSchedulesDot { width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--dsw-alias-state-success-primary); }
.dshSchedulesDot[data-status="paused"] { background: var(--dsw-alias-state-warn-primary, #f59e0b); }
.dshSchedulesDot[data-status="ended"] { background: var(--sched-subtle); }
.dshSchedulesCardActions { display: flex; align-items: center; gap: 8px; }
.dshSchedulesAction {
  display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 11px;
  border: 0.5px solid var(--sched-line); border-radius: 9px; background: var(--sched-bg);
  color: var(--sched-ink); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; white-space: nowrap;
}
.dshSchedulesAction:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 80%, transparent); }
.dshSchedulesAction:disabled { opacity: .55; cursor: default; }
.dshSchedulesSwitch {
  position: relative; width: 40px; height: 22px; flex: none; padding: 0;
  border: 0; border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 18%, transparent);
  cursor: pointer; transition: background-color .15s ease;
}
.dshSchedulesSwitch::after {
  content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px;
  border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgb(0 0 0 / 22%);
  transition: transform .15s ease;
}
.dshSchedulesSwitch[aria-checked="true"] { background: var(--sched-accent); }
.dshSchedulesSwitch[aria-checked="true"]::after { transform: translateX(18px); }
.dshSchedulesSwitch:disabled { opacity: .55; cursor: default; }
.dshSchedulesEmpty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 260px; border-radius: 16px; background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 35%, transparent); color: var(--sched-subtle); font-size: 14px; text-align: center; }
.dshSchedulesEmpty strong { color: var(--sched-ink); font-size: 15px; font-weight: 500; }
.dshSchedulesLoading { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 240px; color: var(--sched-subtle); font-size: 14px; }
.dshSchedulesLoading svg { color: var(--sched-accent); animation: dshSchedulesSpin 1s linear infinite; }
@keyframes dshSchedulesSpin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .dshSchedulesLoading svg { animation: none; } }
.dshSchedulesDrawerBody { display: flex; flex-direction: column; gap: 18px; }
.dshSchedulesDrawerHero { display: flex; flex-direction: column; gap: 8px; padding: 16px; border-radius: 16px; background: var(--sched-card); }
.dshSchedulesDrawerTags { display: flex; flex-wrap: wrap; gap: 6px; }
.dshSchedulesTag { border-radius: 6px; padding: 2px 8px; font-size: 11px; line-height: 17px; background: var(--sched-bg); color: var(--sched-muted); }
.dshSchedulesTag[data-tone="brand"] { background: color-mix(in srgb, var(--sched-accent) 14%, transparent); color: var(--sched-accent); }
.dshSchedulesDrawerPrompt { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 21px; color: var(--sched-muted); }
.dshSchedulesDrawerStats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding: 0 4px; }
.dshSchedulesDrawerStats div { display: flex; flex-direction: column; gap: 3px; }
.dshSchedulesDrawerStats span { color: var(--sched-subtle); font-size: 12px; }
.dshSchedulesDrawerStats strong { font-size: 13px; font-weight: 500; overflow-wrap: anywhere; }
.dshSchedulesHistory { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
.dshSchedulesHistory li { display: flex; flex-direction: column; gap: 3px; padding: 10px 12px; border-radius: 12px; background: var(--sched-card); font-size: 12px; line-height: 18px; color: var(--sched-muted); }
.dshSchedulesHistory strong { color: var(--sched-ink); font-size: 13px; font-weight: 500; }
.dshSchedulesDrawerFooter { display: flex; justify-content: flex-end; gap: 8px; }
.dshSchedulesModal { position: fixed; inset: 0; z-index: 1300; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgb(0 0 0 / 34%); }
.dshSchedulesModalCard { display: flex; flex-direction: column; gap: 14px; width: min(560px, 100%); max-height: 88vh; overflow: hidden; padding: 22px; border-radius: 18px; background: var(--sched-bg); box-shadow: 0 24px 60px -20px rgb(0 0 0 / 45%); color: var(--sched-ink); }
.dshSchedulesModalCard h2 { margin: 0; font-size: 18px; line-height: 26px; font-weight: 600; }
.dshSchedulesModalBody { display: flex; flex-direction: column; gap: 12px; overflow-y: auto; }
.dshSchedulesField { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--sched-muted); }
.dshSchedulesField input, .dshSchedulesField textarea, .dshSchedulesField select {
  box-sizing: border-box; width: 100%; padding: 8px 10px; border: 0.5px solid var(--sched-line); border-radius: 10px;
  background: var(--sched-card); color: var(--sched-ink); font: inherit; font-size: 13px; line-height: 20px; outline: none;
}
.dshSchedulesField textarea { min-height: 86px; resize: vertical; }
.dshSchedulesFieldRow { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.dshSchedulesModalActions { display: flex; justify-content: flex-end; gap: 8px; }
.dshSchedulesLoadState { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; color: var(--dsw-alias-label-tertiary); font-size: 14px; }
@media (max-width: 820px) {
  .dshSchedulesBannerInner { padding: 26px 20px 22px; }
  .dshSchedulesContent { padding: 12px 20px 32px; }
  .dshSchedulesGrid { grid-template-columns: minmax(0, 1fr); }
}
`

function useSharedUiPortal() {
  const [portal, setPortal] = useState<HTMLElement | null>(null)
  useEffect(() => {
    const host = document.createElement('div')
    host.className = 'dshSharedWorkspaceUi'
    host.dataset.dshSchedulePortal = 'true'
    document.body.appendChild(host)
    setPortal(host)
    return () => { host.remove() }
  }, [])
  return portal
}

export function SchedulesPage({ schedule, subscribeChanged, getLocale }: SchedulesPageProps) {
  const [tasks, setTasks] = useState<ScheduleTask[]>([])
  const [runCounts, setRunCounts] = useState<Record<string, number>>({})
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<Record<string, string>>({})
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'ended'>('all')
  const [category, setCategory] = useState<'all' | 'scheduled' | 'event' | 'subscription'>('all')
  const [query, setQuery] = useState('')
  const [detail, setDetail] = useState<{ task: ScheduleTask; history?: HistoryPage; loading: boolean; error: string } | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [createTitle, setCreateTitle] = useState('')
  const [createPrompt, setCreatePrompt] = useState('')
  const [createFrequency, setCreateFrequency] = useState<'daily' | 'weekly' | 'cron'>('daily')
  const [createTime, setCreateTime] = useState('09:00')
  const [createExpression, setCreateExpression] = useState('0 9 * * 1-5')
  const [saving, setSaving] = useState(false)
  const portal = useSharedUiPortal()
  const zh = (getLocale?.() || 'zh').startsWith('zh')

  const refresh = useCallback(async () => {
    try {
      const result = await schedule.catalog()
      const value = resultValue(result)
      if (!Array.isArray(value)) throw new Error(resultError(result, zh ? '加载自动化任务失败' : 'Could not load automation tasks.'))
      setTasks(value)
      setStatus('ready')
      setError('')
      const counted: Record<string, number> = {}
      await Promise.all(value.map(async task => {
        try {
          const history = resultValue<HistoryPage>(await schedule.history({ id: task.id, limit: 100 }))
          counted[task.id] = Array.isArray(history?.records) ? history.records.length : historyCount(task)
        } catch { counted[task.id] = historyCount(task) }
      }))
      setRunCounts(counted)
    } catch (cause) {
      setStatus('error')
      setError(cause instanceof Error ? cause.message : (zh ? '加载自动化任务失败' : 'Could not load automation tasks.'))
    }
  }, [schedule, zh])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    if (typeof subscribeChanged !== 'function') return
    const stop = subscribeChanged(() => { void refresh() })
    return () => { if (typeof stop === 'function') stop() }
  }, [subscribeChanged, refresh])

  const counts = useMemo(() => ({
    all: tasks.length,
    active: tasks.filter(task => task.status === 'active').length,
    paused: tasks.filter(task => task.status === 'paused').length,
    ended: tasks.filter(task => task.status === 'ended').length,
  }), [tasks])
  const totalRuns = useMemo(() => tasks.reduce((sum, task) => sum + (runCounts[task.id] ?? historyCount(task)), 0), [tasks, runCounts])
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return tasks.filter(task => {
      if (statusFilter !== 'all' && task.status !== statusFilter) return false
      if (category !== 'all' && categoryOf(task) !== category) return false
      if (!needle) return true
      return `${task.title || ''} ${task.prompt || ''} ${formatFrequency(task, zh)} ${targetLabel(task, zh)}`.toLowerCase().includes(needle)
    }).sort((a, b) => Date.parse(a.scheduledAt || '') - Date.parse(b.scheduledAt || ''))
  }, [tasks, statusFilter, category, query, zh])

  const setTaskBusy = (id: string, action?: string) => setBusy(prev => {
    const next = { ...prev }
    if (action) next[id] = action; else delete next[id]
    return next
  })

  const toggleTask = async (task: ScheduleTask) => {
    if (busy[task.id]) return
    setTaskBusy(task.id, 'toggle')
    try {
      const result = await schedule.edit({ id: task.id, action: 'update', patch: { active: task.status !== 'active' }, expectedUpdatedAt: task.updatedAt ?? null })
      if (resultValue(result) === undefined) throw new Error(resultError(result, zh ? '操作失败' : 'Action failed.'))
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (zh ? '操作失败' : 'Action failed.'))
    } finally { setTaskBusy(task.id) }
  }

  const runTask = async (task: ScheduleTask) => {
    if (busy[task.id]) return
    setTaskBusy(task.id, 'run')
    try {
      const result = await schedule.run({ id: task.id })
      if (resultValue(result) === undefined) throw new Error(resultError(result, zh ? '运行失败' : 'Run failed.'))
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (zh ? '运行失败' : 'Run failed.'))
    } finally { setTaskBusy(task.id) }
  }

  const openDetail = async (task: ScheduleTask, tab: 'detail' | 'logs' = 'detail') => {
    void tab
    setDetail({ task, loading: true, error: '' })
    try {
      const result = await schedule.history({ id: task.id, limit: 20 })
      const value = resultValue<HistoryPage>(result)
      if (!value) throw new Error(resultError(result, zh ? '读取日志失败' : 'Could not load logs.'))
      setDetail(current => current && current.task.id === task.id ? { ...current, history: value, loading: false } : current)
    } catch (cause) {
      setDetail(current => current && current.task.id === task.id ? { ...current, loading: false, error: cause instanceof Error ? cause.message : (zh ? '读取日志失败' : 'Could not load logs.') } : current)
    }
  }

  const submitCreate = async () => {
    const title = createTitle.trim()
    const prompt = createPrompt.trim()
    if (!title || !prompt || saving) return
    setSaving(true)
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'
    const timing = createFrequency === 'daily'
      ? { kind: 'daily', daily: { time: `${createTime}:00`, time_zone: zone } }
      : createFrequency === 'weekly'
        ? { kind: 'weekly', weekly: { time: `${createTime}:00`, time_zone: zone, weekdays: [1, 2, 3, 4, 5] } }
        : { kind: 'cron', cron: { expression: createExpression.trim() || '0 9 * * 1-5', time_zone: zone } }
    try {
      const result = await schedule.create({ title, prompt, timing })
      if (resultValue(result) === undefined) throw new Error(resultError(result, zh ? '创建失败' : 'Create failed.'))
      setCreateOpen(false)
      setCreateTitle('')
      setCreatePrompt('')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (zh ? '创建失败' : 'Create failed.'))
    } finally { setSaving(false) }
  }

  const retainedDetail = useRef(detail)
  if (detail !== null) retainedDetail.current = detail
  const filteredDetail = detail ?? retainedDetail.current
  const historyRecords = filteredDetail?.history?.records ?? filteredDetail?.task?.deliveryHistory?.records ?? []

  return (
    <section className="dshSchedulesPage" aria-label={zh ? '自动化任务' : 'Automation tasks'} data-testid="task-manager-page">
      <style>{CSS}</style>
      <div className="dshSchedulesScroll">
        <header className="dshSchedulesBanner">
          <div className="dshSchedulesBannerInner">
            <span className="dshSchedulesEyebrow">LUOKUI AI · {zh ? '自动编排' : 'AUTOMATION'}</span>
            <h1>{zh ? '自动化任务' : 'Automation tasks'}</h1>
            <p>{zh ? '将定时巡检、事件触发与订阅联动交给智能体自动闭环执行。' : 'Let agents run scheduled checks, event triggers and subscription workflows automatically.'}</p>
            <div className="dshSchedulesBannerActions">
              <button type="button" className="dshSchedulesPrimary" onClick={() => setCreateOpen(true)}>
                <RiAddLine size={16} aria-hidden />{zh ? '新建自动化任务' : 'New automation task'}
              </button>
              <span className="dshSchedulesStats">
                {zh ? `已配置 ${counts.all} 条 · 运行中 ${counts.active} 条 · 累计执行 ${totalRuns} 次` : `${counts.all} configured · ${counts.active} running · ${totalRuns} runs`}
              </span>
            </div>
          </div>
        </header>
        <div className="dshSchedulesContent">
          <div className="dshSchedulesToolbar">
            <div className="dshSchedulesTabs" role="group" aria-label={zh ? '任务状态' : 'Task status'}>
              {([
                ['all', zh ? '全部任务' : 'All tasks'],
                ['active', zh ? '运行中' : 'Running'],
                ['paused', zh ? '已暂停' : 'Paused'],
                ['ended', zh ? '已结束' : 'Ended'],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" className="dshSchedulesTab" data-selected={statusFilter === key ? 'true' : undefined} aria-pressed={statusFilter === key} onClick={() => setStatusFilter(key)}>
                  {label}<span className="dshSchedulesTabCount">{counts[key]}</span>
                </button>
              ))}
            </div>
            <label className="dshSchedulesSearch">
              <RiSearchLine size={15} aria-hidden />
              <input value={query} onChange={event => setQuery(event.target.value)} placeholder={zh ? '搜索任务名称、触发器或 Bot…' : 'Search tasks, triggers or bots…'} aria-label={zh ? '搜索自动化任务' : 'Search automation tasks'} />
            </label>
          </div>
          <div className="dshSchedulesCategories" role="group" aria-label={zh ? '任务类型' : 'Task type'}>
            {([
              ['all', zh ? '全部类型' : 'All types'],
              ['scheduled', zh ? '定时触发' : 'Scheduled'],
              ['event', zh ? '事件触发' : 'Event'],
              ['subscription', zh ? '订阅联动' : 'Subscription'],
            ] as const).map(([key, label]) => (
              <button key={key} type="button" className="dshSchedulesChip" data-selected={category === key ? 'true' : undefined} aria-pressed={category === key} onClick={() => setCategory(key)}>{label}</button>
            ))}
          </div>
          {error ? (
            <div className="dshSchedulesNotice" role="alert">
              <RiErrorWarningLine size={16} aria-hidden />{error}
              <button type="button" className="dshSchedulesAction" onClick={() => void refresh()}><RiRefreshLine size={13} aria-hidden />{zh ? '重试' : 'Retry'}</button>
            </div>
          ) : null}
          {status === 'loading' && tasks.length === 0 ? (
            <div className="dshSchedulesLoading" role="status"><RiClockwiseLine size={16} aria-hidden />{zh ? '正在加载自动化任务…' : 'Loading automation tasks…'}</div>
          ) : status === 'error' && tasks.length === 0 ? null : visible.length === 0 ? (
            <div className="dshSchedulesEmpty">
              <RiCalendarScheduleLine size={30} aria-hidden />
              <strong>{zh ? '还没有匹配的自动化任务' : 'No matching automation tasks'}</strong>
              <span>{zh ? '点击右上角新建一个定时任务，或调整筛选条件。' : 'Create a scheduled task or adjust the filters.'}</span>
            </div>
          ) : (
            <div className="dshSchedulesGrid">
              {visible.map(task => {
                const title = task.title || (zh ? '未命名任务' : 'Untitled task')
                const trigger = formatFrequency(task, zh)
                const active = task.status === 'active'
                const last = task.lastDelivery
                const runs = runCounts[task.id] ?? historyCount(task)
                const statusLabel = active
                  ? (last ? `${zh ? '成功' : 'Success'} · ${relativeTime(last.deliveredAt || last.scheduledAt, zh)} · ${zh ? '累计' : 'Total'} ${runs} ${zh ? '次' : 'runs'}` : `${zh ? '待运行' : 'Scheduled'} · ${relativeTime(task.scheduledAt, zh)}`)
                  : `${task.status === 'paused' ? (zh ? '已暂停' : 'Paused') : (zh ? '已结束' : 'Ended')} · ${relativeTime(last?.deliveredAt || task.updatedAt, zh)} · ${zh ? '累计' : 'Total'} ${runs} ${zh ? '次' : 'runs'}`
                const categoryValue = categoryOf(task)
                return (
                  <article key={task.id} className="dshSchedulesCard" onClick={() => { void openDetail(task) }}>
                    <div className="dshSchedulesCardHead">
                      <div className="dshSchedulesCardTitleWrap">
                        <span className="dshSchedulesCardIcon" aria-hidden>
                          {categoryValue === 'subscription' ? <RiSparkling2Line size={18} /> : categoryValue === 'event' ? <RiFileList3Line size={18} /> : <RiCalendarScheduleLine size={18} />}
                        </span>
                        <div>
                          <h2 className="dshSchedulesCardTitle">{title}</h2>
                          <p className="dshSchedulesCardMeta">
                            {trigger}{task.timeZone ? ` (${task.timeZone})` : ''} · {targetLabel(task, zh)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button" role="switch" aria-checked={active} aria-label={`${active ? (zh ? '停用' : 'Disable') : (zh ? '启用' : 'Enable')}: ${title}`}
                        className="dshSchedulesSwitch" disabled={Boolean(busy[task.id]) || task.status === 'ended'}
                        onClick={event => { event.stopPropagation(); void toggleTask(task) }}
                      />
                    </div>
                    <p className="dshSchedulesCardPrompt">{task.prompt || (zh ? '暂无任务说明' : 'No instruction')}</p>
                    <div className="dshSchedulesCardFoot">
                      <span className="dshSchedulesCardStatus">
                        <span className="dshSchedulesDot" data-status={task.status || 'active'} aria-hidden />{statusLabel}
                      </span>
                      <div className="dshSchedulesCardActions">
                        <button type="button" className="dshSchedulesAction" disabled={Boolean(busy[task.id])} onClick={event => { event.stopPropagation(); void runTask(task) }}>
                          <RiPlayLine size={13} aria-hidden />{busy[task.id] === 'run' ? (zh ? '运行中…' : 'Running…') : (zh ? '立即运行' : 'Run now')}
                        </button>
                        <button type="button" className="dshSchedulesAction" onClick={event => { event.stopPropagation(); void openDetail(task, 'logs') }}>
                          <RiFileList3Line size={13} aria-hidden />{zh ? '日志' : 'Logs'}
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </div>
      {portal ? (
        <Drawer
          placement="end"
          size="lg"
          isOpen={Boolean(detail)}
          onOpenChange={open => { if (!open) setDetail(null) }}
          UNSTABLE_portalContainer={portal}
          aria-label={filteredDetail ? (filteredDetail.task.title || (zh ? '任务详情' : 'Task details')) : (zh ? '任务详情' : 'Task details')}
        >
          {filteredDetail ? (
            <>
              <DrawerHeader
                title={filteredDetail.task.title || (zh ? '未命名任务' : 'Untitled task')}
                description={`${formatFrequency(filteredDetail.task, zh)} · ${targetLabel(filteredDetail.task, zh)}`}
                closeLabel={zh ? '关闭' : 'Close'}
              />
              <DrawerBody className="dshSchedulesDrawerBody">
                <div className="dshSchedulesDrawerHero">
                  <div className="dshSchedulesDrawerTags">
                    <span className="dshSchedulesTag" data-tone="brand">{categoryOf(filteredDetail.task) === 'subscription' ? (zh ? '订阅联动' : 'Subscription') : categoryOf(filteredDetail.task) === 'event' ? (zh ? '事件触发' : 'Event') : (zh ? '定时触发' : 'Scheduled')}</span>
                    <span className="dshSchedulesTag">{filteredDetail.task.status === 'active' ? (zh ? '运行中' : 'Running') : filteredDetail.task.status === 'paused' ? (zh ? '已暂停' : 'Paused') : (zh ? '已结束' : 'Ended')}</span>
                  </div>
                  <p className="dshSchedulesDrawerPrompt">{filteredDetail.task.prompt || (zh ? '暂无任务说明' : 'No instruction')}</p>
                </div>
                <div className="dshSchedulesDrawerStats">
                  <div><span>{zh ? '触发器' : 'Trigger'}</span><strong>{formatFrequency(filteredDetail.task, zh)}</strong></div>
                  <div><span>{zh ? '下次计划时间' : 'Next run'}</span><strong>{formatDateTime(filteredDetail.task.scheduledAt, zh)}</strong></div>
                  <div><span>{zh ? '投递目标' : 'Target'}</span><strong>{targetLabel(filteredDetail.task, zh)}</strong></div>
                  <div><span>{zh ? '累计执行' : 'Total runs'}</span><strong>{historyRecords.length || historyCount(filteredDetail.task)} {zh ? '次' : 'runs'}</strong></div>
                </div>
                <section>
                  <h3 style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 600 }}>{zh ? '执行日志' : 'Run history'}</h3>
                  {filteredDetail.loading ? <p style={{ margin: 0, fontSize: 13, color: 'var(--dsw-alias-label-tertiary)' }}>{zh ? '正在读取日志…' : 'Loading logs…'}</p>
                    : filteredDetail.error ? <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--dsw-alias-state-error-primary)' }}>{filteredDetail.error}</p>
                    : historyRecords.length === 0 ? <p style={{ margin: 0, fontSize: 13, color: 'var(--dsw-alias-label-tertiary)' }}>{zh ? '暂无执行记录' : 'No runs yet'}</p>
                    : (
                      <ul className="dshSchedulesHistory">
                        {historyRecords.map((record, index) => (
                          <li key={record.messageId || index}>
                            <strong>{formatDateTime(record.deliveredAt || record.scheduledAt, zh)}</strong>
                            <span>{zh ? '已投递至' : 'Delivered to'} {record.targetSessionId || '—'}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                </section>
              </DrawerBody>
              <DrawerFooter className="dshSchedulesDrawerFooter">
                <button type="button" className="dshSchedulesAction" onClick={() => setDetail(null)}>{zh ? '关闭' : 'Close'}</button>
                <button type="button" className="dshSchedulesPrimary" disabled={Boolean(busy[filteredDetail.task.id])} onClick={() => { void runTask(filteredDetail.task) }}>
                  <RiPlayLine size={14} aria-hidden />{zh ? '立即运行' : 'Run now'}
                </button>
              </DrawerFooter>
            </>
          ) : null}
        </Drawer>
      ) : null}
      {createOpen ? (
        <div className="dshSchedulesModal" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setCreateOpen(false) }}>
          <div className="dshSchedulesModalCard" role="dialog" aria-modal="true" aria-label={zh ? '新建自动化任务' : 'New automation task'}>
            <h2>{zh ? '新建自动化任务' : 'New automation task'}</h2>
            <div className="dshSchedulesModalBody">
              <label className="dshSchedulesField">
                <span>{zh ? '任务名称' : 'Task name'}</span>
                <input value={createTitle} onChange={event => setCreateTitle(event.target.value)} placeholder={zh ? '例如：每日经营简报' : 'e.g. Daily business brief'} />
              </label>
              <label className="dshSchedulesField">
                <span>{zh ? '任务指令' : 'Task instruction'}</span>
                <textarea value={createPrompt} onChange={event => setCreatePrompt(event.target.value)} placeholder={zh ? '描述每次自动执行时需要完成的工作…' : 'Describe what should run each time…'} />
              </label>
              <div className="dshSchedulesFieldRow">
                <label className="dshSchedulesField">
                  <span>{zh ? '触发频率' : 'Frequency'}</span>
                  <select value={createFrequency} onChange={event => setCreateFrequency(event.target.value as 'daily' | 'weekly' | 'cron')}>
                    <option value="daily">{zh ? '每天' : 'Daily'}</option>
                    <option value="weekly">{zh ? '工作日（周一至周五）' : 'Weekdays (Mon–Fri)'}</option>
                    <option value="cron">{zh ? '自定义 Cron' : 'Custom Cron'}</option>
                  </select>
                </label>
                {createFrequency === 'cron' ? (
                  <label className="dshSchedulesField">
                    <span>Cron</span>
                    <input value={createExpression} onChange={event => setCreateExpression(event.target.value)} placeholder="0 9 * * 1-5" />
                  </label>
                ) : (
                  <label className="dshSchedulesField">
                    <span>{zh ? '执行时间' : 'Time'}</span>
                    <input type="time" value={createTime} onChange={event => setCreateTime(event.target.value)} />
                  </label>
                )}
              </div>
            </div>
            <div className="dshSchedulesModalActions">
              <button type="button" className="dshSchedulesAction" disabled={saving} onClick={() => setCreateOpen(false)}>{zh ? '取消' : 'Cancel'}</button>
              <button type="button" className="dshSchedulesPrimary" disabled={saving || !createTitle.trim() || !createPrompt.trim()} onClick={() => { void submitCreate() }}>
                <RiCheckLine size={14} aria-hidden />{saving ? (zh ? '创建中…' : 'Creating…') : (zh ? '创建任务' : 'Create task')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}

export default SchedulesPage
