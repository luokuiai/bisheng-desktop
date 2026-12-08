/**
 * Settings shell root: the sidebar-foot trigger row plus the centered modal
 * panel (figma 2552:26025, 760x500) with the section nav rail. The shell is
 * a pure composition face — slot-owned text (trigger label, panel title,
 * close label, sections) arrives from registrants through slots; accessible
 * names resolve from localized content (trigger: shell locale; dialog:
 * aria-labelledby the title node; close: visually-hidden slot text). Modal
 * open state and the active section id belong to the declared owner store;
 * the onboarding coordinator mounts exactly one ordered registrant while the
 * sessions-derived empty-Hero fact is active. Visible dialog chrome belongs
 * to the step, so a mounted-but-deciding step paints nothing here.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import {
  ConnectionIndicator, Tooltip, useModalLayer,
  IconAgentPresetOutlineMedium, IconArchiveOutlineMedium, IconCloseOutlineRegular, IconDataOutlineMedium,
  IconPersonalizationOutlineMedium, IconSettingsOutlineMedium, IconUserOutlineMedium,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { ConnectionIndicatorState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SettingsRootComponentProps, SettingsSectionRow } from './shell-contract.ts'
import type { SettingsControls, SettingsLauncherOwnerProps, SettingsNavigationOwnerProps } from '@deepseek-ai/dsh-client-ui-settings/client'
import css from './SettingsRoot.module.css'
import { DesktopUpdateIndicator } from './DesktopUpdateIndicator.tsx'

const RECOVERY_CONFIRMATION_MS = 2_000

/** Minimum visible time for the connecting pill; shorter attempts read as flicker. */
const CONNECTING_MIN_VISIBLE_MS = 800

/** Nav glyph by section id; unknown ids fall back to the settings gear. */
function navIcon(id: string) {
  if (id === 'account') return <IconUserOutlineMedium className={css.navIcon} size={16} />
  if (id === 'models') return <IconDataOutlineMedium className={css.navIcon} size={16} />
  if (id === 'agent-presets') return <IconAgentPresetOutlineMedium className={css.navIcon} size={16} />
  if (id === 'plugins') return <IconPersonalizationOutlineMedium className={css.navIcon} size={16} />
  if (id === 'archived-sessions') return <IconArchiveOutlineMedium className={css.navIcon} size={16} />
  return <IconSettingsOutlineMedium className={css.navIcon} size={16} />
}

type PanelProps = {
  open?: boolean
  actionItems: readonly string[]
  rows: readonly SettingsSectionRow[]
  renderSlot: SettingsRootComponentProps['renderSlot']
  activeId: string | undefined
  onSelect: (id: string) => void
  onClose: () => void
}

/**
 * Body-portaled modal layer: full-viewport mask + centered panel. Close paths: the
 * header button, a mask click, and document-level Escape (mounted only while
 * open, so the listener lifetime is the panel's).
 */
export function SettingsPanel(props: PanelProps) {
  const open = props.open ?? true
  const lastActiveId = useRef(props.activeId)
  useLayoutEffect(() => {
    if (open) lastActiveId.current = props.activeId
  }, [open, props.activeId])
  const render = (controls?: SettingsControls, exiting = false) => <SettingsPanelContent {...props}
    activeId={exiting ? lastActiveId.current : props.activeId} controls={controls} exiting={exiting} />
  return props.renderSlot('settings.controls', { open, render }, { fallback: open ? render() : null })
}

function SettingsPanelContent({ rows, actionItems, renderSlot, activeId, onSelect, onClose, controls, exiting }: PanelProps & { controls?: SettingsControls; exiting?: boolean }) {
  // Entries can unmount underneath the requested id, so the render-time
  // projection falls back to the first row when the id is gone.
  const activeRow = rows.find(row => row.id === activeId) ?? rows[0]
  const active = activeRow?.id
  const titleId = useId()
  const closeLabelId = useId()
  const renderEntry: SettingsNavigationOwnerProps['renderEntry'] = (row, overrides) => (
    <button key={row.id} type="button" data-dsh-settings-nav-entry
      className={clsx(css.navCell, row.id === active && css.active)}
      aria-current={row.id === active ? 'true' : undefined}
      data-modal-autofocus={row.id === active ? '' : undefined} onClick={() => { onSelect(row.id) }}>
      {overrides?.icon ? <overrides.icon className={css.navIcon} size={16} /> : navIcon(row.id)}
      <span className={css.navLabel}>{row.label}</span>
    </button>
  )

  const panel = useRef<HTMLDivElement>(null)
  const dismiss = (): void => { if (!exiting) onClose() }
  useModalLayer(panel, true, dismiss)
  useLayoutEffect(() => {
    const element = panel.current
    if (!exiting || element === null) return
    const children = [...element.children].filter(child => !child.hasAttribute('inert'))
    for (const child of children) child.setAttribute('inert', '')
    element.focus()
    return () => { for (const child of children) child.removeAttribute('inert') }
  }, [exiting])
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: true } }))
    return () => { window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: false } })) }
  }, [])

  // Portalled beside #root like the Modal primitive: a covering surface mounted
  // inside the root would precede the columns' chrome in document order, so a
  // chrome row that declares window drag after it would override its subtraction.
  // Beside the root, base.css's `body > :not(#root)` rule subtracts it instead.
  return createPortal((
    <div className={css.overlay} data-dsh-settings-overlay role="presentation">
      <div className={css.mask} data-dsh-settings-backdrop aria-hidden="true" onClick={dismiss} />
      <div ref={panel} tabIndex={-1} data-shortcut-modal="settings" data-dsh-settings-section={active}
        data-dsh-settings-exiting={exiting ? '' : undefined} className={css.panel} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <nav className={css.nav}>
          <div className={css.navTitle} data-dsh-settings-nav-title id={titleId} tabIndex={-1}
            data-modal-autofocus={active === undefined ? '' : undefined}>{renderSlot('settings.header', {})}</div>
          <div className={css.navList}>
            {renderSlot('settings.navigation', { rows, activeId: active, renderEntry }, { fallback: rows.map(row => renderEntry(row)) })}
          </div>
        </nav>
        <div className={css.content}>
          <div className={css.header} data-dsh-settings-header>
            {active === 'general' && <h2 data-dsh-settings-title>{activeRow?.label}</h2>}
            <div className={css.actions}>{renderSlot('settings.actions.layout', {
              items: actionItems.map(id => ({ id, render: () => renderSlot('settings.action', {}, { only: id }) })),
            }, { fallback: renderSlot('settings.action', {}) })}</div>
            {controls?.CloseButton ? <>
              <span id={closeLabelId} className={css.hiddenLabel}>{renderSlot('settings.close', {})}</span>
              <controls.CloseButton data-dsh-settings-close aria-labelledby={closeLabelId} onClick={dismiss} />
            </> : <button type="button" className={css.close} data-dsh-settings-close onClick={dismiss}>
              <IconCloseOutlineRegular size={14} />
              <span className={css.hiddenLabel}>{renderSlot('settings.close', {})}</span>
            </button>}
          </div>
          <div className={css.options} data-dsh-settings-content>
            {active !== undefined && renderSlot('settings.section', { close: dismiss, controls, exiting }, { only: active })}
          </div>
        </div>
      </div>
    </div>
  ), document.body)
}

/**
 * Render the settings trigger and panel.
 * @param props - composed slot props (contract/slots.ts).
 * @returns the settings shell element tree.
 */
export function SettingsRoot(props: SettingsRootComponentProps) {
  const {
    wide, reconnect, useConnectionState, useSections, useOnboardingSteps, useSessions, renderSlot, t,
    useDesktopUpdate, openDesktopUpdate, useStore, actions, useShortcuts, useActionItems,
  } = props
  const { open, activeId } = useStore(state => state)
  const shortcut = useShortcuts(rows => rows.find(row => row.id === 'settings.open'))
  const { close, openSection } = actions
  const [requestedOnboarding, setRequestedOnboarding] = useState<string | undefined>()
  const [completedOnboarding, setCompletedOnboarding] = useState<ReadonlySet<string>>(() => new Set())
  const [showRecovery, setShowRecovery] = useState(false)
  const [holdConnecting, setHoldConnecting] = useState(false)
  const connectingShownAt = useRef<number | undefined>(undefined)

  // The ledger tick keeps the nav rows fresh: registrants re-register with
  // freshly localized text on locale change, and the trigger/header/close
  // seats re-render through their own outlets' subscriptions.
  const rows = useSections(s => s)
  const actionItems = useActionItems(value => value)
  useEffect(() => {
    const navigate = (event: Event): void => {
      const detail: unknown = 'detail' in event ? event.detail : undefined
      if (detail === null || typeof detail !== 'object' || !('id' in detail)) return
      const id = detail.id
      if (typeof id === 'string' && rows.some(row => row.id === id)) openSection(id)
    }
    window.addEventListener('dsh-desktop:open-settings-section', navigate)
    window.addEventListener('dsh-desktop:close-settings', close)
    return () => {
      window.removeEventListener('dsh-desktop:open-settings-section', navigate)
      window.removeEventListener('dsh-desktop:close-settings', close)
    }
  }, [rows, openSection, close])
  const desktopUpdate = useDesktopUpdate(state => state)
  const connectionState = useConnectionState(state => state)
  const previousConnectionState = useRef(connectionState)
  const onboardingSteps = useOnboardingSteps(s => s)
  const onboardingActive = useSessions(state => state.phase === 'ready')
  const onboardingStep = requestedOnboarding !== undefined
    ? onboardingSteps.find(step => step.id === requestedOnboarding)
    : onboardingActive
      ? onboardingSteps.find(step => !completedOnboarding.has(step.id))
      : undefined

  useEffect(() => {
    if (onboardingActive) return
    setCompletedOnboarding(new Set())
  }, [onboardingActive])

  const onboardingStepSeen = useRef(onboardingStep)
  // An onboarding step owns the viewport and marks `#root` inert. The panel portals
  // beside `#root`, outside that mark, so a step that appears while the panel is open
  // takes the panel down rather than leaving it focusable behind the onboarding mask.
  useEffect(() => {
    const appeared = onboardingStepSeen.current === undefined && onboardingStep !== undefined
    onboardingStepSeen.current = onboardingStep
    if (appeared && open) close()
  }, [onboardingStep, open, close])

  useLayoutEffect(() => {
    const previous = previousConnectionState.current
    previousConnectionState.current = connectionState
    if (connectionState !== 'connected') {
      setShowRecovery(false)
      return
    }
    if (previous !== 'disconnected' && previous !== 'connecting') return
    setShowRecovery(true)
  }, [connectionState])

  // The confirmation window starts when the recovered pill becomes visible,
  // which the connecting minimum-visible hold can delay past the transition.
  useLayoutEffect(() => {
    if (!showRecovery || holdConnecting) return
    const timeout = window.setTimeout(() => { setShowRecovery(false) }, RECOVERY_CONFIRMATION_MS)
    return () => { window.clearTimeout(timeout) }
  }, [showRecovery, holdConnecting])

  useLayoutEffect(() => {
    if (connectionState === 'connecting') {
      connectingShownAt.current = Date.now()
      return
    }
    const shownAt = connectingShownAt.current
    if (shownAt === undefined) return
    connectingShownAt.current = undefined
    const remaining = CONNECTING_MIN_VISIBLE_MS - (Date.now() - shownAt)
    if (remaining <= 0) return
    setHoldConnecting(true)
    const timeout = window.setTimeout(() => { setHoldConnecting(false) }, remaining)
    return () => {
      window.clearTimeout(timeout)
      setHoldConnecting(false)
    }
  }, [connectionState])

  const completeOnboardingStep = useCallback((id: string) => {
    setRequestedOnboarding(undefined)
    setCompletedOnboarding((previous) => {
      if (previous.has(id)) return previous
      return new Set([...previous, id])
    })
  }, [])

  let connectionIndicator: ConnectionIndicatorState | undefined
  if (connectionState === 'connecting' || holdConnecting) {
    connectionIndicator = 'connecting'
  } else if (connectionState === 'disconnected') {
    connectionIndicator = 'disconnected'
  } else if (showRecovery) {
    connectionIndicator = 'recovered'
  }

  const launcherProps: SettingsLauncherOwnerProps = {
    wide, settingsOpen: open, openSettings: actions.open,
    ...(shortcut?.keys.length ? { settingsShortcut: { keys: shortcut.keys, aria: shortcut.aria } } : {}),
    openOnboarding: id => { close(); setRequestedOnboarding(id) },
  }
  return (
    <>
      <div className={clsx(css.triggerRow, !wide && css.railRow)}>
        {renderSlot('settings.workspace.account', launcherProps)}
        {renderSlot('settings.launcher', launcherProps, { fallback: <Tooltip disabled={open} side="top" label={t('trigger')} shortcutKeys={shortcut?.keys}>
          <button
            type="button"
            className={clsx(css.trigger, !wide && css.rail)}
            aria-label={t('trigger')}
            aria-keyshortcuts={shortcut?.aria}
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => { actions.open() }}
          >
            {renderSlot('settings.trigger', { wide })}
          </button>
        </Tooltip> })}
        <ConnectionIndicator
          state={wide && desktopUpdate.presentation?.phase !== 'installing' ? connectionIndicator : undefined}
          disconnectedLabel={t('connection.error')}
          connectingLabel={t('connection.connecting')}
          recoveredLabel={t('connection.connected')}
          reconnectActionLabel={t('connection.reconnect')}
          restartActionLabel={t('connection.restart')}
          onReconnect={reconnect}
        />
        <DesktopUpdateIndicator wide={wide} hidden={connectionIndicator !== undefined && desktopUpdate.presentation?.phase !== 'installing'}
          t={t} view={desktopUpdate} onOpen={openDesktopUpdate} />
      </div>
        <SettingsPanel
          open={open}
          actionItems={actionItems}
          rows={rows}
          renderSlot={renderSlot}
          activeId={activeId}
          onSelect={actions.select}
          onClose={close}
        />
      {/* Dialog chrome and `#root` inert ownership live inside each step's
          visible branch. A step still deciding (private facts loading)
          renders null, so nothing paints or blocks while it decides. */}
      {onboardingStep !== undefined && renderSlot('settings.onboarding', {
        stepId: onboardingStep.id,
        explicit: requestedOnboarding !== undefined,
        complete: () => { completeOnboardingStep(onboardingStep.id) },
        openSection,
      }, { only: onboardingStep.id })}
    </>
  )
}
