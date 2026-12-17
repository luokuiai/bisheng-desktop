import { contextBridge, ipcRenderer } from 'electron'

export const WORK_DELIVERABLE_SURFACE_BRIDGE = 'dshWorkDeliverableSurface'
export const WORK_DELIVERABLE_SURFACE_ATTACH = 'work-deliverable-surface:attach'
export const WORK_DELIVERABLE_SURFACE_DETACH = 'work-deliverable-surface:detach'
export const WORK_DELIVERABLE_SURFACE_RENEW = 'work-deliverable-surface:renew'

export interface WorkDeliverableSurfaceLease {
  token: string
  leaseId: string
  expiresAt: string
}

export interface WorkDeliverableSurfaceBridge {
  attach(sessionId: string): Promise<WorkDeliverableSurfaceLease>
  detach(token: string): Promise<{ ok: true }>
  renew(token: string, sessionId: string): Promise<WorkDeliverableSurfaceLease>
}

export const workDeliverableSurfaceBridge: WorkDeliverableSurfaceBridge = Object.freeze({
  attach: (sessionId: string): Promise<WorkDeliverableSurfaceLease> =>
    ipcRenderer.invoke(WORK_DELIVERABLE_SURFACE_ATTACH, { sessionId }),
  detach: (token: string): Promise<{ ok: true }> =>
    ipcRenderer.invoke(WORK_DELIVERABLE_SURFACE_DETACH, { token }),
  renew: (token: string, sessionId: string): Promise<WorkDeliverableSurfaceLease> =>
    ipcRenderer.invoke(WORK_DELIVERABLE_SURFACE_RENEW, { token, sessionId })
})

export function exposeWorkDeliverableSurfaceBridge(): void {
  contextBridge.exposeInMainWorld(WORK_DELIVERABLE_SURFACE_BRIDGE, workDeliverableSurfaceBridge)
}
