// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Cron } from '@deepseek-ai/dsh-util-time'
import { SchedulesPage } from '../packages/dtt-desktop-ui/workspace/schedules-page'

const ok = value => ({ ok: true, value })
const task = {
  id: 'task', title: 'QA reminder', prompt: 'Check reports', kind: 'daily',
  time: '09:00:00', timeZone: 'Asia/Shanghai', status: 'active',
  updatedAt: '2026-01-02T00:00:00Z', scheduledAt: '2026-01-03T01:00:00Z',
  target: { kind: 'new_once', sessionId: 'new-session' }
}
const delivery = messageId => ({ messageId, targetSessionId: 'session', deliveredAt: task.updatedAt })
const delivered = { ...task, lastDelivery: delivery('latest') }
let root, host, schedule, changed, stop

beforeEach(() => {
  // The shared drawer ships TSX. Vitest uses the classic JSX transform for that dependency.
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('CSS', { escape: value => value })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  // jsdom has the element but no native top-layer API.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  host = document.body.appendChild(document.createElement('main'))
  root = createRoot(host)
  stop = vi.fn()
  schedule = {
    catalog: vi.fn(async () => ok([task])),
    history: vi.fn(async () => ok({ records: [] })),
    edit: vi.fn(), run: vi.fn(), create: vi.fn()
  }
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  delete HTMLDialogElement.prototype.showModal
  delete HTMLDialogElement.prototype.close
  vi.unstubAllGlobals()
})

async function mount(locale = 'en', t = key => key) {
  await act(async () => root.render(React.createElement(SchedulesPage, {
    schedule,
    t,
    getLocale: () => locale,
    subscribeChanged(listener) { changed = listener; return stop }
  })))
}

function button(text, parent = host) {
  const match = [...parent.querySelectorAll('button')].find(node => node.textContent.trim() === text)
  expect(match, text).toBeDefined()
  return match
}

async function click(element) {
  await act(async () => element.click())
}

async function type(input, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('does not read histories for undelivered tasks or re-read unchanged receipts on schedule events', async () => {
  const rows = Array.from({ length: 50 }, (_, index) => ({ ...task, id: String(index) }))
  schedule.catalog.mockResolvedValue(ok([...rows, delivered]))
  schedule.history.mockResolvedValue(ok({ records: [delivered.lastDelivery] }))
  await mount()
  expect(host.querySelector('.dshSchedulesEyebrow').textContent).toContain('TanTan-AI')
  expect(schedule.history).toHaveBeenCalledTimes(1)
  await act(async () => { changed(); changed(); changed() })
  expect(schedule.catalog).toHaveBeenCalledTimes(2)
  expect(schedule.history).toHaveBeenCalledTimes(1)
  schedule.catalog.mockResolvedValue(ok([{ ...delivered, lastDelivery: delivery('next') }]))
  schedule.history.mockResolvedValue(ok({ records: [delivery('next'), delivered.lastDelivery] }))
  await act(async () => changed())
  expect(schedule.history).toHaveBeenCalledTimes(2)
  expect(host.querySelector('.dshSchedulesStats').textContent).toContain('2')
})

it('counts retained pages once and keeps the same lower bound in a drawer showing only the latest 20', async () => {
  schedule.catalog.mockResolvedValue(ok([delivered]))
  const page = Array.from({ length: 100 }, (_, index) => delivery(String(100 - index)))
  page[0] = delivered.lastDelivery
  schedule.history.mockResolvedValueOnce(ok({ records: page, nextBefore: '1' }))
    .mockResolvedValueOnce(ok({ records: [delivery('first')], earlierRecordsPruned: true }))
  await mount()
  expect(schedule.history).toHaveBeenNthCalledWith(2, { id: task.id, limit: 100, before: '1' })
  expect(host.querySelector('.dshSchedulesStats').textContent).toContain('≥101')
  await click(button('Logs'))
  expect(document.querySelector('.dshSchedulesDrawerStats').textContent).toContain('≥101')
  expect(document.querySelectorAll('.dshSchedulesHistory li')).toHaveLength(20)
  expect(schedule.history).toHaveBeenCalledTimes(2)
})

it('bounds history concurrency across refreshes and reuses requests still in flight', async () => {
  const rows = Array.from({ length: 9 }, (_, index) => ({ ...delivered, id: String(index) }))
  const deferred = Promise.withResolvers()
  schedule.catalog.mockResolvedValue(ok(rows))
  schedule.history.mockReturnValue(deferred.promise)
  await mount()
  expect(host.querySelectorAll('article')).toHaveLength(9)
  expect(schedule.history).toHaveBeenCalledTimes(4)
  await act(async () => changed())
  expect(schedule.history).toHaveBeenCalledTimes(4)
  await act(async () => deferred.resolve(ok({ records: [delivered.lastDelivery] })))
  expect(schedule.history).toHaveBeenCalledTimes(9)
  expect(host.querySelector('.dshSchedulesStats').textContent).toContain('deliveries 9')
})

it('discards obsolete histories, including their next page, and updates an open drawer', async () => {
  const pending = Promise.withResolvers()
  schedule.catalog.mockResolvedValueOnce(ok([delivered]))
  schedule.history.mockReturnValueOnce(pending.promise)
  await mount()
  await click(button('Logs'))
  const next = delivery('newest')
  schedule.catalog.mockResolvedValue(ok([{ ...delivered, lastDelivery: next, prompt: 'Changed instructions' }]))
  schedule.history.mockResolvedValue(ok({ records: [next, delivered.lastDelivery] }))
  await act(async () => changed())
  expect(document.querySelector('.dshSchedulesDrawerPrompt').textContent).toBe('Changed instructions')
  expect(document.querySelectorAll('.dshSchedulesHistory li')).toHaveLength(2)
  await act(async () => pending.resolve(ok({ records: [delivered.lastDelivery], nextBefore: 'stale' })))
  expect(schedule.history).toHaveBeenCalledTimes(2)
  expect(document.querySelectorAll('.dshSchedulesHistory li')).toHaveLength(2)
})

it('shows unknown delivery counts on a history miss and retries in the drawer', async () => {
  schedule.catalog.mockResolvedValue(ok([delivered]))
  schedule.history.mockResolvedValueOnce(ok({ id: task.id, code: 'delivery_cursor_not_found' }))
  await mount()
  expect(host.querySelector('.dshSchedulesStats').textContent).toContain('deliveries —')
  await click(button('Logs'))
  const drawer = document.querySelector('.dshSchedulesDrawerBody')
  expect(drawer.querySelector('[role="alert"]').textContent).toContain('delivery_cursor_not_found')
  schedule.history.mockResolvedValue(ok({ records: [delivered.lastDelivery] }))
  await click(button('retry', drawer))
  expect(drawer.querySelector('[role="alert"]')).toBeNull()
  expect(drawer.querySelectorAll('.dshSchedulesHistory li')).toHaveLength(1)
  expect(schedule.history).toHaveBeenCalledTimes(2)
})

it('ignores a superseded catalog response and releases the change subscription', async () => {
  const pending = Promise.withResolvers()
  schedule.catalog.mockReturnValueOnce(pending.promise)
  await mount()
  schedule.catalog.mockResolvedValue(ok([{ ...task, title: 'Latest' }]))
  await act(async () => changed())
  await act(async () => pending.resolve(ok([{ ...task, title: 'Older' }])))
  expect(host.querySelector('h2').textContent).toBe('Latest')
  await act(async () => root.render(null))
  expect(stop).toHaveBeenCalledOnce()
})

it('recovers catalog errors and retains the last good rows during a failed refresh', async () => {
  schedule.catalog.mockRejectedValueOnce(new Error('Disconnected'))
  await mount()
  expect(host.querySelector('[role="alert"]').textContent).toContain('Disconnected')
  await click(button('retry'))
  expect(host.querySelector('h2').textContent).toBe(task.title)
  schedule.catalog.mockResolvedValueOnce({ ok: false, error: { message: 'Unavailable' } })
  await act(async () => changed())
  expect(host.querySelector('[role="alert"]').textContent).toContain('Unavailable')
  expect(host.querySelector('h2').textContent).toBe(task.title)
  await act(async () => changed())
  expect(host.querySelector('[role="alert"]')).toBeNull()
})

it('keeps a scheduled task visible after its first run binds a session and updates the open log', async () => {
  const saved = {
    ...delivered, target: { kind: 'session', sessionId: 'new-session' },
    lastDelivery: { ...delivered.lastDelivery, deliveredAt: new Date().toISOString() }
  }
  schedule.run.mockImplementation(async () => {
    schedule.catalog.mockResolvedValue(ok([saved]))
    schedule.history.mockResolvedValue(ok({ records: [saved.lastDelivery] }))
    return ok(saved)
  })
  await mount()
  await click(button('Scheduled'))
  await click(button('Logs'))
  const drawer = document.querySelector('.dshSchedulesDrawerFooter')
  schedule.run.mockResolvedValueOnce(ok({ id: task.id, code: 'schedule_execution_pending' }))
  await click(button('Run now', drawer))
  expect(document.querySelector('.dshSchedulesDrawerBody [role="alert"]').textContent).toContain('schedule_execution_pending')
  await click(button('Run now', drawer))
  expect(document.querySelector('.dshSchedulesDrawerBody [role="alert"]')).toBeNull()
  expect(document.querySelectorAll('.dshSchedulesHistory li')).toHaveLength(1)
  expect(host.querySelector('.dshSchedulesCardTitle')?.textContent).toBe(task.title)
  expect(host.querySelector('.dshSchedulesCardStatus').textContent).toContain('delivered')
  expect(host.querySelector('.dshSchedulesCardStatus').textContent).toContain('just now')
})

it.each([
  ['edit', 'schedule_conflict'], ['run', 'schedule_execution_pending'], ['run', 'schedule_not_found']
])('surfaces %s refusal %s even when the transport succeeded', async (method, code) => {
  schedule[method].mockResolvedValue(ok({ id: task.id, code }))
  await mount()
  await click(method === 'edit' ? host.querySelector('[role="switch"]') : button('Run now'))
  expect(host.querySelector('[role="alert"]')?.textContent).toContain(code)
  expect(host.querySelector('[role="switch"]').getAttribute('aria-checked')).toBe('true')
})

it('keeps creation errors in the active dialog with the draft intact', async () => {
  schedule.create.mockResolvedValue({ ok: false, error: { message: 'Invalid time' } })
  await mount()
  await click(button('New automation task'))
  const dialog = host.querySelector('[role="dialog"]')
  await type(dialog.querySelector('input'), 'New task')
  await type(dialog.querySelector('textarea'), 'Do not discard')
  await click(button('Create task', dialog))
  expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('Invalid time')
  expect(dialog.querySelector('textarea').value).toBe('Do not discard')
})

it('blocks edits, duplicate submits, backdrop and Escape while creating, then allows dismissal', async () => {
  const pending = Promise.withResolvers()
  schedule.create.mockReturnValue(pending.promise)
  await mount()
  await click(button('New automation task'))
  const dialog = host.querySelector('dialog[open]')
  await type(dialog.querySelector('input'), 'New task')
  await type(dialog.querySelector('textarea'), 'Instruction')
  const submit = button('Create task', dialog)
  await click(submit)
  expect(dialog.querySelector('textarea').disabled).toBe(true)
  await click(submit)
  expect(schedule.create).toHaveBeenCalledOnce()
  const cancel = () => dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
  await click(dialog)
  await act(async () => { cancel() })
  expect(dialog.open).toBe(true)
  await act(async () => pending.reject(new Error('Connection lost')))
  expect(dialog.querySelector('[role="alert"]').textContent).toContain('Connection lost')
  expect(dialog.querySelector('textarea').disabled).toBe(false)
  await act(async () => { cancel() })
  expect(host.querySelector('dialog')).toBeNull()
})

it('updates the switch from the acknowledged catalog with version checking and one simultaneous event', async () => {
  const paused = { ...task, status: 'paused' }
  schedule.edit.mockImplementation(async () => {
    schedule.catalog.mockResolvedValue(ok([paused]))
    changed()
    return ok(paused)
  })
  await mount()
  await click(host.querySelector('[role="switch"]'))
  expect(schedule.edit).toHaveBeenCalledWith({
    id: task.id, action: 'update', patch: { active: false }, expectedUpdatedAt: task.updatedAt
  })
  expect(schedule.catalog).toHaveBeenCalledTimes(2)
  expect(host.querySelector('[role="switch"]').getAttribute('aria-checked')).toBe('false')
})

it('applies status, type and search filters together without hitting the Host', async () => {
  schedule.catalog.mockResolvedValue(ok([
    task,
    { ...task, id: 'two', title: 'Weekly reports', status: 'paused' },
    { ...task, id: 'three', title: '订阅', status: 'paused' },
    { ...task, id: 'four', title: 'End', status: 'ended' }
  ]))
  await mount()
  await click(button('Paused2'))
  expect(host.querySelectorAll('article')).toHaveLength(2)
  await click(button('Scheduled'))
  expect(host.querySelector('h2').textContent).toBe('Weekly reports')
  const search = host.querySelector('input[type="search"], .dshSchedulesSearch input')
  await type(search, 'SUBSCRIPTION')
  expect(host.querySelector('article')).toBeNull()
  await type(search, 'weekly')
  expect(host.querySelectorAll('article')).toHaveLength(1)
  await click(button('All tasks4'))
  await click(button('All types'))
  await type(search, '')
  expect(host.querySelectorAll('article')).toHaveLength(4)
  expect(schedule.catalog).toHaveBeenCalledOnce()
  expect(schedule.history).not.toHaveBeenCalled()
})

it('explains missing Cron fields locally and keeps the creation draft editable', async () => {
  await mount()
  await click(button('New automation task'))
  const dialog = host.querySelector('[role="dialog"]')
  await type(dialog.querySelector('input'), task.title)
  await type(dialog.querySelector('textarea'), task.prompt)
  const select = dialog.querySelector('select')
  await act(async () => {
    select.value = 'cron'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const cron = dialog.querySelectorAll('input')[1]
  await type(cron, '0 9')
  await click(button('Create task', dialog))
  expect(schedule.create).not.toHaveBeenCalled()
  expect(dialog.querySelector('[role="alert"]').textContent).toContain('five space-separated')
  expect(dialog.querySelector('textarea').value).toBe(task.prompt)
  schedule.create.mockResolvedValue(ok(task))
  await type(cron, '0 9 * * 1-5')
  await click(button('Create task', dialog))
  expect(schedule.create).toHaveBeenCalledOnce()
})

// Use the production schedule locale registration without mounting unrelated workspace slots.
async function scheduleText(locale) {
  let client
  runInNewContext(await readFile('packages/dtt-desktop-ui/client.js', 'utf8'), {
    window: { __ModuleLoader__: { load({ factory }) { client = factory(name => name === 'react' ? React : {}) } } },
    document: {}
  })
  let messages
  const ctx = {
    remote: { schedule }, slots: { inject() {} }, effect() {},
    locale: {
      bind: () => key => key,
      register(ns, copy) { if (ns === 'desktop.schedules') messages = copy[locale.split('-')[0]] }
    },
    inject(names, setup) {
      if (names.includes('remote.schedule')) setup({ ...ctx, effect: run => run() })
    }
  }
  client.apply(ctx)
  return (key, params) => messages[key].replace(/\{(\w+)\}/g, (_, name) => params[name])
}

it.each([
  ['79 88 31 13 7', '分钟值 79 超出范围，请输入 0 到 59 之间的整数'],
  ['0 25 * * *', '小时值 25 超出范围，请输入 0 到 23 之间的整数'],
  ['0 9 32 * *', '日期值 32 超出范围，请输入 1 到 31 之间的整数'],
  ['0 9 * 13 *', '月份值 13 超出范围，请输入 1 到 12 之间的整数'],
  ['0 9 * * 8', '星期值 8 超出范围，请输入 0 到 7 之间的整数'],
  ['*/0 9 * * *', '分钟的步长必须是正整数'],
  ['0 9 * * 5-1', '星期范围的起始值不能大于结束值'],
  ['0 9 * 1,,3 *', '月份列表中不能有空项'],
  ['0 9 * * INVALID', '星期格式无效'],
  ['79 88 31 13 7', 'cron.expression minute field value 79 is outside 0-59.', 'en']
])('explains a rejected Cron field in %s, retaining the draft for correction (%s)', async (expression, hint, locale = 'zh-CN') => {
  const rejected = Cron.parse(expression, 'UTC')
  expect(rejected.kind).toBe('rejected')
  schedule.create.mockResolvedValueOnce({ ok: false, error: { message: rejected.detail } }).mockResolvedValueOnce(ok(task))
  await mount(locale, await scheduleText(locale))
  await click(button(locale === 'en' ? 'New automation task' : '新建自动化任务'))
  const dialog = host.querySelector('dialog')
  await type(dialog.querySelector('input'), task.title)
  await type(dialog.querySelector('textarea'), task.prompt)
  const select = dialog.querySelector('select')
  await act(async () => {
    select.value = 'cron'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const cron = dialog.querySelectorAll('input')[1]
  const save = button(locale === 'en' ? 'Create task' : '创建任务', dialog)
  await type(cron, expression)
  await click(save)
  expect(schedule.create).toHaveBeenCalledOnce()
  expect(dialog.querySelector('[role="alert"]').textContent).toContain(hint)
  expect(cron.value).toBe(expression)
  expect(dialog.querySelector('textarea').value).toBe(task.prompt)
  await type(cron, '0 9 * * 1-5')
  await click(save)
  expect(schedule.create).toHaveBeenCalledTimes(2)
  expect(host.querySelector('dialog')).toBeNull()
})

it('validates timing, sends the selected weekday schedule and displays the saved task', async () => {
  schedule.catalog.mockResolvedValueOnce(ok([]))
  schedule.create.mockResolvedValue(ok(task))
  await mount()
  await click(button('New automation task'))
  const dialog = host.querySelector('[role="dialog"]')
  const save = button('Create task', dialog)
  expect(save.disabled).toBe(true)
  await type(dialog.querySelector('input'), '  QA reminder ')
  await type(dialog.querySelector('textarea'), 'Check reports')
  const select = dialog.querySelector('select')
  await act(async () => {
    select.value = 'weekly'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const time = dialog.querySelector('input[type="time"]')
  await type(time, '')
  expect(save.disabled).toBe(true)
  await type(time, '10:05')
  await click(save)
  expect(schedule.create).toHaveBeenCalledWith({
    title: task.title, prompt: task.prompt,
    timing: {
      kind: 'weekly',
      weekly: { time: '10:05:00', time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone, weekdays: [1, 2, 3, 4, 5] }
    }
  })
  expect(host.querySelector('[role="dialog"]')).toBeNull()
  expect(host.querySelector('h2').textContent).toBe(task.title)
})
