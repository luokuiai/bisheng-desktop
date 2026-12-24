import type { Context } from '@deepseek-ai/cordis'
import type { SessionFace } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'

export interface DesktopModelCatalog {
  store: ObservableSnapshot<unknown>
  displayNameFor(selection: ModelSelection): string | undefined
}

type HostFileResult = { ok: true; value: { path: string; name: string; bytes: number } }
  | { ok: false; error: { code: string; message: string } }

interface DesktopSessionFiles {
  readFileHostPath(target: string | { name: string }): Promise<HostFileResult>
}

function hasHostFiles(session: SessionFace): session is SessionFace & DesktopSessionFiles {
  return 'readFileHostPath' in session && typeof session.readFileHostPath === 'function'
}

/** The pinned host implements this extension before its public SDK declares it. */
export async function readHostFile(session: SessionFace, target: string | { name: string }): Promise<HostFileResult> {
  if (!hasHostFiles(session)) throw new Error('ui-chat: the host file-path capability is unavailable')
  return session.readFileHostPath(target)
}

function hasCatalog(value: unknown): value is { catalog: DesktopModelCatalog } {
  if (typeof value !== 'object' || value === null || !('catalog' in value)) return false
  const catalog = value.catalog
  if (typeof catalog !== 'object' || catalog === null || !('displayNameFor' in catalog) || typeof catalog.displayNameFor !== 'function' || !('store' in catalog)) return false
  const store = catalog.store
  return typeof store === 'object' && store !== null && 'subscribe' in store && typeof store.subscribe === 'function'
    && 'getSnapshot' in store && typeof store.getSnapshot === 'function'
}

/** Validate the Desktop catalog extension at the boundary of the locked host SDK. */
export function desktopModelCatalog(ctx: Context): DesktopModelCatalog {
  const service: unknown = ctx.modelDirectories
  if (!hasCatalog(service)) throw new Error('ui-chat: the host model-label catalog is unavailable')
  return service.catalog
}
