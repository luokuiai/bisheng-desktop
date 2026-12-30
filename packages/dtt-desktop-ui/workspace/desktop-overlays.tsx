"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react"
import { createPortal } from "react-dom"
import {
  RiApps2Line,
  RiArrowRightSLine,
  RiBookOpenLine,
  RiChat3Line,
  RiChatAiLine,
  RiCheckboxCircleLine,
  RiCloseLine,
  RiContrast2Line,
  RiDeleteBin6Line,
  RiImageAiLine,
  RiInformationLine,
  RiKanbanView2,
  RiNotification3Line,
  RiPaletteLine,
  RiPlugLine,
  RiRobot2Line,
  RiRssLine,
  RiSearchLine,
  RiSettings4Line,
  RiSparkling2Line,
  RiTimerFlashLine,
  RiUserSmileLine,
} from "@remixicon/react"
import { cx } from "@/utils/cx"

type IconComponent = ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>

interface EnterpriseBridge {
  notifications?: () => Promise<unknown>
  notificationAction?: (input: unknown) => Promise<unknown>
}

function bridge(): EnterpriseBridge | undefined {
  return (window as unknown as { dshEnterpriseChat?: EnterpriseBridge }).dshEnterpriseChat
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function listOf(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter(isRecord)
  if (isRecord(value) && Array.isArray(value.data)) return value.data.filter(isRecord)
  return []
}

function stringOf(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : ""
}

function numberOrNull(value: unknown): number | null {
  const n = Number(value)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

function relativeTime(value: unknown): string {
  const time = typeof value === "string" || typeof value === "number" ? new Date(value).getTime() : NaN
  if (!Number.isFinite(time)) return ""
  const elapsed = Math.max(0, Date.now() - time)
  if (elapsed < 60_000) return "刚刚"
  if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)} 分钟前`
  if (elapsed < 86_400_000) return `${Math.floor(elapsed / 3_600_000)} 小时前`
  if (elapsed < 7 * 86_400_000) return `${Math.floor(elapsed / 86_400_000)} 天前`
  const date = new Date(time)
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

function openWorkspaceRoute(route: string): void {
  const button = document.querySelector<HTMLElement>(`.dshWorkspaceRail [data-workspace-route="${route}"]`)
  if (button) button.click()
  else window.dispatchEvent(new CustomEvent("dtt:open-workspace-route", { detail: { route } }))
}

function openSettingsPage(page: string): void {
  window.dispatchEvent(new CustomEvent("dtt:open-settings-page", { detail: { page } }))
}

type NoticeCategory = "approval" | "subscription" | "system"
type NoticeAction = { id: string; label: string; variant?: "primary" | "secondary" }

interface NoticeEntry {
  id: string
  kind: "message" | "task" | "request"
  rawId: number
  category: NoticeCategory
  tag: string
  source: string
  title: string
  body: string
  time: string
  unread: boolean
  priority?: boolean
  actions: NoticeAction[]
  targetModule?: string
}

interface MessageContentPart {
  type?: unknown
  content?: unknown
  metadata?: unknown
}

interface MessageItem extends Record<string, unknown> {
  id?: unknown
  content?: unknown
  action_code?: unknown
  is_read?: unknown
  create_time?: unknown
  update_time?: unknown
}

interface ApprovalTask extends Record<string, unknown> {
  task_id?: unknown
  id?: unknown
  instance_id?: unknown
  scenario_code?: unknown
  scenario_name?: unknown
  business_name?: unknown
  status?: unknown
  applicant_user_name?: unknown
  applicant_department_name?: unknown
  create_time?: unknown
  update_time?: unknown
}

function messageTarget(item: MessageItem): { name: string; type: string; scenario: string } {
  const parts = Array.isArray(item.content) ? item.content.filter(isRecord) as MessageContentPart[] : []
  const target = parts.find(part => part.type === "target" || part.type === "business_url")
  const metadata = isRecord(target?.metadata) ? target.metadata : {}
  const data = isRecord(metadata.data) ? metadata.data : {}
  const name = stringOf(target?.content).replace(/^--+/, "").trim() || stringOf(data.business_name) || stringOf(metadata.business_name)
  return {
    name,
    type: stringOf(metadata.business_type) || stringOf(data.business_type),
    scenario: stringOf(metadata.scenario_code) || stringOf(data.scenario_code),
  }
}

function messageCopy(item: MessageItem): Omit<NoticeEntry, "id" | "kind" | "rawId" | "time" | "unread"> {
  const parts = Array.isArray(item.content) ? item.content.filter(isRecord) as MessageContentPart[] : []
  const systemPart = parts.find(part => part.type === "system_text")
  const code = stringOf(item.action_code) || stringOf(systemPart?.content)
  const target = messageTarget(item)
  const name = target.name ? `「${target.name}」` : ""
  const fallback = parts.map(part => stringOf(part.content)).filter(Boolean).join(" ").replace(/^@\S+\s*/u, "").trim()

  if (code === "approval_instance_approved") return { category: "approval", tag: "审批动态", source: "审批中心", title: `${name || "审批申请"}已通过`, body: "申请已完成审批并执行发布，可在审批中心查看完整记录。", actions: [{ id: "open-approval", label: "查看审批", variant: "secondary" }] }
  if (code === "approval_task_rejected") return { category: "approval", tag: "审批动态", source: "审批中心", title: `${name || "审批申请"}已被驳回`, body: "审批人已驳回该申请，请前往审批中心查看驳回原因。", actions: [{ id: "open-approval", label: "查看审批", variant: "secondary" }] }
  if (code === "approval_instance_withdrawn" || code === "approval_instance_cancelled") return { category: "approval", tag: "审批动态", source: "审批中心", title: `${name || "审批申请"}已取消`, body: "该申请已撤回或取消，无需继续处理。", actions: [{ id: "open-approval", label: "查看审批", variant: "secondary" }] }
  if (code === "approval_task_pending") return { category: "approval", tag: "审批待办", source: "审批中心", title: `${name || "审批事项"}等待审批`, body: "有新的审批任务到达当前处理节点，请及时查看并处理。", actions: [{ id: "open-approval", label: "前往审批", variant: "primary" }] }
  if (code.startsWith("approval_exception") || code === "approval_execute_failed") return { category: "approval", tag: "审批异常", source: "审批中心", title: `${name || "审批流程"}处理异常`, body: "审批流程执行出现异常，请前往审批中心查看处理建议。", actions: [{ id: "open-approval", label: "查看审批", variant: "secondary" }] }
  if (code === "knowledge_space_deleted") return { category: "subscription", tag: "知识空间", source: "知识空间", title: `${name || "知识空间"}已删除`, body: "知识空间已被管理员删除，相关文档与索引已停止检索。", actions: [{ id: "open-knowledge", label: "查看知识空间", variant: "secondary" }] }
  if (/channel|subscribe|member|menu_access|knowledge_space/i.test(code) || target.type === "channel" || target.type === "knowledge_space") {
    const subscription = /channel|subscribe/i.test(code) || target.type === "channel" || /频道|订阅/.test(target.scenario)
    if (subscription) {
      return {
        category: "subscription",
        tag: "订阅与协作",
        source: "订阅频道",
        title: target.name ? `「${target.name}」有新的订阅与协作动态` : "订阅与协作有新动态",
        body: fallback && !fallback.startsWith(code) ? fallback : "订阅频道相关申请或协作更新，请及时前往频道查看。",
        actions: [{ id: "open-channel", label: "前往频道", variant: "secondary" }],
        targetModule: "channel",
      }
    }
    return {
      category: "subscription",
      tag: "订阅与协作",
      source: "知识空间",
      title: target.name ? `「${target.name}」知识空间有新的变更` : "知识空间有新的变更",
      body: fallback && !fallback.startsWith(code) ? fallback : "知识空间成员或权限发生更新，请前往知识空间查看。",
      actions: [{ id: "open-knowledge", label: "查看知识空间", variant: "secondary" }],
      targetModule: "knowledge",
    }
  }
  if (/app_publish|app_stopped|app_resumed|automation|schedule|task/i.test(code)) {
    return {
      category: "system",
      tag: "自动化与系统",
      source: target.scenario === "app_publish_request" ? "应用工场" : "自动化调度",
      title: target.name ? `「${target.name}」自动化任务已更新` : "自动化任务已更新",
      body: fallback && !fallback.startsWith(code) ? fallback : "自动化任务状态已更新，可前往对应工作区查看运行记录。",
      actions: [{ id: "open-automation", label: "查看运行日志", variant: "secondary" }],
      targetModule: "/panel/schedules",
    }
  }
  return {
    category: "system",
    tag: "系统通知",
    source: "工作台",
    title: target.name ? `「${target.name}」有新动态` : "工作台通知",
    body: fallback && !fallback.startsWith(code) ? fallback : "你有一条新的工作台通知，请及时查看。",
    actions: [],
  }
}

function buildNotices(payload: unknown): NoticeEntry[] {
  if (!isRecord(payload)) return []
  const entries: NoticeEntry[] = []
  for (const value of listOf(payload.tasks)) {
    const task = value as ApprovalTask
    const rawId = numberOrNull(task.task_id ?? task.id)
    if (!rawId || stringOf(task.status) !== "pending") continue
    const title = stringOf(task.business_name) || stringOf(task.scenario_name) || "审批事项"
    const applicant = [stringOf(task.applicant_department_name), stringOf(task.applicant_user_name)].filter(Boolean).join(" · ")
    const scenario = stringOf(task.scenario_name) || "业务"
    const scenarioCode = stringOf(task.scenario_code)
    const channel = /channel/i.test(scenarioCode)
    entries.push({
      id: `task:${rawId}`,
      kind: "task",
      rawId,
      category: "approval",
      tag: "审批待办",
      source: "审批中心",
      title: `「${title}」有 1 条成员加入申请待审批`,
      body: `${applicant || "申请人"} 提交的${scenario}申请等待处理，请尽快完成审批。`,
      time: relativeTime(task.update_time ?? task.create_time),
      unread: true,
      priority: true,
      actions: [
        { id: "approve", label: "批准", variant: "primary" },
        { id: "reject", label: "驳回", variant: "secondary" },
        channel ? { id: "open-channel", label: "前往频道", variant: "secondary" } : { id: "open-approval", label: "查看详情", variant: "secondary" },
      ],
      targetModule: channel ? "channel" : undefined,
    })
  }
  for (const value of listOf(payload.requests)) {
    const request = value as ApprovalTask
    const rawId = numberOrNull(request.instance_id ?? request.id)
    if (!rawId || !/^(pending|exception|execute_failed)$/i.test(stringOf(request.status))) continue
    const title = stringOf(request.business_name) || stringOf(request.scenario_name) || "审批事项"
    const scenario = stringOf(request.scenario_name) || "审批"
    const scenarioCode = stringOf(request.scenario_code)
    const channel = /channel/i.test(scenarioCode)
    const approver = stringOf(request.current_approver_names)
    entries.push({
      id: `request:${rawId}`,
      kind: "request",
      rawId,
      category: "approval",
      tag: "我的申请",
      source: "审批中心",
      title: `「${title}」审批中`,
      body: `${stringOf(request.applicant_department_name) || "申请人"}提交的${scenario}申请正在等待${approver || "审批人"}处理。`,
      time: relativeTime(request.update_time ?? request.create_time),
      unread: true,
      actions: [channel ? { id: "open-channel", label: "前往频道", variant: "secondary" } : { id: "open-approval", label: "查看进度", variant: "secondary" }],
      targetModule: channel ? "channel" : undefined,
    })
  }
  for (const value of listOf(payload.messages)) {
    const message = value as MessageItem
    const rawId = numberOrNull(message.id)
    if (!rawId) continue
    const copy = messageCopy(message)
    entries.push({
      id: `message:${rawId}`,
      kind: "message",
      rawId,
      ...copy,
      time: relativeTime(message.create_time ?? message.update_time),
      unread: message.is_read !== true,
    })
  }
  return entries
}

function noticeIcon(entry: NoticeEntry): IconComponent {
  if (entry.category === "approval") return RiCheckboxCircleLine
  if (entry.category === "subscription") return entry.tag === "知识空间" || entry.source === "知识空间" ? RiBookOpenLine : RiRssLine
  if (entry.source === "自动化调度") return RiTimerFlashLine
  return RiNotification3Line
}

function noticeTone(entry: NoticeEntry): string {
  if (entry.category === "approval") return "bg-status-orange-background text-status-orange-text"
  if (entry.category === "subscription") return "bg-status-blue-background text-status-blue-text"
  return "bg-background-tertiary-default text-foreground-icon-secondary"
}

function NotificationDrawer({
  open,
  onClose,
  onOpenPreferences,
}: {
  open: boolean
  onClose: () => void
  onOpenPreferences: () => void
}) {
  const [entries, setEntries] = useState<NoticeEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [tab, setTab] = useState<"all" | "unread" | "approval" | "subscription" | "system">("all")
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set())
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set())
  const [markingAll, setMarkingAll] = useState(false)
  const alive = useRef(true)

  const refresh = useCallback(async () => {
    const api = bridge()
    if (!api?.notifications) return
    setLoading(true)
    setError(false)
    try {
      const data = await api.notifications()
      if (!alive.current) return
      setEntries(buildNotices(data))
      setReadIds(new Set())
    } catch {
      if (alive.current) setError(true)
    } finally {
      if (alive.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    if (!open) return
    setTab("all")
    void refresh()
  }, [open, refresh])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        onClose()
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [open, onClose])

  const isUnread = useCallback((entry: NoticeEntry) => entry.unread && !readIds.has(entry.id), [readIds])
  const unread = entries.filter(isUnread)
  const counts = useMemo(() => ({
    all: entries.length,
    unread: unread.length,
    approval: entries.filter(entry => entry.category === "approval").length,
    subscription: entries.filter(entry => entry.category === "subscription").length,
    system: entries.filter(entry => entry.category === "system").length,
  }), [entries, unread.length])
  const visible = tab === "unread" ? unread : tab === "all" ? entries : entries.filter(entry => entry.category === tab)
  const tabs: { id: typeof tab; label: string }[] = [
    { id: "all", label: "全部" },
    { id: "unread", label: "未读" },
    { id: "approval", label: "审批" },
    { id: "subscription", label: "订阅与协作" },
    { id: "system", label: "自动化与系统" },
  ]

  const markRead = async (entry: NoticeEntry) => {
    if (!isUnread(entry)) return
    if (entry.kind === "message") {
      try {
        await bridge()?.notificationAction?.({ action: "mark_read", messageId: entry.rawId })
      } catch {
        return
      }
    }
    setReadIds(current => new Set(current).add(entry.id))
    window.dispatchEvent(new CustomEvent("dsh-desktop:notifications-changed"))
  }

  const removeEntry = async (entry: NoticeEntry) => {
    if (busyIds.has(entry.id)) return
    setBusyIds(current => new Set(current).add(entry.id))
    try {
      if (entry.kind === "message") await bridge()?.notificationAction?.({ action: "delete", messageId: entry.rawId })
      setEntries(current => current.filter(item => item.id !== entry.id))
      window.dispatchEvent(new CustomEvent("dsh-desktop:notifications-changed"))
    } catch {
      // Keep the row when the platform rejects the delete request.
    } finally {
      setBusyIds(current => { const next = new Set(current); next.delete(entry.id); return next })
    }
  }

  const decideTask = async (entry: NoticeEntry, decision: "approve" | "reject") => {
    if (entry.kind !== "task" || busyIds.has(entry.id)) return
    setBusyIds(current => new Set(current).add(entry.id))
    try {
      await bridge()?.notificationAction?.({ action: "decision", taskId: entry.rawId, decision })
      setEntries(current => current.filter(item => item.id !== entry.id))
      window.dispatchEvent(new CustomEvent("dsh-desktop:notifications-changed"))
      void refresh()
    } catch {
      // Leave the approval card in place so the user can retry.
    } finally {
      setBusyIds(current => { const next = new Set(current); next.delete(entry.id); return next })
    }
  }

  const openNoticeTarget = (entry: NoticeEntry, actionId?: string) => {
    if (actionId === "approve" || actionId === "reject") {
      void decideTask(entry, actionId)
      return
    }
    void markRead(entry)
    if (actionId === "open-approval" || (!actionId && entry.category === "approval")) {
      onClose()
      window.dispatchEvent(new CustomEvent("dsh-desktop:open-approvals"))
      return
    }
    if (actionId === "open-channel" || entry.targetModule === "channel") {
      onClose()
      openWorkspaceRoute("/channel")
      return
    }
    if (actionId === "open-knowledge" || entry.targetModule === "knowledge") {
      onClose()
      openWorkspaceRoute("/knowledge")
      return
    }
    if (actionId === "open-automation" || entry.targetModule === "/panel/schedules") {
      onClose()
      openWorkspaceRoute("/panel/schedules")
    }
  }

  const markAllRead = async () => {
    if (markingAll || unread.length === 0) return
    setMarkingAll(true)
    try {
      if (entries.some(entry => entry.kind === "message")) {
        await bridge()?.notificationAction?.({ action: "mark_all_read" })
      }
      setReadIds(new Set(entries.map(entry => entry.id)))
      window.dispatchEvent(new CustomEvent("dsh-desktop:notifications-changed"))
    } catch {
      // Keep unread markers when the server refuses the bulk read.
    } finally {
      setMarkingAll(false)
    }
  }

  const cleanupRead = async () => {
    const readEntries = entries.filter(entry => !isUnread(entry))
    if (!readEntries.length) return
    const api = bridge()
    if (readEntries.some(entry => entry.kind === "message")) {
      try { await api?.notificationAction?.({ action: "cleanup_read" }) } catch { /* local cleanup still applies */ }
    }
    const removed = new Set(readEntries.map(entry => entry.id))
    setEntries(current => current.filter(entry => !removed.has(entry.id)))
    window.dispatchEvent(new CustomEvent("dsh-desktop:notifications-changed"))
  }

  if (!open || typeof document === "undefined") return null

  return createPortal(
    <div className="dshSettingsControl">
      <div className="fixed inset-0 z-[1200] flex justify-end bg-black/45 p-3 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="消息通知" data-dsh-settings-overlay="">
        <button type="button" tabIndex={-1} aria-label="关闭消息通知" className="absolute inset-0 cursor-default" onClick={onClose} />
        <aside className="relative z-10 flex h-full w-[min(500px,100%)] flex-col overflow-hidden rounded-[24px] bg-background-primary-default text-text-primary shadow-2xl ring-1 ring-border-button-default/60">
          <header className="shrink-0 px-5 pb-2 pt-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-title-3-semibold text-text-primary">消息通知</h2>
                <p className="mt-1 text-body-2-regular text-text-secondary">{counts.unread === 0 ? "没有未读通知" : `未读 ${counts.unread} 条`} · 共 {counts.all} 条工作台提醒</p>
              </div>
              <button type="button" aria-label="关闭" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full bg-background-secondary-default text-foreground-icon-secondary transition-colors hover:bg-background-secondary-hover hover:text-text-primary">
                <RiCloseLine className="size-4" aria-hidden />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2" role="tablist" aria-label="消息通知分类">
              {tabs.map(item => {
                const selected = tab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setTab(item.id)}
                    className={cx(
                      "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-body-2-medium transition-colors",
                      selected
                        ? "bg-accent-500/12 text-accent-700 ring-1 ring-accent-500/30 dark:bg-accent-400/18 dark:text-accent-300"
                        : "bg-background-secondary-default text-text-secondary hover:bg-background-secondary-hover hover:text-text-primary",
                    )}
                  >
                    <span>{item.label}</span>
                    <span className={cx("tabular-nums text-caption-1-medium", selected ? "text-accent-600 dark:text-accent-300" : "text-text-tertiary")}>{counts[item.id]}</span>
                  </button>
                )
              })}
            </div>
            <p className="mt-3 text-caption-1-regular text-text-tertiary">点击通知卡片可直达对应工作区处理</p>
            <div className="mt-2 flex items-center gap-2">
              <button type="button" disabled={markingAll || counts.unread === 0} onClick={() => void markAllRead()} className="rounded-lg bg-background-secondary-default px-2.5 py-1.5 text-caption-1-medium text-text-secondary transition-colors hover:bg-background-secondary-hover hover:text-text-primary disabled:cursor-default disabled:opacity-45">全部已读</button>
              <button type="button" disabled={counts.all === counts.unread} onClick={() => void cleanupRead()} className="rounded-lg bg-background-secondary-default px-2.5 py-1.5 text-caption-1-medium text-text-secondary transition-colors hover:bg-background-secondary-hover hover:text-text-primary disabled:cursor-default disabled:opacity-45">清理已读</button>
            </div>
          </header>

          <div className="dttOverlayScroll min-h-0 flex-1 overflow-y-auto px-4 pb-2">
            {loading && entries.length === 0 ? (
              <div className="flex h-48 items-center justify-center text-body-2-regular text-text-tertiary">正在加载消息…</div>
            ) : error && entries.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center gap-3 text-body-2-regular text-text-secondary">
                <span>消息通知加载失败</span>
                <button type="button" onClick={() => void refresh()} className="rounded-lg bg-background-secondary-default px-3 py-1.5 text-caption-1-medium text-text-primary hover:bg-background-secondary-hover">重试</button>
              </div>
            ) : visible.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center gap-2 text-center text-body-2-regular text-text-tertiary">
                <span className="grid size-10 place-items-center rounded-full bg-background-secondary-default"><RiNotification3Line className="size-4" aria-hidden /></span>
                <span>暂无{tab === "unread" ? "未读" : "匹配"}通知</span>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {visible.map(entry => {
                  const Icon = noticeIcon(entry)
                  const unread = isUnread(entry)
                  const busy = busyIds.has(entry.id)
                  return (
                    <article
                      key={entry.id}
                      className={cx(
                        "group/notice relative rounded-2xl border border-border-button-default/55 bg-background-secondary-default/45 p-4 transition-colors hover:bg-background-secondary-default/75",
                        unread && "border-accent-500/25 bg-background-primary-default",
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <span className={cx("grid size-9 shrink-0 place-items-center rounded-xl", noticeTone(entry))}>
                          <Icon className="size-[18px]" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex min-w-0 items-center gap-2">
                                {unread && <span className="mt-0.5 size-2 shrink-0 rounded-full bg-accent-500" aria-label="未读" />}
                                <h3 className="min-w-0 text-body-2-medium leading-5 text-text-primary">{entry.title}</h3>
                              </div>
                              <p className="mt-1 text-caption-1-regular text-text-tertiary">{[entry.tag, entry.source, entry.time].filter(Boolean).join(" · ")}</p>
                            </div>
                            {entry.priority && <span className="shrink-0 rounded-md bg-accent-500/12 px-2 py-0.5 text-caption-1-medium text-accent-700 dark:bg-accent-400/18 dark:text-accent-300">高优</span>}
                          </div>
                          <p className="mt-2.5 text-body-2-regular leading-5 text-text-secondary">{entry.body}</p>
                          {(entry.actions.length > 0 || entry.targetModule) && (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              {entry.actions.map(action => (
                                <button
                                  key={action.id}
                                  type="button"
                                  disabled={busy}
                                  onClick={event => { event.stopPropagation(); openNoticeTarget(entry, action.id) }}
                                  className={cx(
                                    "inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-caption-1-medium transition-colors disabled:cursor-default disabled:opacity-50",
                                    action.variant === "primary"
                                      ? "bg-accent-500 text-white hover:bg-accent-600"
                                      : "border border-border-button-default bg-background-primary-default text-text-primary hover:bg-background-secondary-hover",
                                  )}
                                >
                                  {action.label}
                                  {action.id.startsWith("open-") && action.label.includes("前往") ? <RiArrowRightSLine className="size-3.5" aria-hidden /> : null}
                                </button>
                              ))}
                            </div>
                          )}
                          <div className="mt-3 flex items-center justify-between gap-2 text-caption-1-regular text-text-tertiary">
                            {unread ? (
                              <button type="button" onClick={event => { event.stopPropagation(); void markRead(entry) }} className="rounded px-1 py-0.5 transition-colors hover:text-text-primary">标为已读</button>
                            ) : <span>已读</span>}
                            <button type="button" aria-label="删除通知" disabled={busy} onClick={event => { event.stopPropagation(); void removeEntry(entry) }} className="grid size-6 place-items-center rounded-md text-foreground-icon-tertiary transition-colors hover:bg-background-secondary-hover hover:text-status-rose-text disabled:opacity-40">
                              <RiDeleteBin6Line className="size-3.5" aria-hidden />
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </div>

          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-separator-border/60 px-5 py-4">
            <button type="button" onClick={onOpenPreferences} className="inline-flex items-center gap-1.5 rounded-xl border border-border-button-default bg-background-primary-default px-3 py-2 text-body-2-medium text-text-primary transition-colors hover:bg-background-secondary-hover">
              <RiSettings4Line className="size-4" aria-hidden />
              通知偏好设置
            </button>
            <button type="button" onClick={onClose} className="rounded-xl bg-accent-500 px-5 py-2 text-body-2-medium text-white transition-colors hover:bg-accent-600">完成</button>
          </footer>
        </aside>
      </div>
    </div>,
    document.body,
  )
}

interface PaletteItem {
  id: string
  group: string
  title: string
  subtitle: string
  badge?: string
  icon: IconComponent
  onRun: () => void
}

const MODULE_META: Record<string, { subtitle: string; icon: IconComponent }> = {
  "/chat": { subtitle: "切换工作台模块 · 多模型流式推理、工具调用与方案确认", icon: RiChatAiLine },
  "/multi-agent-chat": { subtitle: "切换工作台模块 · 多智能体角色编排、单聊与群聊协同", icon: RiRobot2Line },
  "/project-board": { subtitle: "切换工作台模块 · 拖拽流转工单、评论与 Token 消耗追踪", icon: RiKanbanView2 },
  "/ai-image-generation": { subtitle: "切换工作台模块 · 多模态图像生成、提示词对话与瀑布流画廊", icon: RiImageAiLine },
  "/ai-chat": { subtitle: "切换工作台模块 · 面向代码编辑与任务执行的智能工作台", icon: RiSparkling2Line },
  "/panel/schedules": { subtitle: "切换工作台模块 · 定时调度、事件触发与订阅联动工作流", icon: RiTimerFlashLine },
  "/knowledge": { subtitle: "切换工作台模块 · 企业与个人空间目录树、文档检索与上下文引用", icon: RiBookOpenLine },
  "/channel": { subtitle: "切换工作台模块 · 企业情报流、一键转任务与知识归档", icon: RiRssLine },
  "/plugins": { subtitle: "切换工作台模块 · 企业与个人扩展能力、MCP 连接器与安全工具管理", icon: RiPlugLine },
  "/apps": { subtitle: "切换工作台模块 · 零代码助手、可视化工作流与企业免登托管应用", icon: RiApps2Line },
  "/capabilities": { subtitle: "切换工作台模块 · 企业技能、个人快捷指令与系统工具沙箱", icon: RiSparkling2Line },
  "/skills": { subtitle: "切换工作台模块 · 企业技能、个人快捷指令与系统工具沙箱", icon: RiSparkling2Line },
}

function collectPaletteItems(close: () => void): PaletteItem[] {
  const items: PaletteItem[] = []
  const routeButtons = Array.from(document.querySelectorAll<HTMLElement>(".dshWorkspaceRail [data-workspace-route]"))
  const seenRoutes = new Set<string>()
  for (const button of routeButtons) {
    const route = button.getAttribute("data-workspace-route") || ""
    if (!route || seenRoutes.has(route)) continue
    seenRoutes.add(route)
    const label = button.getAttribute("aria-label") || button.textContent?.trim() || route
    const meta = MODULE_META[route] ?? { subtitle: `切换工作台模块 · 打开${label}`, icon: RiApps2Line }
    const active = button.getAttribute("aria-current") === "page"
    items.push({
      id: `module:${route}`,
      group: "切换工作台模块",
      title: label === "对话" ? "AI 对话" : label === "图像生成" ? "图像工作台" : label,
      subtitle: meta.subtitle,
      ...(active ? { badge: "当前" } : {}),
      icon: meta.icon,
      onRun: () => { close(); button.click() },
    })
  }
  if (!seenRoutes.has("/panel/schedules") && document.querySelector(".dshWorkspaceRail")) {
    items.push({ id: "module:/panel/schedules", group: "切换工作台模块", title: "自动化任务", subtitle: MODULE_META["/panel/schedules"]!.subtitle, icon: RiTimerFlashLine, onRun: () => { close(); openWorkspaceRoute("/panel/schedules") } })
  }
  items.push(
    { id: "action:profile", group: "客户端操作", title: "个人活动档案", subtitle: "个人资料、账号信息与活动贡献", icon: RiUserSmileLine, onRun: () => { close(); openWorkspaceRoute("/ai-profile") } },
    { id: "action:appearance", group: "客户端操作", title: "品牌主题与强调色", subtitle: "明暗模式、品牌主题与界面强调色", icon: RiPaletteLine, onRun: () => { close(); openSettingsPage("appearance") } },
    { id: "action:theme", group: "客户端操作", title: document.body.hasAttribute("data-ds-dark-theme") ? "切换为浅色模式" : "切换为深色模式", subtitle: "切换工作台明暗配色", icon: RiContrast2Line, onRun: () => { close(); document.querySelector<HTMLElement>("[data-workspace-theme-toggle]")?.click() } },
    { id: "action:settings", group: "客户端操作", title: "打开客户端偏好设置", subtitle: "常规、个人资料、外观与主题、工具与存储", icon: RiSettings4Line, onRun: () => { close(); openSettingsPage("general") } },
  )
  const localRows = Array.from(document.querySelectorAll<HTMLElement>('[data-dsh-sidebar-root] [role="treeitem"][data-row-key^="session:"]'))
  for (const row of localRows) {
    const title = row.querySelector<HTMLElement>('[class*="_title"]')?.textContent?.trim() || row.textContent?.trim().split("\n")[0]?.trim()
    if (!title) continue
    const time = row.querySelector<HTMLElement>('[class*="_time"]')?.textContent?.trim() || ""
    items.push({
      id: `local:${row.getAttribute("data-row-key")}`,
      group: "历史对话",
      title,
      subtitle: ["本地工作会话", time].filter(Boolean).join(" · "),
      icon: RiChat3Line,
      onRun: () => { close(); row.click() },
    })
  }
  const cloudRows = Array.from(document.querySelectorAll<HTMLElement>(".dshCloudHistoryRow > .dshHistoryRow"))
  for (const row of cloudRows) {
    const title = row.querySelector("span")?.textContent?.trim() || row.textContent?.trim()
    if (!title) continue
    const time = row.querySelector("time")?.textContent?.trim() || ""
    items.push({
      id: `cloud:${title}:${time}`,
      group: "历史对话",
      title,
      subtitle: ["云端会话", time].filter(Boolean).join(" · "),
      icon: RiChat3Line,
      onRun: () => { close(); row.click() },
    })
  }
  return items
}

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("")
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [actions, setActions] = useState<PaletteItem[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery("")
    setSelectedIndex(0)
    setActions(collectPaletteItems(onClose))
    const frame = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open, onClose])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return actions
    return actions.filter(action => `${action.title} ${action.subtitle} ${action.group}`.toLowerCase().includes(q))
  }, [actions, query])
  const safeIndex = Math.min(selectedIndex, Math.max(0, filtered.length - 1))

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [open, onClose])

  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>("[data-palette-active=true]")
    active?.scrollIntoView({ block: "nearest" })
  }, [safeIndex, filtered.length])

  if (!open || typeof document === "undefined") return null
  const runAction = (item: PaletteItem | undefined) => {
    if (!item) return
    setQuery("")
    setSelectedIndex(0)
    item.onRun()
  }

  return createPortal(
    <div className="dshSettingsControl">
      <div className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="全局命令面板" data-dsh-settings-overlay="">
        <button type="button" tabIndex={-1} aria-label="关闭全局命令面板" className="absolute inset-0 cursor-default" onClick={onClose} />
        <section className="relative z-10 flex h-[min(584px,calc(100vh-64px))] w-[min(780px,calc(100vw-32px))] flex-col overflow-hidden rounded-[24px] bg-background-primary-default text-text-primary shadow-2xl ring-1 ring-border-button-default/60">
          <div className="border-b border-separator-border/55 p-3">
            <div className="relative">
              <RiSearchLine className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-tertiary" aria-hidden />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={event => { setQuery(event.target.value); setSelectedIndex(0) }}
                onKeyDown={event => {
                  if (event.key === "Escape") {
                    event.preventDefault()
                    event.stopPropagation()
                    onClose()
                  } else if (event.key === "ArrowDown") {
                    event.preventDefault()
                    setSelectedIndex(index => Math.min(Math.max(0, filtered.length - 1), index + 1))
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault()
                    setSelectedIndex(index => Math.max(0, index - 1))
                  } else if (event.key === "Enter") {
                    event.preventDefault()
                    runAction(filtered[safeIndex])
                  }
                }}
                placeholder="搜索模块、会话、知识文档或输入操作..."
                aria-label="搜索模块、会话、知识文档或输入操作"
                className="h-11 w-full rounded-xl border-0 bg-background-secondary-default pl-10 pr-3 text-body-regular text-text-primary outline-none ring-0 placeholder:text-text-tertiary focus:ring-2 focus:ring-accent-500/25"
              />
            </div>
          </div>
          <div ref={listRef} className="dttOverlayScroll min-h-0 flex-1 overflow-y-auto p-2.5">
            {filtered.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
                <p className="text-body-medium text-text-primary">未找到匹配项</p>
                <p className="text-body-2-regular text-text-secondary">试试搜索「对话」「看板」「频道」或「设置」</p>
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {filtered.map((item, index) => {
                  const Icon = item.icon
                  const active = index === safeIndex
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-palette-active={active ? "true" : undefined}
                      onMouseEnter={() => setSelectedIndex(index)}
                      onClick={() => runAction(item)}
                      className={cx(
                        "flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-start transition-colors",
                        "outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                        active ? "bg-accent-50 text-text-primary dark:bg-accent-950/60" : "hover:bg-background-secondary-hover",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className={cx("grid size-8 shrink-0 place-items-center rounded-lg", active ? "bg-accent-500 text-white" : "bg-background-tertiary-default text-foreground-icon-secondary")}>
                          <Icon className="size-4" aria-hidden />
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-body-medium text-text-primary">{item.title}</span>
                            {item.badge && <span className="rounded-md bg-accent-500/12 px-1.5 py-px text-caption-1-medium text-accent-700 dark:bg-accent-400/18 dark:text-accent-300">{item.badge}</span>}
                          </span>
                          <span className="truncate text-caption-1-regular text-text-secondary">{item.subtitle}</span>
                        </span>
                      </span>
                      <RiArrowRightSLine className="size-4 shrink-0 text-foreground-icon-tertiary" aria-hidden />
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          <footer className="flex shrink-0 items-center justify-between border-t border-separator-border/55 bg-background-secondary-default px-4 py-2 text-caption-1-regular text-text-tertiary">
            <span>↑↓ 选择 · Enter 确认 · Esc 关闭</span>
            <span className="flex items-center gap-1.5">快捷键 <kbd className="rounded-md border border-border-button-default bg-background-primary-default px-1.5 py-0.5 font-sans text-caption-1-medium text-text-secondary">⌘K</kbd></span>
          </footer>
        </section>
      </div>
    </div>,
    document.body,
  )
}

export function DesktopOverlays() {
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)

  useEffect(() => {
    const openNotifications = () => { setPaletteOpen(false); setNotificationsOpen(true) }
    const openPalette = () => { setNotificationsOpen(false); setPaletteOpen(true) }
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return
      const target = event.target as HTMLElement | null
      if (target?.closest("input, textarea, [contenteditable=true]")) return
      event.preventDefault()
      event.stopImmediatePropagation()
      setPaletteOpen(current => !current)
      setNotificationsOpen(false)
    }
    window.addEventListener("dtt:open-notifications", openNotifications)
    window.addEventListener("dtt:open-command-palette", openPalette)
    window.addEventListener("keydown", onKeyDown, true)
    return () => {
      window.removeEventListener("dtt:open-notifications", openNotifications)
      window.removeEventListener("dtt:open-command-palette", openPalette)
      window.removeEventListener("keydown", onKeyDown, true)
    }
  }, [])

  return (
    <>
      <NotificationDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        onOpenPreferences={() => { setNotificationsOpen(false); openSettingsPage("general") }}
      />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </>
  )
}
