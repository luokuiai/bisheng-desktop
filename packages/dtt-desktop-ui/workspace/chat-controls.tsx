import type { ReactNode, Ref } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { RiChat3Line, RiChatNewLine, RiSearchLine, RiTerminalBoxLine } from '@remixicon/react'
import { Button } from '@/components/base/buttons/button'
import { CloseButton } from '@/components/base/buttons/close-button'
import { InputBase } from '@/components/base/input/input'
import { SegmentedControl, SegmentedControlItem } from '@/components/base/segmented-control/segmented-control'
import { AgentThinking } from '@/components/application/agent-thinking/agent-thinking'
import { ComposerLoader } from '@/components/application/composer-loader/composer-loader'
import { observeWorkComposerMenu } from './work-composer-menu'

export { HeroAgents, MultiAgentNavIcon } from '@/components/workspace/hero-agents'

type ChatMode = 'chat' | 'work'

type ChatNewSessionProps = {
  label: string
  ariaLabel: string
  shortcut?: string
  onClick: () => void
}

export function ChatNewSession({ label, ariaLabel, shortcut, onClick }: ChatNewSessionProps) {
  return <div className="dshSettingsControl">
    <Button type="button" variant="secondary" leadingIcon={RiChatNewLine} className="w-full min-h-11"
      aria-label={ariaLabel} aria-keyshortcuts={shortcut} onClick={onClick}>
      {label}
    </Button>
  </div>
}

type ChatSegmentProps = {
  label: string
  chat: string
  work: string
  mode: ChatMode
  onChange: (mode: ChatMode) => void
}

export function ChatSegment({ label, chat, work, mode, onChange }: ChatSegmentProps) {
  return <div className="dshSettingsControl dshChatSegment">
    <SegmentedControl aria-label={label} selectedKeys={[mode]} onSelectionChange={keys => {
      const [key] = keys
      if (key === 'chat' || key === 'work') onChange(key)
    }}>
      <SegmentedControlItem id="chat" aria-controls="dsh-panel-chat" className="dshChatSegmentItem min-h-8">
        <RiChat3Line size={16} aria-hidden="true" />
        <span>{chat}</span>
      </SegmentedControlItem>
      <SegmentedControlItem id="work" aria-controls="dsh-panel-work" className="dshChatSegmentItem min-h-8">
        <RiTerminalBoxLine size={16} aria-hidden="true" />
        <span>{work}</span>
      </SegmentedControlItem>
    </SegmentedControl>
  </div>
}

type ChatSearchProps = {
  caption: string
  label: string
  clearLabel: string
  placeholder: string
  triggerIcon: ReactNode
  expanded: boolean
  shortcut?: string
  query: string
  maxLength: number
  inputRef: Ref<HTMLInputElement>
  onOpen: () => void
  onClose: () => void
  onChange: (query: string) => void
}

export function ChatSearch({ caption, label, clearLabel, placeholder, triggerIcon, expanded, shortcut, query, maxLength, inputRef, onOpen, onClose, onChange }: ChatSearchProps) {
  const restoreFocus = useRef(false)
  // The host owns `expanded`, but older sidebar seats keep it true after a
  // close request; local state makes blur/✕ collapse immediately either way.
  const [closedLocally, setClosedLocally] = useState(false)
  useEffect(() => {
    if (expanded) setClosedLocally(false)
  }, [expanded])
  const open = () => {
    setClosedLocally(false)
    onOpen()
  }
  const close = () => {
    restoreFocus.current = true
    setClosedLocally(true)
    onClose()
  }
  const active = expanded && !closedLocally
  const rootRef = useRef<HTMLDivElement>(null)
  // Document-level focusout: the host portal re-renders the seat, so the React
  // onBlur on the wrapper is not reliable across those swaps.
  useEffect(() => {
    if (!active) return
    const handle = (event: FocusEvent) => {
      const root = rootRef.current
      if (!root || !(event.target instanceof Node) || !root.contains(event.target)) return
      const next = event.relatedTarget
      if (next instanceof Node && root.contains(next)) return
      setClosedLocally(true)
      onClose()
    }
    document.addEventListener('focusout', handle, true)
    return () => document.removeEventListener('focusout', handle, true)
  }, [active, onClose])
  return <div
    ref={rootRef}
    className={`dshSettingsControl dshChatSearch${active ? '' : ' dshChatSearchCompact'}`}
  >
    {active
      ? <InputBase
          ref={inputRef}
          type="text"
          autoFocus
          aria-label={label}
          placeholder={placeholder}
          value={query}
          maxLength={maxLength}
          onChange={event => onChange(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
            event.preventDefault()
            event.stopPropagation()
            close()
          }}
          leadingIcon={RiSearchLine}
          trailingAddon={<CloseButton size="2xs" aria-label={clearLabel} onClick={close} />}
          fieldClassName="dshChatSearchPill"
        />
      : <button
          ref={node => {
            if (!node || !restoreFocus.current) return
            restoreFocus.current = false
            node.focus({ preventScroll: true })
          }}
          type="button"
          aria-label={label}
          aria-keyshortcuts={shortcut}
          aria-expanded={false}
          title={caption}
          onClick={open}
          className="dshChatSearchTrigger"
        >
          {triggerIcon}
        </button>}
  </div>
}

export function ChatThinking({ label, elapsedLabel }: { label: string; elapsedLabel?: string }) {
  return <div className="dshSettingsControl dshWorkThinking">
    <AgentThinking variant="wave" label={label} elapsedLabel={elapsedLabel} showTimer={false} announce={false} />
  </div>
}

export function ChatComposerLoader({ running }: { running: boolean }) {
  const decoration = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const card = decoration.current?.closest<HTMLElement>('[data-composer-card]')
    const prompt = card?.querySelector<HTMLElement>('.uV2eYG_promptRow')
    if (!prompt) return
    const disposeMenu = card && observeWorkComposerMenu(card)
    let width = -1
    let frame = 0
    let cachedSingleLine = 0
    const measure = () => {
      frame = 0
      if (document.body.hasAttribute('data-dsh-workspace-scene') && document.body.dataset.dshWorkspaceScene !== 'chat') {
        prompt.removeAttribute('data-dsh-multiline')
        return
      }
      const input = prompt.querySelector<HTMLElement>('.uV2eYG_input')
      if (!input) return
      if (!cachedSingleLine) {
        const style = getComputedStyle(input)
        const singleLine = parseFloat(style.lineHeight) + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
        if (!Number.isFinite(singleLine) || singleLine <= 0) return
        cachedSingleLine = singleLine
      }
      const threshold = cachedSingleLine + 1
      if (!prompt.hasAttribute('data-dsh-multiline')) {
        if (input.getBoundingClientRect().height > threshold) {
          prompt.setAttribute('data-dsh-multiline', '')
        }
        return
      }
      // If it still exceeds one line at the wider multiline width, narrowing cannot fit on one line either.
      if (input.getBoundingClientRect().height > threshold) return
      // Measure at the one-row width so widening the editor cannot undo the switch.
      prompt.removeAttribute('data-dsh-multiline')
      if (input.getBoundingClientRect().height > threshold) {
        prompt.setAttribute('data-dsh-multiline', '')
      }
    }
    const scheduleMeasure = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    const remeasureWithFontMetrics = () => {
      cachedSingleLine = 0
      measure()
    }
    const resize = new ResizeObserver(([entry]) => {
      const nextWidth = entry?.borderBoxSize[0]?.inlineSize
      if (nextWidth === undefined || nextWidth === width) return
      width = nextWidth
      remeasureWithFontMetrics()
    })
    resize.observe(prompt, { box: 'border-box' })
    const mutations = new MutationObserver(scheduleMeasure)
    mutations.observe(prompt, { childList: true, characterData: true, subtree: true })
    const sceneObserver = new MutationObserver(remeasureWithFontMetrics)
    sceneObserver.observe(document.body, { attributes: true, attributeFilter: ['data-dsh-workspace-scene'] })
    window.addEventListener('resize', remeasureWithFontMetrics)
    window.visualViewport?.addEventListener('resize', remeasureWithFontMetrics)
    document.fonts.addEventListener('loadingdone', remeasureWithFontMetrics)
    measure()
    return () => {
      cancelAnimationFrame(frame)
      disposeMenu?.()
      resize.disconnect()
      mutations.disconnect()
      sceneObserver.disconnect()
      window.removeEventListener('resize', remeasureWithFontMetrics)
      window.visualViewport?.removeEventListener('resize', remeasureWithFontMetrics)
      document.fonts.removeEventListener('loadingdone', remeasureWithFontMetrics)
      prompt.removeAttribute('data-dsh-multiline')
    }
  }, [])
  return <div ref={decoration} className="dshSettingsControl dshWorkComposerLoader" aria-hidden="true">
    <ComposerLoader active={running === true} radius={24} surface={false} className="h-full">{null}</ComposerLoader>
  </div>
}
