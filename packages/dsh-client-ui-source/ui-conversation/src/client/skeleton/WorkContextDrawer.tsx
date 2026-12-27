/** Right-side Work session drawer: context occupancy, environment, and trajectory. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { ContextBreakdownProjection } from '@deepseek-ai/dsh-token-meter/client'
import type { ConversationSessionSlotProps, ConvViewOwnerProps } from '../contract/slots.ts'
import { contextOccupancy } from '../context-occupancy.ts'
import css from './ConversationRoot.module.css'

const DRAWER_ATTRIBUTE = 'data-dsh-work-context-drawer'
const DRAWER_EVENT = 'dsh-work-context-drawer-change'

function setDrawerOpen(open: boolean): void {
  if (typeof document === 'undefined') return
  document.body.toggleAttribute(DRAWER_ATTRIBUTE, open)
  window.dispatchEvent(new CustomEvent(DRAWER_EVENT, { detail: { open } }))
}

function formatTokens(value: number, t: ConversationSessionSlotProps['t']): string {
  const scaled = (candidate: number): string =>
    candidate >= 100 ? String(Math.round(candidate)) : String(Math.round(candidate * 10) / 10)
  if (value < 1_000) return String(value)
  if (value < 1_000_000) return t('number.thousand', { value: scaled(value / 1_000) })
  return t('number.million', { value: scaled(value / 1_000_000) })
}

function abbreviateHome(path: string): string {
  const home = /^(?:[A-Za-z]:)?[/\\](?:Users|home)[/\\][^/\\]+([/\\].*)?$/u.exec(path)
  if (home !== null) return `~${home[1] ?? ''}`
  return path
}

function splitPath(path: string): { name: string; parent: string } {
  const cleaned = path.replace(/[/\\]+$/u, '')
  if (/^(?:[/\\]|[A-Za-z]:[/\\])$/u.test(cleaned)) return { name: cleaned, parent: '' }
  const match = /^(.*)[/\\]([^/\\]+)$/u.exec(cleaned)
  if (match === null) return { name: cleaned, parent: '' }
  return { name: match[2] ?? cleaned, parent: match[1] ?? '' }
}

const ROWS = [
  { key: 'systemTokens', label: 'context.system', color: 'contextSystem' },
  { key: 'toolsTokens', label: 'context.tools', color: 'contextTools' },
  { key: 'messageTokens', label: 'context.messages', color: 'contextMessages' },
] as const

type WorkContextDrawerProps = Pick<
  ConversationSessionSlotProps,
  'sessionId' | 't' | 'useProjection' | 'useSessions' | 'useWorkspaces' | 'renderSlot'
> & {
  readonly inspectCall: ConvViewOwnerProps['inspectCall']
  readonly inspectRequest: ConvViewOwnerProps['inspectRequest']
  readonly viewRequest: ConvViewOwnerProps['viewRequest']
  readonly openView: ConvViewOwnerProps['openView']
  readonly completeViewRequest: ConvViewOwnerProps['completeViewRequest']
}

/**
 * The unified Work session drawer, driven by the docked context chip.
 * @param props - Session sources, projection hooks, view renderer, and owner pointers.
 * @returns the drawer portal while open, otherwise null.
 */
export function WorkContextDrawer({
  sessionId, t, useProjection, useSessions, useWorkspaces, renderSlot,
  inspectCall, inspectRequest, viewRequest, openView, completeViewRequest,
}: WorkContextDrawerProps): ReactNode {
  const [open, setOpen] = useState(() =>
    typeof document !== 'undefined' && document.body.hasAttribute(DRAWER_ATTRIBUTE))
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const previousSession = useRef(sessionId)
  const pressure = useProjection('contextPressure')
  const breakdown = useProjection('contextBreakdown') as ContextBreakdownProjection | undefined
  const workingDirectory = useProjection('workingDirectory') as string | undefined
  const sessionCwd = useSessions(state => state.byId[sessionId]?.cwd as string | undefined)
  const workspacePath = useWorkspaces(state =>
    state.items.find(item => item.sessionIds.includes(sessionId))?.path)

  useEffect(() => {
    const sync = (): void => { setOpen(document.body.hasAttribute(DRAWER_ATTRIBUTE)) }
    window.addEventListener(DRAWER_EVENT, sync)
    return () => window.removeEventListener(DRAWER_EVENT, sync)
  }, [])

  const close = useCallback((): void => {
    setDrawerOpen(false)
    setOpen(false)
  }, [])

  useEffect(() => {
    if (previousSession.current === sessionId) return
    previousSession.current = sessionId
    if (document.body.hasAttribute(DRAWER_ATTRIBUTE)) close()
  }, [close, sessionId])

  useEffect(() => {
    if (!open) return
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
        return
      }
      if (event.key !== 'Tab') return
      const dialog = dialogRef.current
      if (dialog === null) return
      const focusable = [...dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )].filter(element => element.getClientRects().length > 0 || element === closeRef.current)
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      const previous = previousFocus.current
      previousFocus.current = null
      if (previous?.isConnected === true) previous.focus({ preventScroll: true })
    }
  }, [close, open])

  if (!open || typeof document === 'undefined') return null

  const context = contextOccupancy(pressure)
  const percent = context?.percent ?? 0
  const reading = `${percent}%`
  const breakdownTotal = breakdown === undefined
    ? 0
    : breakdown.systemTokens + breakdown.toolsTokens + breakdown.messageTokens
  const parts = context === null || breakdown === undefined || breakdownTotal === 0
    ? [{ key: 'total', color: '', width: percent }]
    : ROWS.map(row => ({
      key: row.key,
      color: row.color,
      width: percent * breakdown[row.key] / breakdownTotal,
    }))
  const segments = parts.filter(part => part.width > 0)

  const rawPath = workingDirectory ?? sessionCwd ?? workspacePath
  const shownPath = rawPath === undefined ? '' : abbreviateHome(rawPath)
  const pathParts = splitPath(shownPath)

  const drawer = (
    <>
      <div className={css.contextDrawerScrim} aria-hidden="true" onClick={close} />
      <aside
        ref={dialogRef}
        className={css.contextDrawer}
        role="dialog"
        aria-modal="true"
        aria-label={t('context.drawerTitle')}
        data-dsh-work-context-drawer-dialog=""
      >
        <header className={css.contextDrawerHeader}>
          <h2 className={css.contextDrawerTitle}>{t('context.drawerTitle')}</h2>
          <button
            ref={closeRef}
            type="button"
            className={css.contextDrawerClose}
            aria-label={t('context.close')}
            title={t('context.close')}
            onClick={close}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <section className={css.contextSummary} aria-label={t('context.used')}>
          <div className={css.contextSummaryHead}>
            <span><strong>{t('context.aria', { percent: reading })}</strong></span>
            {context !== null && (
              <span className={css.contextFigures}>
                {`~${formatTokens(context.usedTokens, t)} / ${formatTokens(context.contextWindow, t)}`}
              </span>
            )}
          </div>
          <div className={css.contextBar} aria-hidden="true">
            {segments.map(segment => (
              <div
                key={segment.key}
                className={`${css.contextSegment}${segment.color ? ` ${css[segment.color]}` : ''}`}
                style={{ width: `${segment.width}%` }}
              />
            ))}
          </div>
          {breakdown !== undefined && (
            <dl className={css.contextRows}>
              {ROWS.map(row => (
                <div key={row.key} className={css.contextRow}>
                  <dt>
                    <span className={`${css.contextSwatch} ${css[row.color]}`} aria-hidden="true" />
                    {t(row.label)}
                  </dt>
                  <dd>{`~${formatTokens(breakdown[row.key], t)}`}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
        {shownPath !== '' && (
          <section className={css.contextEnvironment} aria-labelledby="dsh-work-context-environment-title">
            <h3 id="dsh-work-context-environment-title" className={css.contextEnvironmentTitle}>{t('context.environment')}</h3>
            <div className={css.contextEnvironmentRow} data-session-panel-row="" data-session-panel-project="">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5v-11z" />
              </svg>
              <span className={css.contextEnvironmentName}>{pathParts.name}</span>
              {pathParts.parent !== '' && <span className={css.contextEnvironmentPath}>{pathParts.parent}</span>}
            </div>
          </section>
        )}
        <section className={css.contextTrajectory} aria-label={t('context.trajectory')}>
          {renderSlot('conversation.view', {
            inspectCall,
            inspectRequest,
            viewRequest,
            openView,
            completeViewRequest,
          }, { only: 'trajectory' })}
        </section>
      </aside>
    </>
  )
  return createPortal(drawer, document.body)
}
