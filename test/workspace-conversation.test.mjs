// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import * as jsx from 'react/jsx-runtime'
import { readFile } from 'node:fs/promises'
import postcss from 'postcss'
import { runInNewContext } from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'
import { shippedFixture } from './enterprise-harness-fixture.mjs'
import { WorkModelPicker } from '../packages/dtt-desktop-ui/workspace/work-model-picker'
import { readTranscript, recentRows, submitSuggestion, WorkHistory, WorkSpeech } from '../packages/dtt-desktop-ui/workspace/static/work-conversation.js'

function store(value) {
  return { getSnapshot: () => value, subscribe: () => () => {} }
}

it('reserves the extension track for the active dock session and restores the same editor after fullscreen', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    const styles = await Promise.all(['workspace-chrome', 'work-conversation'].map(name =>
      readFile(`packages/dtt-desktop-ui/workspace/static/${name}.css`, 'utf8')))
    const css = postcss.parse(styles.join('\n'))
    // jsdom does not cascade nested rules. Give its style engine the same
    // selectors Chromium expands from the stylesheet's ampersands.
    css.walkRules(rule => {
      if (rule.parent.type !== 'rule') return
      const parent = rule.parent
      rule.selector = rule.selector.replaceAll('&', `:is(${parent.selector})`)
      parent.after(rule)
    })
    style.textContent = css.toString()
    Object.assign(document.body.dataset, { dshDesktopUi: 'dsh', dshWorkspaceScene: 'chat', dshWorkspaceNavDensity: 'expanded' })
    frame.className = 'pI_x6G_frame'
    frame.innerHTML = `
      <div class="dshModes" data-workspace-native-dock>
        <section id="dsh-panel-work">
          <div class="pI_x6G_handle" data-side="rightbar"></div>
          <div class="pI_x6G_centerCol"><textarea>Unsaved draft</textarea></div>
          <div data-rightbar-col>
            <div data-sidebar-right-session="background" hidden>
              <div data-sidebar-right-session="background" data-sidebar-right-panel="push" data-sidebar-right-open></div>
            </div>
            <div data-sidebar-right-session="draft">
              <div data-sidebar-right-session="draft" data-sidebar-right-panel="push"></div>
            </div>
          </div>
        </section>
      </div>
      <div data-shell-overlay></div>`
    frame.style.setProperty('--dsh-workspace-dock-preference', '420px')
    const modes = frame.querySelector('.dshModes')
    const center = frame.querySelector('.pI_x6G_centerCol')
    const editor = center.querySelector('textarea')
    const right = frame.querySelector('[data-rightbar-col]')
    const panel = right.querySelector('[data-sidebar-right-session=draft][data-sidebar-right-panel]')
    const extension = () => getComputedStyle(frame).getPropertyValue('--dsh-workspace-extension-width').trim() || '0px'
    expect(getComputedStyle(modes).gridColumn).toBe('main / end')
    // jsdom retains grid-template shorthands without expanding their column track.
    expect(getComputedStyle(modes).gridTemplate).toMatch(/\/\s*subgrid$/u)
    expect(getComputedStyle(right).gridColumn).toBe('extension / end')
    expect(getComputedStyle(frame.querySelector('#dsh-panel-work')).gridTemplateColumns).toBe('subgrid')
    expect(getComputedStyle(frame).gridTemplateColumns).toContain('[extension]')
    expect(extension()).toBe('0px')
    const handle = frame.querySelector('[data-side=rightbar]')
    modes.setAttribute('data-workspace-narrow-dock', '')
    // The background session's open panel must not force the active editor into overlay mode.
    expect(getComputedStyle(right).gridColumn).toBe('extension / end')
    expect(getComputedStyle(handle).display).not.toBe('none')
    panel.setAttribute('data-sidebar-right-open', '')
    expect(extension()).toBe('0px')
    expect(getComputedStyle(center).gridColumn).toBe('main / end')
    expect(getComputedStyle(right).gridColumn).toBe('main / end')
    expect(getComputedStyle(right).justifySelf).toBe('end')
    expect(getComputedStyle(handle).display).toBe('none')
    modes.removeAttribute('data-workspace-narrow-dock')
    expect(getComputedStyle(right).gridColumn).toBe('extension / end')
    expect(getComputedStyle(handle).display).not.toBe('none')
    expect(extension()).toContain('--dsh-workspace-dock-preference')
    const expandedDock = extension()
    expect(expandedDock).toMatch(/min\(var\(--dsh-workspace-dock-preference,\s*0px\)/u)
    expect(expandedDock).toMatch(/\*\s*0\.45/u)
    expect(expandedDock).toContain('600px')
    document.body.dataset.dshWorkspaceNavDensity = 'compact'
    expect(extension()).toBe(expandedDock)
    modes.removeAttribute('data-workspace-native-dock')
    expect(extension()).toBe('0px')
    expect(getComputedStyle(modes).gridColumn).toBe('main / extension')
    modes.setAttribute('data-workspace-native-dock', '')
    panel.dataset.sidebarRightPanel = 'fullscreen'
    expect(extension()).toBe('0px')
    frame.setAttribute('data-rightbar-fullscreen', '')
    expect(getComputedStyle(right).gridColumn).toBe('main / end')
    expect(getComputedStyle(center).getPropertyValue('content-visibility')).toBe('hidden')
    panel.dataset.sidebarRightPanel = 'push'
    frame.removeAttribute('data-rightbar-fullscreen')
    expect(extension()).toBe(expandedDock)
    expect(getComputedStyle(right).gridColumn).toBe('extension / end')
    expect(getComputedStyle(center).getPropertyValue('content-visibility')).not.toBe('hidden')
    expect(center.querySelector('textarea')).toBe(editor)
    expect(editor.value).toBe('Unsaved draft')
  } finally {
    frame.remove()
    style.remove()
    delete document.body.dataset.dshDesktopUi
    delete document.body.dataset.dshWorkspaceNavDensity
    delete document.body.dataset.dshWorkspaceScene
  }
})

it('keeps the Work right sidebar inside the card row so its top controls stay visible', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    style.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
    document.documentElement.dataset.platform = 'darwin'
    document.body.dataset.dshWorkspaceScene = 'chat'
    frame.innerHTML = `
      <div class="dshModes">
        <section id="dsh-panel-work">
          <div class="pI_x6G_centerCol"></div>
          <div class="pI_x6G_handle" data-side="rightbar"></div>
          <aside data-rightbar-col>
            <div data-sidebar-right-session="draft">
              <div data-sidebar-right-session="draft" data-sidebar-right-panel="push" data-sidebar-right-open>
                <button data-sidebar-right-toggle>Collapse</button>
              </div>
            </div>
          </aside>
        </section>
      </div>`
    const right = frame.querySelector('[data-rightbar-col]')
    const handle = frame.querySelector('[data-side=rightbar]')
    expect(getComputedStyle(right).marginBlockStart).toBe('0px')
    expect(getComputedStyle(handle).top).toBe('0px')
  } finally {
    frame.remove()
    style.remove()
    delete document.documentElement.dataset.platform
    delete document.body.dataset.dshWorkspaceScene
  }
})

it('anchors the left-aligned mode switch to the active conversation card independently of either sidebar', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    sheet.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
    document.body.dataset.dshWorkspaceScene = 'chat'
    frame.className = 'pI_x6G_frame'
    frame.innerHTML = `
      <aside data-slot="sidebar"></aside>
      <div class="dshModes">
        <section id="dsh-panel-work"><div class="pI_x6G_centerCol"></div><aside data-rightbar-col></aside></section>
        <section id="dsh-panel-chat" hidden></section>
        <div class="dshWorkspaceModePicker"><button>Chat</button></div>
      </div>`
    const picker = frame.querySelector('.dshWorkspaceModePicker')
    const work = frame.querySelector('#dsh-panel-work'), chat = frame.querySelector('#dsh-panel-chat')
    const center = work.querySelector('.pI_x6G_centerCol')
    const corner = center.appendChild(document.createElement('div'))
    corner.dataset.conversationHeaderCorner = ''
    const expand = corner.appendChild(document.createElement('button'))
    expand.dataset.sidebarRightExpand = ''
    expect(getComputedStyle(expand).position).toBe('static')
    expect(getComputedStyle(expand).zIndex).toBe('auto')
    expect(getComputedStyle(corner).minInlineSize).toBe('28px')
    expand.remove()
    expect(getComputedStyle(corner).minInlineSize).not.toBe('28px')
    // jsdom drops physical inset anchor() values. Check those three declarations
    // in the rule that matches the control, then exercise the CSS cascade below.
    const pins = {}
    postcss.parse(sheet.textContent).walkRules(rule => {
      if (rule.selector !== '.dshModes > .dshWorkspaceModePicker') return
      rule.walkDecls(/^(top|left|right)$/u, ({ prop, value }) => { pins[prop] = value })
    })
    expect(pins).toEqual({ top: 'calc(anchor(top) + 5px)', left: 'anchor(left)', right: 'anchor(right)' })
    const anchorName = element => getComputedStyle(element).getPropertyValue('anchor-name')
    const activeAnchor = () => getComputedStyle(picker).getPropertyValue('position-anchor')
    expect(activeAnchor()).toBe('--dsh-mode-card')
    for (const compact of [false, true]) {
      document.body.dataset.dshWorkspaceNavDensity = compact ? 'compact' : 'expanded'
      for (const collapsedDock of [false, true]) {
        frame.toggleAttribute('data-rightbar-collapsed', collapsedDock)
        expect(anchorName(center)).toBe(activeAnchor())
        expect(anchorName(work.querySelector('[data-rightbar-col]'))).not.toBe(activeAnchor())
        expect(anchorName(frame.querySelector('[data-slot=sidebar]'))).not.toBe(activeAnchor())
        expect(anchorName(chat)).not.toBe(activeAnchor())
        expect(getComputedStyle(picker).alignItems).toBe('center')
        expect(getComputedStyle(picker).justifyContent).toBe('center')
        expect(getComputedStyle(picker).display).toBe('flex')
      }
    }
    frame.setAttribute('data-rightbar-fullscreen', '')
    expect(getComputedStyle(picker).display).toBe('none')
    work.hidden = true
    chat.hidden = false
    expect(anchorName(chat)).toBe(activeAnchor())
    expect(anchorName(center)).not.toBe(activeAnchor())
    expect(getComputedStyle(picker).display).toBe('flex')
  } finally {
    frame.remove()
    sheet.remove()
    delete document.body.dataset.dshWorkspaceNavDensity
    delete document.body.dataset.dshWorkspaceScene
  }
})

it('aligns the Work header across the conversation with the title on the left', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    style.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
    document.body.dataset.dshWorkspaceScene = 'chat'
    frame.innerHTML = `
      <section id="dsh-panel-work"><header class="wSkVaW_header"></header></section>
      <section id="dsh-panel-chat"><header class="wSkVaW_header"></header></section>`
    frame.innerHTML = `
      <section id="dsh-panel-work"><header class="wSkVaW_header"><div class="wSkVaW_crumbs"></div><div class="wSkVaW_tabs"></div></header></section>
      <section id="dsh-panel-chat"><header class="wSkVaW_header"></header></section>`
    const work = getComputedStyle(frame.querySelector('#dsh-panel-work header'))
    const chat = getComputedStyle(frame.querySelector('#dsh-panel-chat header'))
    expect(work.maxInlineSize).toBe('none')
    expect(work.marginInline).toBe('0px')
    expect(work.paddingInline).toBe('20px 28px')
    expect(getComputedStyle(frame.querySelector('#dsh-panel-work .wSkVaW_crumbs')).marginInlineStart).toBe('-8px')
    expect(getComputedStyle(frame.querySelector('#dsh-panel-work .wSkVaW_tabs')).display).toBe('none')
    expect(getComputedStyle(frame.querySelector('#dsh-panel-chat .wSkVaW_header')).paddingLeft).not.toBe('0px')
    expect(chat.paddingInline).toBe('')
  } finally {
    frame.remove()
    style.remove()
    delete document.body.dataset.dshWorkspaceScene
  }
})

it('aligns the Work trajectory view with the centered header and tabs width', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    style.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
    document.body.dataset.dshWorkspaceScene = 'chat'
    frame.innerHTML = `
      <section id="dsh-panel-work">
        <div class="wSkVaW_viewArea" data-dsh-conversation-view="trajectory">
          <div data-slot="conversation.view">
            <div data-plugin="@deepseek-ai/dsh-client-ui-trajectory" data-slot-item>
              <div class="qBU-ya_root" data-conversation-composer-overlay></div>
            </div>
          </div>
        </div>
      </section>
      <section id="dsh-panel-chat"><div data-conversation-composer-overlay></div></section>`
    const view = getComputedStyle(frame.querySelector('#dsh-panel-work [data-conversation-composer-overlay]'))
    const chat = getComputedStyle(frame.querySelector('#dsh-panel-chat [data-conversation-composer-overlay]'))
    expect(view.maxInlineSize).toBe('clamp(680px, calc(100% * .64), 880px)')
    expect(view.marginInline).toBe('auto')
    expect(view.boxSizing).toBe('border-box')
    expect(chat.maxInlineSize).toBe('none')
  } finally {
    frame.remove()
    style.remove()
    delete document.body.dataset.dshWorkspaceScene
  }
})

it('insets question headings and their controls without changing the aligned Work header', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    const source = await readFile('node_modules/@deepseek-ai/dsh-client-ui-user-questions/lib/client.js', 'utf8')
    const questionCss = source.match(/`(\.Mbwy4a_[\s\S]*?)`/)?.[1] ?? ''
    const desktopCss = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
    style.textContent = questionCss + desktopCss
    frame.innerHTML = `
      <section id="dsh-panel-work">
        <header class="wSkVaW_header">Conversation</header>
        <div data-question-key="failed-image-question"><section class="Mbwy4a_card">
          <header class="Mbwy4a_header"><div class="Mbwy4a_headingBlock">
            <div class="Mbwy4a_eyebrow">生图方式</div>
            <h2 class="Mbwy4a_title">猫咪图片想怎么生成？</h2>
          </div><div class="Mbwy4a_headerActions">
            <button class="Mbwy4a_waitButton">慢慢想</button>
            <button class="Mbwy4a_iconButton" aria-label="折叠"><svg></svg></button>
            <button class="Mbwy4a_iconButton" aria-label="关闭"><svg></svg></button>
          </div></header>
        </section></div>
      </section>`
    document.body.dataset.dshWorkspaceScene = 'chat'
    const question = getComputedStyle(frame.querySelector('[data-question-key] header'))
    expect(question.paddingLeft).toBe('20px')
    expect(question.paddingRight).toBe('20px')
    expect(question.paddingTop).toBe('16px')
    expect(question.marginInline).not.toBe('auto')
    expect(question.maxInlineSize).not.toContain('clamp')
    expect(getComputedStyle(frame.querySelector('.Mbwy4a_headerActions')).gap).toBe('8px')
    expect(getComputedStyle(frame.querySelector('.Mbwy4a_waitButton')).width).not.toBe('28px')
    for (const button of frame.querySelectorAll('[data-question-key] button[aria-label]')) {
      expect(getComputedStyle(button).width).toBe('28px')
      expect(getComputedStyle(button).height).toBe('28px')
      expect(getComputedStyle(button.firstElementChild).width).toBe('16px')
    }
    expect(getComputedStyle(frame.querySelector('[aria-label="关闭"]')).borderRadius).toBe('50%')
    expect(getComputedStyle(frame.querySelector('.wSkVaW_header')).paddingInline).toBe('20px 28px')
  } finally {
    frame.remove()
    style.remove()
    delete document.body.dataset.dshWorkspaceScene
  }
})

it('centers the blank Work composer using the scroll container without stretching the composer seat', async () => {
  const style = document.createElement('style')
  style.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
  document.head.append(style)
  document.body.dataset.dshWorkspaceScene = 'chat'
  document.body.innerHTML = `
    <section id="dsh-panel-work">
      <div data-phase="hero" data-content-phase="hero">
        <div class="wSkVaW_scrollBody" data-conversation-scroll>
          <div class="wSkVaW_composerSeat" data-composer-seat>
            <div data-slot="conversation.composer">
              <div class="wSkVaW_composerHero"><div class="pXSMma_root"></div></div>
            </div>
          </div>
        </div>
      </div>
    </section>`
  try {
    const scroll = document.querySelector('[data-conversation-scroll]')
    expect(getComputedStyle(scroll).justifyContent).toBe('safe center')
    for (const element of scroll.querySelectorAll('div')) {
      expect(getComputedStyle(element).flexGrow).not.toBe('1')
    }
    scroll.parentElement.dataset.contentPhase = 'active'
    expect(getComputedStyle(scroll).justifyContent).not.toBe('safe center')
  } finally {
    style.remove()
    delete document.body.dataset.dshWorkspaceScene
  }
})

const row = { id: 'session-one', title: 'First conversation', displayTitle: 'First conversation', retainedBy: { mainView: 1 }, updatedAt: 1000 }

it('routes suggested text through native admission without replacing a draft, attachment or pending submission', () => {
  const state = { phase: 'plain', draft: '', attachmentIds: [], occurrences: [] }
  const input = { state: store(state), focus: vi.fn(), setDraft: vi.fn(), submit: vi.fn() }
  const scope = {}
  const services = { sessions: { list: store({ byId: { one: row } }), scope: () => scope }, getInput: value => value === scope ? input : undefined }
  expect(submitSuggestion(services, 'Explain this workspace')).toBeUndefined()
  expect(input.setDraft).toHaveBeenCalledWith('Explain this workspace')
  expect(input.submit).toHaveBeenCalledOnce()
  for (const change of [{ draft: 'mine' }, { draft: '', attachmentIds: ['file'] }, { phase: 'submitting', attachmentIds: [] }]) {
    Object.assign(state, change)
    expect(submitSuggestion(services, 'replace it')).toBe('workDraft')
  }
  expect(input.setDraft).toHaveBeenCalledTimes(1)
  expect(input.focus).toHaveBeenCalledTimes(3)
})

it('uses native workspace selection to prepare a suggestion before the first session exists', () => {
  const workspace = { startSession: vi.fn() }
  const services = { workspace, sessions: { list: store({ byId: {} }) }, workspaces: store({ items: [] }) }
  expect(submitSuggestion(services, 'Hello')).toBe('workSelectFolder')
  services.workspaces = store({ items: [{ id: 'known' }] })
  submitSuggestion(services, 'Hello')
  expect(workspace.startSession).toHaveBeenCalledWith(undefined, { prompt: 'Hello' })
})

it('uses catalog membership, native visibility and archive state to choose recent chats', () => {
  const byId = { main: { ...row, id: 'main' }, new: { ...row, id: 'new', updatedAt: 5000 }, blank: { ...row, blank: true },
    child: { ...row, origin: 'subagent' }, hidden: { ...row, id: 'hidden' }, archived: { ...row, id: 'archived' }, retainedOnly: row }
  const ids = ['main', 'new', 'blank', 'child', 'hidden', 'archived', 'stale']
  expect(recentRows({ byId, ids }, ['archived'], id => id !== 'hidden').map(item => item.id)).toEqual(['new', 'main'])
})

it('exports durable human-visible messages including earlier pages, omitting injected instructions and reasoning', async () => {
  const message = (seq, type, data) => ({ type: 'event', event: { seq, time: seq, type, data } })
  const content = [{ type: 'text', text: 'Answer' }, { type: 'reasoning', text: 'Private' }]
  let window = { hasMore: true, entries: [message(11, 'assistant/message', { message: { role: 'assistant', content } })] }
  const binding = { session: { getSnapshot: () => ({ openState: 'open' }), async loadOlder() {
    window = { hasMore: false, entries: [
      message(1, 'user/message', { role: 'user', content, source: { kind: 'plugin' } }),
      message(2, 'user/message', { role: 'user', content: [{ type: 'text', text: 'Question' }], source: { kind: 'user' } }),
      ...window.entries
    ] }
  } }, eventSource: { getSnapshot: () => window } }
  const sessions = { using: async (_id, _options, task) => task({ ready: Promise.resolve(binding) }) }
  const result = await readTranscript(sessions, row, new AbortController().signal)
  expect(result.messages).toEqual([{ role: 'user', text: 'Question', time: 2 }, { role: 'assistant', text: 'Answer', time: 11 }])
  window = { hasMore: true, entries: [] }
  binding.session.loadOlder = async () => {}
  await expect(readTranscript(sessions, row, new AbortController().signal)).rejects.toThrow('earlier messages')
})

let root
afterEach(async () => {
  if (root) await act(async () => root.unmount())
  root = null
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('keeps Work on the conversation view while the drawer renders trajectory and restores the same draft', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const source = await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const Views = runInNewContext(`${shippedFixture(source).declarations('DefaultConversationViews')}\nDefaultConversationViews`, {
    react: React, react_jsx_runtime: jsx, react_dom: { createPortal }, window, document, HTMLElement, Element, Event, CustomEvent, KeyboardEvent
  })
  const style = document.createElement('style')
  style.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
  document.head.append(style)
  document.body.dataset.dshWorkspaceScene = 'chat'
  const host = document.body.appendChild(document.createElement('section'))
  host.id = 'dsh-panel-work'
  root = createRoot(host)
  const tabs = [{ id: 'chat' }, { id: 'trajectory' }]
  const props = {
    sessionId: 'session-1',
    t: (key, params = {}) => key === 'context.aria' ? `上下文已用 ${params.percent}` : key,
    useProjection: key => key === 'contextPressure'
      ? { projectedTokens: 34000, contextWindow: 1000000 }
      : key === 'contextBreakdown' ? { systemTokens: 1800, toolsTokens: 20900, messageTokens: 3900 } : undefined,
    useSessions: select => select({ byId: { 'session-1': { cwd: '/Users/tester/project' } } }),
    useWorkspaces: select => select({ items: [] }),
    useConversationViews: select => select(tabs),
    useInspectCall: select => select(undefined),
    useInspectRequest: select => select(undefined),
    useSession: select => select({ blank: false }),
    useConversation: select => select({}),
    inputActions: { persistDraft() {} },
    actions: {},
    bindDraftPersistence: () => () => {},
    renderSlot: (_name, _owner, { only }) => only
  }
  const render = selected => act(async () => root.render(
    jsx.jsxs('div', { 'data-conversation-scroll': '', children: [
      jsx.jsx('div', { 'data-slot': 'conversation.session', children:
        jsx.jsx(Views, { ...props, useStore: select => select({ view: selected }) }) }),
      jsx.jsx('div', { 'data-composer-seat': '', children: jsx.jsx('textarea', {}) })
    ] })
  ))
  try {
    await render('chat')
    const composer = host.querySelector('[data-composer-seat]')
    const editor = composer.querySelector('textarea')
    editor.value = 'Unsaved draft'
    expect(getComputedStyle(composer).display).not.toBe('none')

    await render('trajectory')
    expect(host.querySelector('[data-dsh-conversation-view]').textContent).toBe('chat')
    expect(getComputedStyle(composer).display).not.toBe('none')
    expect(document.querySelector('[data-dsh-work-context-drawer-dialog]')).toBeNull()

    await act(async () => {
      document.body.setAttribute('data-dsh-work-context-drawer', '')
      window.dispatchEvent(new CustomEvent('dsh-work-context-drawer-change', { detail: { open: true } }))
    })
    const dialog = document.querySelector('[data-dsh-work-context-drawer-dialog]')
    expect(dialog).not.toBeNull()
    expect(dialog.textContent).toContain('trajectory')
    expect(dialog.textContent).toContain('上下文已用 3%')
    expect(dialog.textContent).toContain('project')
    expect(getComputedStyle(composer).display).not.toBe('none')

    await act(async () => dialog.querySelector('button').click())
    expect(document.querySelector('[data-dsh-work-context-drawer-dialog]')).toBeNull()
    expect(document.body.hasAttribute('data-dsh-work-context-drawer')).toBe(false)

    await render('chat')
    expect(getComputedStyle(composer).display).not.toBe('none')
    expect(host.querySelector('textarea')).toBe(editor)
    expect(editor.value).toBe('Unsaved draft')
  } finally {
    document.body.removeAttribute('data-dsh-work-context-drawer')
    style.remove()
    delete document.body.dataset.dshWorkspaceScene
  }
})

it('uses catalog routes and efforts, retains failed selections, and dismisses the Work picker from the keyboard', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('CSS', { escape: value => value })
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  const routes = [
    { id: 'first', name: 'First provider', models: [
      { id: 'shared', name: 'First model' }, { id: 'extra-a', name: 'Model A' },
      { id: 'extra-b', name: 'Model B' }, { id: 'extra-c', name: 'Model C' }
    ] },
    { id: 'second', name: 'Second provider', models: [{ id: 'shared', name: 'Second model', reasoning: { defaultEffort: 'medium' } }] }
  ]
  const current = { provider: 'first', model: 'shared' }
  const reload = vi.fn()
  const select = vi.fn()
    .mockResolvedValueOnce({ ok: false, error: { code: 'unavailable', message: 'Try again' } })
    .mockResolvedValue({ ok: true })
  const props = {
    groups: routes.map(provider => ({ ...provider, provider })), current, disabled: false, busy: false,
    label: 'Select model, current First model with a long route name', title: 'Model selection', caption: 'First model',
    providersLabel: 'Providers', enterpriseModelsLabel: 'Enterprise models', effortLabel: 'Reasoning',
    searchActionLabel: 'Search', closeSearchLabel: 'Close search', searchLabel: 'Search models', emptyLabel: 'No matches',
    efforts: [{ effort: 'low', label: 'Low' }, { effort: 'high', label: 'High' }], currentEffort: 'low',
    retryLabel: 'Retry', reload, select, formatError: error => error.message
  }
  const render = (extra = {}) => act(async () => root.render(React.createElement(WorkModelPicker, { ...props, ...extra })))
  const button = name => [...document.querySelectorAll('[role=dialog] button')].find(item => item.textContent === name)
  const model = name => document.querySelector(`[role=radio][aria-label="${name}"]`)
  const click = target => act(async () => target.click())
  await render()
  const trigger = host.querySelector('button')
  expect(trigger.getAttribute('aria-label')).toBe(props.label)
  await click(trigger)
  expect(reload).toHaveBeenCalledOnce()
  const picker = document.querySelector('[role=dialog]')
  expect(picker.getAttribute('aria-label')).toBe('Model selection')
  expect(picker.textContent).not.toContain(props.label)
  expect(picker.querySelector('input')).toBeNull()
  expect(model('First provider First model').getAttribute('aria-checked')).toBe('true')
  expect(model('First provider First model').parentElement.querySelector('.dshModelPickerRadio').getAttribute('aria-hidden')).toBe('true')
  expect(model('Second provider Second model')).toBeNull()
  await click(button('Search'))
  const search = picker.querySelector('input[aria-label="Search models"]')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, 'Second')
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(model('First provider First model')).toBeNull()
  expect(model('Second provider Second model')).not.toBeNull()
  await click(picker.querySelector('[aria-label="Close search"]'))
  const providerMark = document.querySelector('[role=tablist] [aria-label="Second provider"]')
  expect(providerMark.textContent).toBe('')
  expect(providerMark.querySelector('img').getAttribute('src')).toContain('/generic.svg')
  await click(providerMark)
  expect(providerMark.getAttribute('aria-selected')).toBe('true')
  expect(model('Second provider Second model').getAttribute('aria-checked')).toBe('false')
  await click(model('Second provider Second model'))
  expect(select).toHaveBeenLastCalledWith({ provider: 'second', model: 'shared', reasoningEffort: 'medium' })
  expect(document.querySelector('[role=alert]').textContent).toBe('Try again')
  await click(model('Second provider Second model'))
  expect(document.querySelector('[role=dialog]')).toBeNull()
  await click(trigger)
  await click(picker.ownerDocument.querySelector('[aria-label="Reasoning：Low"]'))
  const slider = document.querySelector('[role=dialog][aria-label=Reasoning] input[type=range]')
  expect(slider.max).toBe('1')
  await act(async () => {
    slider.focus()
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
  })
  expect(select).toHaveBeenLastCalledWith({ ...current, reasoningEffort: 'high' })
  await click(trigger)
  const dialog = document.querySelector('[role=dialog]')
  await act(async () => dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(document.querySelector('[role=dialog]')).toBeNull()
  await click(trigger)
  expect(document.querySelector('[role=dialog]')).not.toBeNull()
  await act(async () => window.dispatchEvent(new Event('luokui:close-transient-overlays')))
  expect(document.querySelector('[role=dialog]')).toBeNull()
  await click(trigger)
  await act(async () => window.dispatchEvent(new Event('blur')))
  expect(document.querySelector('[role=dialog]')).toBeNull()
  await render({ disabled: true })
  expect(trigger.disabled).toBe(true)
})

it('groups one enterprise tenant by the advertised providers, keeping transport routes and model slashes intact', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('CSS', { escape: value => value })
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  const provider = { id: 'bisheng-enterprise', name: '默认租户' }
  const selectedName = 'ChatGPT / la/auto/gpt-6.1-terra'
  const select = vi.fn().mockResolvedValue({ ok: true })
  await act(async () => root.render(React.createElement(WorkModelPicker, {
    groups: [{ ...provider, provider, models: [
      { id: 'gpt-route', name: selectedName },
      { id: 'deepseek-route', name: 'DeepSeek / deepseek/v3' },
      { id: 'routed-model', name: 'openrouter/vendor/model' }
    ] }],
    current: { provider: provider.id, model: 'gpt-route' },
    disabled: false, busy: false, label: `Select model, current ${selectedName}`, title: 'Model selection', caption: `${selectedName} · High`,
    providersLabel: 'Providers', enterpriseModelsLabel: 'Enterprise models', effortLabel: 'Reasoning',
    searchActionLabel: 'Search', closeSearchLabel: 'Close search', searchLabel: 'Search models',
    emptyLabel: 'No matches', efforts: [], retryLabel: 'Retry', reload() {}, select
  })))
  const trigger = host.querySelector('button')
  expect(trigger.textContent).toBe('la/auto/gpt-6.1-terra · High')
  await act(async () => trigger.click())
  const providers = [...document.querySelectorAll('[role=tablist][aria-label=Providers] button')]
  expect(providers.map(button => button.getAttribute('aria-label'))).toEqual(['ChatGPT', 'DeepSeek', 'Enterprise models'])
  const chatGptMark = providers.find(button => button.getAttribute('aria-label') === 'ChatGPT')
  const chatGptModel = document.querySelector('[role=radio][aria-label="ChatGPT la/auto/gpt-6.1-terra"]')
  expect(chatGptModel.getAttribute('aria-checked')).toBe('true')
  expect(chatGptMark.querySelector('img').getAttribute('src')).toBe('/desktop-workspace/composer-panel/models/openai.svg')
  expect(chatGptModel.parentElement.querySelector('img').getAttribute('src')).toBe('/desktop-workspace/composer-panel/models/openai.svg')
  await act(async () => providers.find(button => button.getAttribute('aria-label') === 'Enterprise models').click())
  expect(document.querySelector('[role=radio][aria-label="Enterprise models openrouter/vendor/model"]')).not.toBeNull()
  const deepseekMark = providers.find(button => button.getAttribute('aria-label') === 'DeepSeek')
  expect(deepseekMark.querySelector('img').getAttribute('src')).toContain('/deepseek.svg')
  await act(async () => deepseekMark.click())
  const deepseek = document.querySelector('[role=radio][aria-label="DeepSeek deepseek/v3"]')
  await act(async () => deepseek.click())
  expect(select).toHaveBeenCalledExactlyOnceWith({ provider: provider.id, model: 'deepseek-route', reasoningEffort: undefined })
})

it('passes turn elapsed time to the running-status slot while announcing the running state only once', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // Measure the component's interval without counting timers scheduled by the renderer.
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date('2026-11-27T12:00:00Z'))
  const source = await readFile('node_modules/@deepseek-ai/dsh-client-ui-chat/lib/client.js', 'utf8')
  const RunningStatus = runInNewContext(`${shippedFixture(source).declarations('RunningStatus')}\nRunningStatus`, {
    react: React,
    react_jsx_runtime: jsx,
    Date,
    setInterval,
    clearInterval,
    _deepseek_ai_dsh_client_ui_primitives_client: { TextShimmer: ({ children }) => children }
  })
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  const render = time => act(async () => root.render(React.createElement(RunningStatus, {
    startTime: time,
    renderSlot: (_name, _props, { fallback }) => fallback,
    t: (key, vars) => key === 'duration.secondUnit' ? ' s' : vars?.duration ? vars.duration : key
  })))
  await render(undefined)
  expect(host.textContent).toBe('chat.deepDivingchat.deepDiving')
  await render(Date.now() - 2000)
  expect(host.textContent).toContain('2 s')
  await act(async () => vi.advanceTimersByTime(1000))
  expect(host.textContent).toContain('3 s')
  expect(host.querySelectorAll('[role=status]')).toHaveLength(1)
  await act(async () => root.render(null))
  expect(vi.getTimerCount()).toBe(0)
})

it('retains projected tasks for the collapse transition and hides them from assistive technology', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const source = await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const Icon = ({ state }) => React.createElement('span', { 'data-state': state })
  const TodoDock = runInNewContext(`${shippedFixture(source).declarations('TodoDock')}\nTodoDock`, {
    react: React,
    react_jsx_runtime: jsx,
    _deepseek_ai_dsh_client_ui_primitives_client: {
      StateDot: Icon, IconChecklistOutlineRegular: Icon,
      IconChevronDownOutlineRegular: Icon, IconChevronUpOutlineRegular: Icon
    }
  })
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  const render = todos => act(async () => root.render(React.createElement(TodoDock, {
    useProjection(key) {
      expect(key).toBe('todos')
      return todos
    },
    t: key => key
  })))
  await render([{ content: 'First step', status: 'in_progress' }])
  const toggle = host.querySelector('button')
  const list = document.getElementById(toggle.getAttribute('aria-controls'))
  const disclosure = list.parentElement
  expect(disclosure.hidden).toBe(true)
  expect(disclosure.getAttribute('aria-hidden')).toBe('true')
  await act(async () => toggle.click())
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(disclosure.hidden).toBe(false)
  expect(list.querySelector('li').dataset.status).toBe('in_progress')
  await render([{ content: 'First step', status: 'completed' }])
  expect(list.querySelector('li').dataset.status).toBe('completed')
  await act(async () => toggle.click())
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(disclosure.hidden).toBe(true)
  expect(disclosure.getAttribute('aria-hidden')).toBe('true')
  expect(list.isConnected).toBe(true)
  await render([])
  expect(list.isConnected).toBe(false)
})

it('docks history by available width, restores the chosen dock state, and navigates from the narrow drawer', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let resize
  vi.stubGlobal('ResizeObserver', class { constructor(fn) { resize = fn } observe() {} disconnect() {} })
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  const host = document.createElement('section')
  const toolbar = document.createElement('span')
  toolbar.dataset.workspaceRightSidebarSlot = ''
  document.body.append(host, toolbar)
  let width = 900
  Object.defineProperty(host, 'clientWidth', { get: () => width })
  const workspace = { openSession: vi.fn(), startSession: vi.fn(), readStatus: store([]) }
  const services = { sessions: { list: store({ ids: [row.id], byId: { [row.id]: row }, phase: 'ready' }) }, workspace,
    workspaces: { state: { items: [], archivedSessionIds: [] }, getSnapshot() { return this.state }, subscribe() { return () => {} } } }
  root = createRoot(host)
  await act(async () => root.render(React.createElement(WorkHistory, {
    React, createPortal, Menu: props => props.anchor, t: key => key, rightbarWidth: 0, services
  })))
  const toggle = toolbar.querySelector('button')
  const glyph = toggle.querySelector('svg use')
  expect(glyph.getAttribute('href')).toBe('/desktop-workspace/sidebar-right.svg#sidebar-right')
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  await act(async () => host.querySelector('.dshWorkHistoryNew').click())
  expect(workspace.startSession).toHaveBeenCalledOnce()
  await act(async () => toggle.click())
  expect(host.querySelector('.dshWorkHistoryDock').hasAttribute('inert')).toBe(true)
  width = 650
  await act(async () => resize())
  expect(toggle.getAttribute('aria-haspopup')).toBe('dialog')
  await act(async () => toggle.click())
  expect(host.querySelector('dialog').open).toBe(true)
  expect(host.querySelector('dialog').contains(toggle)).toBe(true)
  expect(toggle.querySelector('svg use')).toBe(glyph)
  expect(document.querySelectorAll('[data-chat-history-toggle]')).toHaveLength(1)
  expect(document.activeElement).toBe(toggle)
  await act(async () => toggle.click())
  expect(host.querySelector('dialog')).toBeNull()
  expect(toolbar.contains(toggle)).toBe(true)
  expect(document.activeElement).toBe(toggle)
  await act(async () => toggle.click())
  await act(async () => host.querySelector('dialog').dispatchEvent(new Event('cancel', { cancelable: true })))
  expect(toolbar.contains(toggle)).toBe(true)
  expect(document.activeElement).toBe(toggle)
  await act(async () => toggle.click())
  await act(async () => host.querySelector('dialog .dshWorkHistoryTitle').click())
  expect(workspace.openSession).toHaveBeenCalledWith(row.id)
  expect(host.querySelector('dialog')).toBeNull()
  width = 1100
  await act(async () => resize())
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
})

async function speechFixture() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const synth = { cancel: vi.fn(), speak: vi.fn() }
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(text) { this.text = text } })
  const entries = ['earlier', 'current'].map(id => ({ event: { type: 'assistant/message', data: { message: {
    id, content: [{ type: 'reasoning', text: 'Hidden analysis' }, { type: 'text', text: id }]
  } } } }))
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const services = { sessions: { binding: () => ({ eventSource: store({ entries }) }) } }
  const render = sessionId => act(async () => root.render(entries.map(({ event }) => {
    const messageId = event.data.message.id
    return React.createElement(WorkSpeech, { key: messageId, React, sessionId, messageId, services, t: key => key })
  })))
  await render(row.id)
  const [earlier, current] = host.querySelectorAll('button')
  const click = button => act(async () => button.click())
  const playing = () => [...host.querySelectorAll('button[aria-pressed=true]')]
  const failed = () => Boolean(host.querySelector('[role=alert]'))
  return { synth, render, click, earlier, current, playing, failed }
}

it('reads only the chosen finalized response and cancels the owned utterance on navigation', async () => {
  const { synth, click, current, playing } = await speechFixture()
  await click(current)
  expect(synth.speak).toHaveBeenCalledWith(expect.objectContaining({ text: 'current' }))
  expect(playing()).toEqual([current])
  await act(async () => root.unmount())
  root = null
  expect(synth.cancel).toHaveBeenCalledTimes(2)
})

it('retires the previous response immediately even if cancel never emits an event', async () => {
  const { synth, click, earlier, current, playing, failed } = await speechFixture()
  await click(earlier)
  const { onend, onerror } = synth.speak.mock.calls[0][0]
  await click(current)
  expect(playing()).toEqual([current])
  await act(async () => { onend(); onerror({ error: 'synthesis-failed' }) })
  expect(playing()).toEqual([current])
  expect(failed()).toBe(false)
})

it('ignores stale playback errors on replay and clears active and failed states across sessions', async () => {
  const { synth, render, click, earlier, current, playing, failed } = await speechFixture()
  await click(current)
  const { onerror } = synth.speak.mock.calls[0][0]
  await click(current)
  await click(current)
  await act(async () => onerror({ error: 'synthesis-failed' }))
  expect(failed()).toBe(false)
  expect(playing()).toEqual([current])
  await act(async () => synth.speak.mock.calls[1][0].onerror({ error: 'synthesis-failed' }))
  expect(failed()).toBe(true)
  await click(earlier)
  await render('another-session')
  expect(failed()).toBe(false)
  expect(playing()).toEqual([])
})

it('releases failed speech after a synchronous engine exception so it can be retried', async () => {
  const { synth, click, current, playing, failed } = await speechFixture()
  synth.speak.mockImplementationOnce(() => { throw new Error('Voice unavailable') })
  await click(current)
  expect(playing()).toEqual([])
  expect(failed()).toBe(true)
  await click(current)
  expect(failed()).toBe(false)
  expect(playing()).toEqual([current])
})

it('renames and marks the same host row and hands deletion to the existing confirmation flow', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  const h = React.createElement
  const host = document.createElement('section')
  Object.defineProperty(host, 'clientWidth', { value: 1100 })
  document.body.append(host)
  const rename = vi.fn(async () => ({ ok: true }))
  const setUnread = vi.fn()
  const deletion = { request: vi.fn() }
  const services = {
    sessions: { list: store({ phase: 'ready', ids: [row.id], byId: { [row.id]: row } }),
      using: async (id, options, task) => {
        expect(id).toBe(row.id)
        expect(options.signal).toBeInstanceOf(AbortSignal)
        return task({ binding: { session: { rename } } })
      } },
    workspace: { readStatus: { ...store([]), setUnread } }, deletion
  }
  function Menu({ anchor, open, items, onSelect }) {
    return h(React.Fragment, null, anchor, open && items.map(item => h('button', { key: item.id,
      type: 'button', 'data-action': item.id, onClick: () => onSelect(item.id) }, item.label)))
  }
  root = createRoot(host)
  await act(async () => root.render(h(WorkHistory, { React, createPortal, Menu, t: key => key, services })))
  async function select(id) {
    await act(async () => host.querySelector('.dshWorkHistoryMore').click())
    await act(async () => host.querySelector('[data-action="' + id + '"]').click())
  }
  await select('read')
  expect(setUnread).toHaveBeenCalledWith(row.id, true)
  await select('rename')
  const input = host.querySelector('form input')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'New title')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => host.querySelector('form').requestSubmit())
  expect(rename).toHaveBeenCalledWith('New title')
  await select('delete')
  expect(deletion.request).toHaveBeenCalledWith(row.id, row.title)
})
