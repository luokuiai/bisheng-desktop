import { randomBytes, randomUUID } from 'node:crypto'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import {
  WorkDeliverableError,
  parseSurfaceAttachRequest,
  parseSurfaceDetachRequest,
  parseSurfaceRenewRequest,
  parseSurfaceStatusRequest,
  parseSurfaceVerifyRequest,
  type SurfaceLeaseView,
  type SurfaceStatusRequest,
  type SurfaceVerifyRequest
} from '../../shared/work-deliverables'

export const WORK_DELIVERABLE_SURFACE_ATTACH = 'work-deliverable-surface:attach'
export const WORK_DELIVERABLE_SURFACE_DETACH = 'work-deliverable-surface:detach'
export const WORK_DELIVERABLE_SURFACE_RENEW = 'work-deliverable-surface:renew'
export const WORK_DELIVERABLE_SURFACE_LEASE_TTL_MS = 30 * 60 * 1000

export interface WorkDeliverableSurfaceLease {
  token: string
  leaseId: string
  expiresAt: string
}

export interface WorkDeliverableSurfaceStatus {
  active: boolean
  expiresAt?: string
}

export interface WorkDeliverableSurfaceAccount {
  connected: boolean
  connectionKey?: string
}

export interface WorkDeliverableSurfaceMainWindow {
  isDestroyed(): boolean
  webContents: {
    id: number
    mainFrame: unknown
  }
}

export interface WorkDeliverableSurfaceIpcEvent {
  sender: unknown
  senderFrame: unknown
}

export interface WorkDeliverableSurfaceOptions {
  getWindow: () => WorkDeliverableSurfaceMainWindow | undefined
  getAccount: () => WorkDeliverableSurfaceAccount | undefined
  now?: () => number
  leaseTtlMs?: number
}

export interface WorkDeliverableSurfaceStore {
  attach(event: WorkDeliverableSurfaceIpcEvent, input: unknown): WorkDeliverableSurfaceLease
  detach(event: WorkDeliverableSurfaceIpcEvent, input: unknown): { ok: true }
  renew(event: WorkDeliverableSurfaceIpcEvent, input: unknown): WorkDeliverableSurfaceLease
  verify(token: string, sessionId: string): SurfaceLeaseView
  verify(request: SurfaceVerifyRequest): SurfaceLeaseView
  status(sessionId: string): WorkDeliverableSurfaceStatus
  status(request: SurfaceStatusRequest): WorkDeliverableSurfaceStatus
  revokeAll(): void
  dispose(): void
}

interface WorkDeliverableSurfaceLeaseRecord extends SurfaceLeaseView {
  token: string
  webContentsId: number
  expiresAtMs: number
}

class WorkDeliverableSurfaceLeaseStore implements WorkDeliverableSurfaceStore {
  private readonly leasesByToken = new Map<string, WorkDeliverableSurfaceLeaseRecord>()
  private readonly tokensByWebContents = new Map<number, string>()
  private readonly now: () => number
  private readonly leaseTtlMs: number

  constructor(private readonly options: WorkDeliverableSurfaceOptions) {
    this.now = options.now ?? Date.now
    this.leaseTtlMs = options.leaseTtlMs ?? WORK_DELIVERABLE_SURFACE_LEASE_TTL_MS
    if (!Number.isSafeInteger(this.leaseTtlMs) || this.leaseTtlMs <= 0) {
      throw new Error('The Work deliverable surface lease duration is invalid.')
    }
  }

  attach(event: WorkDeliverableSurfaceIpcEvent, input: unknown): WorkDeliverableSurfaceLease {
    const request = parseSurfaceAttachRequest(input)
    const window = this.requireMainWindow(event)
    const connectionKey = this.requireConnectedAccount()
    const token = this.createToken()
    const expiresAtMs = this.now() + this.leaseTtlMs
    const lease: WorkDeliverableSurfaceLeaseRecord = {
      token,
      leaseId: randomUUID(),
      sessionId: request.sessionId,
      connectionKey,
      webContentsId: window.webContents.id,
      expiresAtMs,
      expiresAt: new Date(expiresAtMs).toISOString()
    }
    this.removeLeaseForWebContents(window.webContents.id)
    this.leasesByToken.set(token, lease)
    this.tokensByWebContents.set(window.webContents.id, token)
    return leaseView(lease)
  }

  detach(event: WorkDeliverableSurfaceIpcEvent, input: unknown): { ok: true } {
    const request = parseSurfaceDetachRequest(input)
    const window = this.requireMainWindow(event)
    const lease = this.leasesByToken.get(request.token)
    if (lease && lease.webContentsId === window.webContents.id) this.removeLease(lease)
    return { ok: true }
  }

  renew(event: WorkDeliverableSurfaceIpcEvent, input: unknown): WorkDeliverableSurfaceLease {
    const request = parseSurfaceRenewRequest(input)
    const window = this.requireMainWindow(event)
    const lease = this.leasesByToken.get(request.token)
    if (!lease || lease.webContentsId !== window.webContents.id || lease.sessionId !== request.sessionId) {
      throw surfaceRequired()
    }
    this.assertLeaseCurrent(lease)
    lease.expiresAtMs = this.now() + this.leaseTtlMs
    lease.expiresAt = new Date(lease.expiresAtMs).toISOString()
    return leaseView(lease)
  }

  verify(token: string, sessionId: string): SurfaceLeaseView
  verify(request: SurfaceVerifyRequest): SurfaceLeaseView
  verify(tokenOrRequest: string | SurfaceVerifyRequest, sessionId?: string): SurfaceLeaseView {
    const request = typeof tokenOrRequest === 'string'
      ? {
          token: tokenOrRequest,
          sessionId: sessionId ?? ''
        }
      : tokenOrRequest
    const parsed = parseSurfaceVerifyRequest(request)
    const lease = this.leasesByToken.get(parsed.token)
    if (!lease || lease.sessionId !== parsed.sessionId) throw surfaceRequired()
    this.assertLeaseCurrent(lease)
    return verifiedLeaseView(lease)
  }

  status(sessionId: string): WorkDeliverableSurfaceStatus
  status(request: SurfaceStatusRequest): WorkDeliverableSurfaceStatus
  status(sessionIdOrRequest: string | SurfaceStatusRequest): WorkDeliverableSurfaceStatus {
    let sessionId: string
    try {
      sessionId = typeof sessionIdOrRequest === 'string'
        ? parseSurfaceStatusRequest({ sessionId: sessionIdOrRequest }).sessionId
        : parseSurfaceStatusRequest(sessionIdOrRequest).sessionId
    } catch {
      return { active: false }
    }
    const window = this.options.getWindow()
    if (!window || window.isDestroyed()) return { active: false }
    const account = this.options.getAccount()
    const connectionKey = account?.connected ? account.connectionKey : undefined
    for (const lease of this.leasesByToken.values()) {
      if (lease.sessionId !== sessionId || lease.webContentsId !== window.webContents.id) continue
      if (connectionKey !== lease.connectionKey || this.now() >= lease.expiresAtMs) {
        this.removeLease(lease)
        return { active: false }
      }
      return { active: true, expiresAt: new Date(lease.expiresAtMs).toISOString() }
    }
    return { active: false }
  }

  revokeAll(): void {
    this.leasesByToken.clear()
    this.tokensByWebContents.clear()
  }

  dispose(): void {
    this.revokeAll()
  }

  private requireMainWindow(event: WorkDeliverableSurfaceIpcEvent): WorkDeliverableSurfaceMainWindow {
    const window = this.options.getWindow()
    if (
      !window ||
      window.isDestroyed() ||
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame
    ) {
      throw new Error('This action is only available from the main TanTan-AI window.')
    }
    return window
  }

  private requireConnectedAccount(): string {
    const account = this.options.getAccount()
    if (!account?.connected || !account.connectionKey) {
      throw new WorkDeliverableError(
        'SURFACE_REQUIRED',
        'Sign in to the enterprise account before saving Work deliverables.',
        403
      )
    }
    return account.connectionKey
  }

  private assertLeaseCurrent(lease: WorkDeliverableSurfaceLeaseRecord): void {
    const window = this.options.getWindow()
    if (!window || window.isDestroyed() || window.webContents.id !== lease.webContentsId) {
      this.removeLease(lease)
      throw surfaceRequired()
    }
    const account = this.options.getAccount()
    if (!account?.connected || account.connectionKey !== lease.connectionKey) {
      this.removeLease(lease)
      throw new WorkDeliverableError(
        'ACCOUNT_CHANGED',
        'The enterprise account changed. Reopen this Work task before saving files.',
        403
      )
    }
    if (this.now() >= lease.expiresAtMs) {
      this.removeLease(lease)
      throw new WorkDeliverableError(
        'SURFACE_EXPIRED',
        'This Work surface lease expired. Reopen this Work task before saving files.',
        403
      )
    }
  }

  private createToken(): string {
    let token = randomBytes(32).toString('base64url')
    while (this.leasesByToken.has(token)) token = randomBytes(32).toString('base64url')
    return token
  }

  private removeLeaseForWebContents(webContentsId: number): void {
    const token = this.tokensByWebContents.get(webContentsId)
    if (!token) return
    this.tokensByWebContents.delete(webContentsId)
    this.leasesByToken.delete(token)
  }

  private removeLease(lease: WorkDeliverableSurfaceLeaseRecord): void {
    this.leasesByToken.delete(lease.token)
    if (this.tokensByWebContents.get(lease.webContentsId) === lease.token) {
      this.tokensByWebContents.delete(lease.webContentsId)
    }
  }
}

export function createWorkDeliverableSurfaceStore(
  options: WorkDeliverableSurfaceOptions
): WorkDeliverableSurfaceStore {
  return new WorkDeliverableSurfaceLeaseStore(options)
}

export function registerWorkDeliverableSurfaceHandlers(options: {
  surface: WorkDeliverableSurfaceStore
  assertTrusted: (event: IpcMainInvokeEvent) => void
}): () => void {
  const { surface, assertTrusted } = options
  const channels = [
    WORK_DELIVERABLE_SURFACE_ATTACH,
    WORK_DELIVERABLE_SURFACE_DETACH,
    WORK_DELIVERABLE_SURFACE_RENEW
  ]
  for (const channel of channels) ipcMain.removeHandler(channel)
  ipcMain.handle(WORK_DELIVERABLE_SURFACE_ATTACH, (event, input: unknown) => {
    assertTrusted(event)
    return surface.attach(event, input)
  })
  ipcMain.handle(WORK_DELIVERABLE_SURFACE_DETACH, (event, input: unknown) => {
    assertTrusted(event)
    return surface.detach(event, input)
  })
  ipcMain.handle(WORK_DELIVERABLE_SURFACE_RENEW, (event, input: unknown) => {
    assertTrusted(event)
    return surface.renew(event, input)
  })
  return () => {
    for (const channel of channels) ipcMain.removeHandler(channel)
    surface.dispose()
  }
}

function leaseView(lease: WorkDeliverableSurfaceLeaseRecord): WorkDeliverableSurfaceLease {
  return {
    token: lease.token,
    leaseId: lease.leaseId,
    expiresAt: lease.expiresAt
  }
}

function verifiedLeaseView(lease: WorkDeliverableSurfaceLeaseRecord): SurfaceLeaseView {
  return {
    leaseId: lease.leaseId,
    sessionId: lease.sessionId,
    connectionKey: lease.connectionKey,
    expiresAt: lease.expiresAt
  }
}

function surfaceRequired(): WorkDeliverableError {
  return new WorkDeliverableError(
    'SURFACE_REQUIRED',
    'Reopen this Work task before saving files.',
    403
  )
}
