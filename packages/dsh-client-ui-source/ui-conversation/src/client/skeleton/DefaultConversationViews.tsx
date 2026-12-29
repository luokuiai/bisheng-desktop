import { useEffect } from 'react'
import type { ConversationSessionSlotProps } from '../contract/slots.ts'
import { conversationPhase } from '../contract/snapshot.ts'
import { resolveActiveView } from '../view-selection.ts'
import { restoredViewRequest } from '../stores.ts'
import { WorkContextDrawer } from './WorkContextDrawer.tsx'
import css from './ConversationRoot.module.css'

/**
 * Renders the active Session view inside the resident scrollport and keeps
 * the input draft persisted while blank Hero chrome is visible.
 * @param props - Strict Session input/store, view ledger, and render shares.
 * @returns the active view area, or null while the Session remains blank.
 */
export function DefaultConversationViews({
  view, sessionId, t, useSession, useConversation, useConversationViews, inputActions, useStore, actions,
  renderSlot, bindDraftPersistence, openView, useInspectCall, useInspectRequest,
  useProjection, useSessions, useWorkspaces,
}: ConversationSessionSlotProps) {
  const tabs = useConversationViews(value => value)
  const inspectCall = useInspectCall(value => value)
  const inspectRequest = useInspectRequest(value => value)
  const selectedId = useStore(s => s.view)
  const active = resolveActiveView(tabs, selectedId)
  const session = useSession(s => s)
  const conversation = useConversation(s => s)
  const viewRequest = useStore(s => restoredViewRequest(s.viewRequest))

  useEffect(() => {
    const unbindDraftPersistence = bindDraftPersistence(actions.setDraft)
    inputActions.persistDraft()
    return () => { unbindDraftPersistence() }
    // The Session input owns content before this persistence writer is attached.
  }, [inputActions])

  const workSurface = typeof document !== 'undefined' && document.body.dataset.dshWorkspaceScene === 'chat'
  const requestedViewId = view ?? active?.id
  const viewId = workSurface && requestedViewId === 'trajectory' ? 'chat' : requestedViewId
  const drawer = (
    <WorkContextDrawer
      sessionId={sessionId}
      t={t}
      useProjection={useProjection}
      useSessions={useSessions}
      useWorkspaces={useWorkspaces}
      renderSlot={renderSlot}
      inspectCall={inspectCall}
      inspectRequest={inspectRequest}
      viewRequest={viewRequest}
      openView={openView}
      completeViewRequest={actions.completeViewRequest}
    />
  )
  if (session.blank && conversationPhase(session, conversation) === 'blank') return drawer
  return (
    <>
      <div className={css.viewArea} data-dsh-conversation-view={viewId}>
        {viewId !== undefined && renderSlot('conversation.view', {
          inspectCall,
          inspectRequest,
          viewRequest,
          openView,
          completeViewRequest: actions.completeViewRequest,
        }, { only: viewId })}
      </div>
      {drawer}
    </>
  )
}
