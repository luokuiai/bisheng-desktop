import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { projectRoot } from './patch-path'
import { ownedWorkspaceFixture } from './helpers/owned-workspace-fixture.mjs'

const workspacePath = path.join(projectRoot, 'node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js')
const desktopPath = path.join(projectRoot, 'packages/dsh-desktop-client-ui/client.js')

describe('workspace session unread markers', () => {
  it('uses the existing persisted view key and upgrades older snapshots on write', async () => {
    const { createWorkspaceViewStore } = await ownedWorkspaceFixture()
    const spec = createWorkspaceViewStore() as {
      init: () => { unreadSessionIds: string[] }
      persist: string
      actions: {
        markSessionUnread: (draft: { unreadSessionIds?: string[] }, id: string) => void
        markSessionRead: (draft: { unreadSessionIds?: string[] }, id: string) => void
      }
    }
    expect(spec.persist).toBe('dsh.workspace.view.v5')
    expect(spec.init().unreadSessionIds).toEqual([])
    const olderSnapshot: { unreadSessionIds?: string[] } = {}
    spec.actions.markSessionUnread(olderSnapshot, 'session-1')
    spec.actions.markSessionUnread(olderSnapshot, 'session-1')
    expect(olderSnapshot.unreadSessionIds).toEqual(['session-1'])
    spec.actions.markSessionRead(olderSnapshot, 'session-1')
    expect(olderSnapshot.unreadSessionIds).toEqual([])
  })

  it('offers a right-click menu action in both session list modes', async () => {
    const [workspace, desktop, source] = await Promise.all([
      readFile(workspacePath, 'utf8'),
      readFile(desktopPath, 'utf8'),
      readFile(path.join(projectRoot, 'packages/dsh-client-ui-source/ui-workspace/src/client/rows/Rows.tsx'), 'utf8')
    ])
    expect(workspace).toContain('onContextMenu:')
    expect(workspace).toContain('if (!row.blank) setMenuOpen(true)')
    expect(workspace).toContain('unread: unreadSessionIds.includes(node.id)')
    expect(workspace).toContain('onUnreadChange')
    expect(desktop).toContain("id: 'desktop-unread-session'")
    expect(desktop).toContain("'标为未读'")
    expect(desktop).toContain("'标为已读'")
    expect(source).toContain('onContextMenu=')
  })

  it('renders an unread indicator and clears the marker when opening a session', async () => {
    const source = await readFile(workspacePath, 'utf8')
    expect(source).toMatch(/StateDot, \{ state: "done"/)
    expect(source).toContain('style: unread ? { fontWeight: 600 } : void 0')
    expect(source).toContain('children: t("status.unread")')
    expect(source).toContain('this.view.markSessionRead(target)')
    expect(source).toContain('this.view.markSessionRead(sessionId)')
  })
})
