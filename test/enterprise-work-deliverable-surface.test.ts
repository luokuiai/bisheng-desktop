import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IpcMainInvokeEvent } from 'electron'
import {
  WORK_DELIVERABLE_SURFACE_ATTACH,
  WORK_DELIVERABLE_SURFACE_DETACH,
  WORK_DELIVERABLE_SURFACE_LEASE_TTL_MS,
  WORK_DELIVERABLE_SURFACE_RENEW,
  createWorkDeliverableSurfaceStore,
  registerWorkDeliverableSurfaceHandlers,
  type WorkDeliverableSurfaceLease,
  type WorkDeliverableSurfaceMainWindow,
  type WorkDeliverableSurfaceStore
} from '../packages/dsh-desktop-enterprise/desktop/work-deliverable-surface'
import {
  WORK_DELIVERABLE_SURFACE_ATTACH as PRELOAD_ATTACH,
  WORK_DELIVERABLE_SURFACE_DETACH as PRELOAD_DETACH,
  WORK_DELIVERABLE_SURFACE_RENEW as PRELOAD_RENEW,
  exposeWorkDeliverableSurfaceBridge,
  workDeliverableSurfaceBridge
} from '../packages/dsh-desktop-enterprise/desktop/preload/work-deliverable-surface'
import { WorkDeliverableError } from '../packages/dsh-desktop-enterprise/desktop/shared/work-deliverables'

const electronMock = vi.hoisted(() => ({
  handle: vi.fn(),
  removeHandler: vi.fn(),
  exposeInMainWorld: vi.fn(),
  invoke: vi.fn()
}))

vi.mock('electron', () => ({
  ipcMain: { handle: electronMock.handle, removeHandler: electronMock.removeHandler },
  contextBridge: { exposeInMainWorld: electronMock.exposeInMainWorld },
  ipcRenderer: { invoke: electronMock.invoke }
}))

interface FakeWindow extends WorkDeliverableSurfaceMainWindow {
  webContents: {
    id: number
    mainFrame: { id: string }
  }
}

function fakeWindow(id: number): FakeWindow {
  const mainFrame = { id: `frame-${id}` }
  let destroyed = false
  const window: FakeWindow = {
    isDestroyed: () => destroyed,
    webContents: { id, mainFrame }
  }
  Object.defineProperty(window, 'destroy', {
    value: () => {
      destroyed = true
    }
  })
  return window
}

function eventFor(
  window: WorkDeliverableSurfaceMainWindow,
  senderFrame: unknown = window.webContents.mainFrame
): IpcMainInvokeEvent {
  return {
    sender: window.webContents,
    senderFrame
  } as unknown as IpcMainInvokeEvent
}

function errorCode(run: () => unknown): string | undefined {
  try {
    run()
  } catch (error) {
    return error instanceof WorkDeliverableError ? error.code : undefined
  }
  return undefined
}

let now = 0
let window: FakeWindow
let account: { connected: boolean, connectionKey?: string } | undefined
let store: WorkDeliverableSurfaceStore
let dispose: (() => void) | undefined

function assertTrusted(event: IpcMainInvokeEvent): void {
  const sender = event.sender as unknown
  const senderFrame = event.senderFrame as unknown
  if (
    window.isDestroyed() ||
    sender !== window.webContents ||
    senderFrame !== window.webContents.mainFrame
  ) {
    throw new Error('This action is only available from the main TanTan-AI window.')
  }
}

function handler(channel: string): (event: IpcMainInvokeEvent, input: unknown) => unknown {
  const call = [...electronMock.handle.mock.calls].reverse().find(([name]) => name === channel)
  if (!call) throw new Error(`Missing IPC handler for ${channel}`)
  return call[1] as (event: IpcMainInvokeEvent, input: unknown) => unknown
}

beforeEach(() => {
  vi.clearAllMocks()
  now = Date.UTC(2026, 0, 2, 3, 4, 5)
  account = { connected: true, connectionKey: 'account-a' }
  window = fakeWindow(41)
  store = createWorkDeliverableSurfaceStore({
    getWindow: () => window,
    getAccount: () => account,
    now: () => now
  })
  dispose = registerWorkDeliverableSurfaceHandlers({ surface: store, assertTrusted })
})

afterEach(() => {
  dispose?.()
  dispose = undefined
  account = undefined
})

describe('Work deliverable surface lease store', () => {
  it('issues an opaque token bound to the top frame, session, and account', () => {
    const lease = store.attach(eventFor(window), { sessionId: 'session-1' })

    expect(lease.token).toHaveLength(43)
    expect(lease.token).toMatch(/^[A-Za-z0-9_-]{43}$/u)
    expect(lease.leaseId).toMatch(/^[0-9a-f-]{36}$/u)
    expect(lease.expiresAt).toBe(new Date(now + WORK_DELIVERABLE_SURFACE_LEASE_TTL_MS).toISOString())
    expect(Object.keys(lease).sort()).toEqual(['expiresAt', 'leaseId', 'token'])
    expect(JSON.stringify(lease)).not.toContain('account-a')
    expect(store.verify(lease.token, 'session-1')).toMatchObject({
      leaseId: lease.leaseId,
      sessionId: 'session-1',
      connectionKey: 'account-a'
    })
    expect(store.verify({ token: lease.token, sessionId: 'session-1' })).toMatchObject({
      leaseId: lease.leaseId
    })
    expect(store.status('session-1')).toEqual({ active: true, expiresAt: lease.expiresAt })
  })

  it('replaces the previous lease when the same webContents attaches again', () => {
    const first = store.attach(eventFor(window), { sessionId: 'session-1' })
    const second = store.attach(eventFor(window), { sessionId: 'session-2' })

    expect(second.token).not.toBe(first.token)
    expect(errorCode(() => store.verify(first.token, 'session-1'))).toBe('SURFACE_REQUIRED')
    expect(store.status('session-1')).toEqual({ active: false })
    expect(store.status('session-2').active).toBe(true)
  })

  it('detaches only the matching token', () => {
    const lease = store.attach(eventFor(window), { sessionId: 'session-1' })

    expect(store.detach(eventFor(window), { token: 'b'.repeat(43) })).toEqual({ ok: true })
    expect(store.status('session-1').active).toBe(true)

    expect(store.detach(eventFor(window), { token: lease.token })).toEqual({ ok: true })
    expect(store.status('session-1')).toEqual({ active: false })
    expect(errorCode(() => store.verify(lease.token, 'session-1'))).toBe('SURFACE_REQUIRED')
  })

  it('renews the same token for another full lease period', () => {
    const lease = store.attach(eventFor(window), { sessionId: 'session-1' })
    now += 20 * 60 * 1000

    const renewed = store.renew(eventFor(window), { token: lease.token, sessionId: 'session-1' })

    expect(renewed.token).toBe(lease.token)
    expect(renewed.leaseId).toBe(lease.leaseId)
    expect(renewed.expiresAt).toBe(
      new Date(now + WORK_DELIVERABLE_SURFACE_LEASE_TTL_MS).toISOString()
    )
    expect(store.verify(lease.token, 'session-1').expiresAt).toBe(renewed.expiresAt)
  })

  it('expires leases without throwing from status', () => {
    const first = store.attach(eventFor(window), { sessionId: 'session-1' })
    now += WORK_DELIVERABLE_SURFACE_LEASE_TTL_MS

    expect(store.status('session-1')).toEqual({ active: false })
    expect(errorCode(() => store.verify(first.token, 'session-1'))).toBe('SURFACE_REQUIRED')

    const second = store.attach(eventFor(window), { sessionId: 'session-1' })
    now += WORK_DELIVERABLE_SURFACE_LEASE_TTL_MS
    expect(errorCode(() => store.verify(second.token, 'session-1'))).toBe('SURFACE_EXPIRED')
    expect(store.status('session-1')).toEqual({ active: false })

    const third = store.attach(eventFor(window), { sessionId: 'session-1' })
    now += WORK_DELIVERABLE_SURFACE_LEASE_TTL_MS
    expect(errorCode(() => store.renew(eventFor(window), {
      token: third.token,
      sessionId: 'session-1'
    }))).toBe('SURFACE_EXPIRED')
  })

  it('rejects foreign windows and child frames', () => {
    const foreign = fakeWindow(52)
    const foreignEvent = eventFor(foreign)
    const childFrameEvent = eventFor(window, { id: 'child-frame' })

    expect(() => store.attach(foreignEvent, { sessionId: 'session-1' })).toThrow('main TanTan-AI')
    expect(() => store.detach(foreignEvent, { token: 'b'.repeat(43) })).toThrow('main TanTan-AI')
    expect(() => store.renew(foreignEvent, {
      token: 'b'.repeat(43),
      sessionId: 'session-1'
    })).toThrow('main TanTan-AI')
    expect(() => store.attach(childFrameEvent, { sessionId: 'session-1' })).toThrow('main TanTan-AI')
    expect(() => handler(WORK_DELIVERABLE_SURFACE_ATTACH)(
      foreignEvent,
      { sessionId: '../secret' }
    )).toThrow('main TanTan-AI')
    expect(() => handler(WORK_DELIVERABLE_SURFACE_ATTACH)(
      childFrameEvent,
      { sessionId: 'session-1' }
    )).toThrow('main TanTan-AI')
  })

  it('invalidates the lease when the account changes or disconnects', () => {
    const first = store.attach(eventFor(window), { sessionId: 'session-1' })
    account = { connected: true, connectionKey: 'account-b' }

    expect(errorCode(() => store.verify(first.token, 'session-1'))).toBe('ACCOUNT_CHANGED')
    expect(store.status('session-1')).toEqual({ active: false })

    const second = store.attach(eventFor(window), { sessionId: 'session-1' })
    account = { connected: false }
    expect(errorCode(() => store.verify(second.token, 'session-1'))).toBe('ACCOUNT_CHANGED')
    expect(() => store.attach(eventFor(window), { sessionId: 'session-1' })).toThrow('Sign in')
  })

  it('rejects a token used for another session and leaves the original lease intact', () => {
    const lease = store.attach(eventFor(window), { sessionId: 'session-1' })

    expect(errorCode(() => store.verify(lease.token, 'session-2'))).toBe('SURFACE_REQUIRED')
    expect(errorCode(() => store.renew(eventFor(window), {
      token: lease.token,
      sessionId: 'session-2'
    }))).toBe('SURFACE_REQUIRED')
    expect(store.status('session-1')).toEqual({ active: true, expiresAt: lease.expiresAt })
  })

  it('invalidates leases when the window is destroyed or navigation revokes them', () => {
    const lease = store.attach(eventFor(window), { sessionId: 'session-1' })
    ;(window as FakeWindow & { destroy: () => void }).destroy()

    expect(errorCode(() => store.verify(lease.token, 'session-1'))).toBe('SURFACE_REQUIRED')
    expect(store.status('session-1')).toEqual({ active: false })

    window = fakeWindow(41)
    const next = store.attach(eventFor(window), { sessionId: 'session-1' })
    store.revokeAll()
    expect(errorCode(() => store.verify(next.token, 'session-1'))).toBe('SURFACE_REQUIRED')
    expect(store.status('session-1')).toEqual({ active: false })
  })

  it('validates request shapes before issuing a lease', () => {
    expect(errorCode(() => store.attach(eventFor(window), { sessionId: '../secret' })))
      .toBe('INVALID_REQUEST')
    expect(() => store.attach(eventFor(window), { sessionId: 'session-1', extra: true }))
      .toThrow('request body')
    expect(errorCode(() => store.detach(eventFor(window), { token: 'short' })))
      .toBe('SURFACE_REQUIRED')
    expect(errorCode(() => store.renew(eventFor(window), {
      token: 'b'.repeat(43),
      sessionId: 'session-1',
      extra: 1
    }))).toBe('INVALID_REQUEST')
  })
})

describe('Work deliverable surface IPC registration', () => {
  it('registers only the three narrow channels and disposes the store', () => {
    expect(electronMock.handle.mock.calls.map(([channel]) => channel).sort()).toEqual([
      PRELOAD_ATTACH,
      PRELOAD_DETACH,
      PRELOAD_RENEW
    ].sort())

    const lease = handler(WORK_DELIVERABLE_SURFACE_ATTACH)(
      eventFor(window),
      { sessionId: 'session-1' }
    ) as WorkDeliverableSurfaceLease
    expect(Object.keys(lease).sort()).toEqual(['expiresAt', 'leaseId', 'token'])
    expect(handler(WORK_DELIVERABLE_SURFACE_RENEW)(
      eventFor(window),
      { token: lease.token, sessionId: 'session-1' }
    )).toMatchObject({ token: lease.token })
    expect(handler(WORK_DELIVERABLE_SURFACE_DETACH)(
      eventFor(window),
      { token: lease.token }
    )).toEqual({ ok: true })

    electronMock.removeHandler.mockClear()
    dispose?.()
    dispose = undefined
    expect(electronMock.removeHandler.mock.calls.map(([channel]) => channel).sort()).toEqual([
      WORK_DELIVERABLE_SURFACE_ATTACH,
      WORK_DELIVERABLE_SURFACE_DETACH,
      WORK_DELIVERABLE_SURFACE_RENEW
    ].sort())
    expect(errorCode(() => store.verify(lease.token, 'session-1'))).toBe('SURFACE_REQUIRED')
  })
})

describe('Work deliverable surface preload bridge', () => {
  it('exposes only attach, detach, and renew through ipcRenderer.invoke', async () => {
    electronMock.invoke.mockResolvedValue({ token: 'token', leaseId: 'lease', expiresAt: 'time' })

    expect(Object.keys(workDeliverableSurfaceBridge).sort()).toEqual(['attach', 'detach', 'renew'])
    expect(Object.isFrozen(workDeliverableSurfaceBridge)).toBe(true)

    await workDeliverableSurfaceBridge.attach('session-1')
    expect(electronMock.invoke).toHaveBeenLastCalledWith(
      WORK_DELIVERABLE_SURFACE_ATTACH,
      { sessionId: 'session-1' }
    )
    await workDeliverableSurfaceBridge.detach('a'.repeat(43))
    expect(electronMock.invoke).toHaveBeenLastCalledWith(
      WORK_DELIVERABLE_SURFACE_DETACH,
      { token: 'a'.repeat(43) }
    )
    await workDeliverableSurfaceBridge.renew('a'.repeat(43), 'session-1')
    expect(electronMock.invoke).toHaveBeenLastCalledWith(
      WORK_DELIVERABLE_SURFACE_RENEW,
      { token: 'a'.repeat(43), sessionId: 'session-1' }
    )

    exposeWorkDeliverableSurfaceBridge()
    expect(electronMock.exposeInMainWorld).toHaveBeenCalledWith(
      'dshWorkDeliverableSurface',
      workDeliverableSurfaceBridge
    )
  })

  it('keeps preload channel names aligned with the main process', () => {
    expect(PRELOAD_ATTACH).toBe(WORK_DELIVERABLE_SURFACE_ATTACH)
    expect(PRELOAD_DETACH).toBe(WORK_DELIVERABLE_SURFACE_DETACH)
    expect(PRELOAD_RENEW).toBe(WORK_DELIVERABLE_SURFACE_RENEW)
  })
})
