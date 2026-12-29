import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isAbsoluteWorkspacePath, sessionFileAddress } from '@deepseek-ai/dsh-util-workspace-path'
import type { OpenFileOptions } from './contract/file-open-options'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'

/**
 * Bind a resolved or relative file path to its Session without rewriting it.
 * Callers resolve relative links against the live directory before opening;
 * keeping the path intact preserves the authored relative link for previews.
 */
export function fileAddressFor(sessionId: SessionId, _cwd: string | undefined, path: string): string {
  return sessionFileAddress(sessionId, path)
}

export function hostPathForOpen(cwd: string | undefined, path: string): string {
  const normalized = path.replace(/\\/g, '/')
  if (isAbsoluteWorkspacePath(normalized)) return path
  const root = (cwd ?? '').replace(/\\/g, '/').replace(/\/+$/, '')
  return root === '' ? path : `${root}/${normalized.replace(/^\/+/, '')}`
}

export function workspaceOpenCandidates(cwd: string | undefined, path: string): string[] {
  const normalized = path.replace(/\\/g, '/')
  const primary = hostPathForOpen(cwd, path)
  if (isAbsoluteWorkspacePath(normalized)) return [primary]
  const root = (cwd ?? '').replace(/\\/g, '/').replace(/\/+$/, '')
  if (root === '') return [primary]
  const windows = /^[a-z]:|^[/\\]{2}/iu.test(cwd ?? '') || /^[a-z]:|^[/\\]{2}/iu.test(path)
  const same = (a: string, b: string) => windows ? a.toLowerCase() === b.toLowerCase() : a === b
  const cwdSegments = root.split('/').filter(Boolean)
  const segments = normalized.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean)
  for (let count = Math.min(cwdSegments.length, segments.length); count >= 1; count--) {
    if (!cwdSegments.slice(-count).every((segment, index) => same(segment, segments[index] ?? ''))) continue
    const rest = segments.slice(count)
    const alternate = rest.length ? `${root}/${rest.join('/')}` : root
    return alternate.replace(/\/+$/, '') === primary.replace(/\/+$/, '') ? [primary] : [primary, alternate]
  }
  return [primary]
}

export async function openFolderInFileManager(
  open: (request: { path: string }) => Promise<{ ok: boolean; error?: unknown }>, cwd: string | undefined, path: string,
  missingMessage: (path: string) => string,
): Promise<void> {
  const candidates = workspaceOpenCandidates(cwd, path)
  for (const [index, candidate] of candidates.entries()) {
    const result = await open({ path: candidate })
    if (result.ok) return
    const error = result.error
    const details = typeof error === 'object' && error !== null && 'details' in error ? error.details : undefined
    if (typeof details === 'object' && details !== null && 'reason' in details && details.reason === 'PATH_NOT_FOUND') {
      if (index === 0 && candidates.length > 1) continue
      throw new Error(missingMessage('path' in details && typeof details.path === 'string' ? details.path : candidate))
    }
    throw error
  }
}

export interface HostFileOpenServices {
  sidebarRightTabs: { candidates(address: string): readonly unknown[] }
  sidebarRight: { openResource(address: string, options?: { params: { line: number } }): void }
  remote: { session: { openWorkspacePath(request: { path: string }): Promise<{ ok: boolean; error?: unknown }> } }
}

export async function openResolvedHostFile(ctx: HostFileOpenServices, sessionId: SessionId, cwd: string | undefined, path: string, options?: OpenFileOptions): Promise<void> {
  const address = fileAddressFor(sessionId, cwd, path)
  if (ctx.sidebarRightTabs.candidates(address).length === 0) {
    const result = await ctx.remote.session.openWorkspacePath({ path })
    if (!result.ok) throw result.error
  } else if (options?.line === undefined) ctx.sidebarRight.openResource(address)
  else ctx.sidebarRight.openResource(address, { params: { line: options.line } })
}
