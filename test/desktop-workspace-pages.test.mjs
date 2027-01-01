// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WorkspaceProvider } from '../packages/dtt-desktop-ui/workspace/host/context'
import { ModelStatusPanel } from '../packages/dtt-desktop-ui/workspace/host/model-status'
import { HarnessWorkspace } from '../packages/dtt-desktop-ui/workspace/app/harness/workspace'
import { RightSidebarButton } from '../packages/dtt-desktop-ui/workspace/components/workspace/right-sidebar-control'
import { ChatSidebar } from '../packages/dtt-desktop-ui/workspace/chat-sidebar'
import { ChatSearch, MultiAgentNavIcon } from '../packages/dtt-desktop-ui/workspace/chat-controls'
import { HeroAgents } from '../packages/dtt-desktop-ui/workspace/components/workspace/hero-agents'
import { WorkspacePages } from '../packages/dtt-desktop-ui/workspace/pages'
import TemplatesPage from '../packages/dtt-desktop-ui/workspace/app/templates/page'
import { PageBoundary } from '../packages/dtt-desktop-ui/workspace/host/page-boundary'
import { inertWhen } from '../packages/dtt-desktop-ui/workspace/host/inert'
import Links from '../packages/dtt-desktop-ui/workspace/host/link'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, container, host, navigate

beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  host = { locale: 'en', openCapability: vi.fn(), listTasks: vi.fn(), openTask: vi.fn() }
  navigate = vi.fn()
})

afterEach(async () => {
  await act(async () => root.unmount())
  expect(document.querySelector('.dshWorkspacePortal')).toBeNull()
  container.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function mount(component, props) {
  await act(async () => root.render(React.createElement(WorkspaceProvider, { path: '/chat', host, navigate },
    React.createElement(component, props))))
}

it.each([['zh-CN', '找不到此工作区页面', '打开对话'], ['en', 'Workspace page not found', 'Open chat']])(
  'recovers an unavailable workspace page into the conversation in %s', async (locale, heading, action) => {
    host.locale = locale
    await act(async () => root.render(React.createElement(WorkspacePages, { path: '/unavailable', host, navigate })))
    expect(container.querySelector('h1').textContent).toBe(heading)
    const link = container.querySelector('a')
    expect(link.textContent).toBe(action)
    expect(link.getAttribute('href')).toBe('/chat')
    await act(async () => link.click())
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/chat')
  })

it('keeps quick-search shortcut metadata and restores focus after closing the field', async () => {
  function Search() {
    const [expanded, setExpanded] = React.useState(false)
    const [query, setQuery] = React.useState('')
    return React.createElement(ChatSearch, {
      caption: 'Quick search', label: 'Search conversations', clearLabel: 'Clear',
      placeholder: 'Search…', triggerIcon: React.createElement('svg', { 'aria-hidden': true }),
      expanded, shortcut: 'Meta+K', query, maxLength: 64,
      inputRef: null, onOpen: () => setExpanded(true),
      onClose: () => { setExpanded(false); setQuery('') }, onChange: setQuery
    })
  }
  await mount(Search)
  // The collapsed state is an icon button; the caption only names it.
  const trigger = container.querySelector('button.dshChatSearchTrigger')
  expect(trigger.textContent).toBe('')
  expect(trigger.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
  expect(trigger.getAttribute('aria-label')).toBe('Search conversations')
  expect(trigger.getAttribute('title')).toBe('Quick search')
  expect(trigger.getAttribute('aria-keyshortcuts')).toBe('Meta+K')
  await act(async () => trigger.click())
  const input = container.querySelector('.dshChatSearchPill input')
  expect(document.activeElement).toBe(input)
  await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(document.activeElement).toBe(container.querySelector('button.dshChatSearchTrigger'))

  await act(async () => container.querySelector('button.dshChatSearchTrigger').click())
  const next = document.createElement('button')
  container.append(next)
  await act(async () => next.focus())
  expect(container.querySelector('.dshChatSearchPill')).toBeNull()
  expect(document.activeElement).toBe(next)
  next.remove()
})

it('omits AI activity from the shared workspace sidebar', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  await mount(ChatSidebar, { path: '/chat', host, navigate })
  const sidebar = container.querySelector('.dshWorkspaceChatSidebar')
  expect(sidebar.querySelector('a[href="/chat"]')).not.toBeNull()
  expect(sidebar.querySelector('a[href="/"]')).toBeNull()
  expect(sidebar.querySelector('a[href="/project-board"]')).toBeNull()
  expect(sidebar.querySelector('a[href="/ai-profile"]')).toBeNull()
})

it('renders the shared flat destination list when the chat scene receives one', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  const icon = () => null
  const items = [
    { key: 'chat', label: 'AI 对话', icon, href: '/chat' },
    { key: 'knowledge', label: '知识空间', icon, href: '/knowledge' }
  ]
  await mount(ChatSidebar, { path: '/chat', host, navigate, items, selected: 'knowledge' })
  const sidebar = container.querySelector('.dshWorkspaceChatSidebar')
  expect([...sidebar.querySelectorAll('nav')[0].querySelectorAll('a')].map(link => link.getAttribute('href'))).toEqual(['/chat', '/knowledge'])
  expect(sidebar.querySelector('a[href="/knowledge"]').getAttribute('aria-current')).toBe('page')
})

it('keeps workbench links in the Harness document', async () => {
  await mount(Links, { href: '/charts?chart=funnel-chart-card#chart-preview', children: 'Chart' })
  await act(async () => container.querySelector('a').click())
  expect(navigate).toHaveBeenLastCalledWith('/charts?chart=funnel-chart-card#chart-preview')
})

it('renders connection failures, retries with current model metadata and aborts stale requests', async () => {
  host.getModelStatus = vi.fn()
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce({ configured: true, model: 'local-model', providerLabel: 'test service' })
  await mount(ModelStatusPanel)
  expect(container.querySelector('[role=alert]').textContent).toBe('unavailable')
  await act(async () => container.querySelector('button').click())
  expect(host.getModelStatus.mock.calls[0][0].aborted).toBe(true)
  expect(container.querySelector('code').textContent).toBe('local-model')
  expect(container.textContent).toContain('Configured test service')
})

it('lists real tasks, opens the selected session and exposes a readable empty state after refresh', async () => {
  host.listTasks.mockResolvedValueOnce([{ id: 'task-1', title: 'Run regression checks', status: 'running' }]).mockResolvedValueOnce([])
  await mount(HarnessWorkspace)
  await act(async () => container.querySelector('li button').click())
  expect(host.openTask).toHaveBeenCalledWith('task-1')
  await act(async () => container.querySelector('button').click())
  expect(container.querySelector('[role=status]').textContent).toBe('No tasks yet.')
  expect(container.querySelector('li')).toBeNull()
})

it('keeps a failed lazy scene inside the page and offers recovery navigation', async () => {
  const expected = new Error('scene unavailable')
  const suppressExpected = event => { if (event.error === expected) event.preventDefault() }
  window.addEventListener('error', suppressExpected)
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  function BrokenPage() { throw expected }
  try {
    await mount(PageBoundary, {
      message: 'Scene unavailable', actionLabel: 'Back', onReturn: navigate,
      children: React.createElement(BrokenPage)
    })
    expect(container.querySelector('[role=alert]').textContent).toBe('Scene unavailable')
    await act(async () => container.querySelector('button').click())
    expect(navigate).toHaveBeenCalledOnce()
  } finally {
    window.removeEventListener('error', suppressExpected)
    log.mockRestore()
  }
})

it('applies and releases the real DOM inert boundary in React 18', async () => {
  const panel = disabled => React.createElement('aside', inertWhen(disabled), 'Tools')
  await act(async () => root.render(panel(true)))
  expect(container.querySelector('aside').getAttribute('inert')).toBe('')
  await act(async () => root.render(panel(false)))
  expect(container.querySelector('aside').hasAttribute('inert')).toBe(false)
})

it('omits the removed page previews from the template catalogue', async () => {
  await mount(TemplatesPage)
  for (const slug of ['multi-agent-chat', 'ai-chat', 'ai-image-generation', 'project-board']) {
    expect(container.querySelector(`a[href^="/${slug}"]`)).toBeNull()
  }
  expect(container.querySelector('a[href="/templates/dashboard"]')).not.toBeNull()
})

it('uses the AI conversation sidebar icon and keeps toolbar focus across drawer open and close', async () => {
  const ref = React.createRef()
  function Toggle() {
    const [open, setOpen] = React.useState(false)
    return React.createElement(RightSidebarButton, {
      ref, expanded: open, controls: 'inspector', label: open ? 'Close inspector' : 'Open inspector', onClick: () => setOpen(value => !value)
    })
  }
  await mount(Toggle)
  const button = ref.current
  expect(button).toBeInstanceOf(HTMLButtonElement)
  const icon = button.querySelector('svg')
  expect([icon.getAttribute('width'), icon.getAttribute('height')]).toEqual(['15', '15'])
  expect(icon.getAttribute('viewBox')).toBe('0 0 16 16')
  expect(icon.getAttribute('aria-hidden')).toBe('true')
  expect(button.getAttribute('aria-controls')).toBe('inspector')
  button.focus()
  for (const open of [true, false]) {
    await act(async () => button.click())
    expect(ref.current).toBe(button)
    expect(document.activeElement).toBe(button)
    expect(button.getAttribute('aria-expanded')).toBe(String(open))
    expect(button.getAttribute('aria-label')).toBe(open ? 'Close inspector' : 'Open inspector')
    expect(button.querySelector('svg use').getAttribute('href')).toBe('/desktop-workspace/sidebar-right.svg#sidebar-right')
  }
})

it('keeps the orange welcome character in the hero and pairs the demo Bot avatars in navigation', async () => {
  const avatar = await import('../packages/dtt-desktop-ui/workspace/components/application/agent-avatar/agent-avatar')
  const { INITIAL_AGENTS } = await import('../packages/dtt-desktop-ui/workspace/components/application/multi-agent-chat/data')
  const draw = vi.spyOn(avatar, 'AgentAvatar').mockImplementation(() => React.createElement('canvas'))
  await mount(HeroAgents)
  const orange = draw.mock.calls.map(([props]) => props).find(({ config }) => config.foldShape === 'pocket')
  expect(orange).toMatchObject({ size: 90, config: { hue: 25, eyes: 'thinking' } })
  draw.mockClear()

  await mount(MultiAgentNavIcon)
  expect(container.querySelectorAll('canvas')).toHaveLength(2)
  expect(container.querySelector('.dshWorkspaceMultiAgentIcon').closest('[aria-hidden="true"]')).not.toBeNull()
  const [primary, companion] = draw.mock.calls.map(([props]) => props)
  expect(primary.config).toBe(INITIAL_AGENTS[3].avatar)
  expect(primary.size).toBe(22)
  expect(primary.paused).not.toBe(true)
  expect(companion.config).toBe(INITIAL_AGENTS[2].avatar)
  expect(companion.size).toBe(13)
  expect(companion.paused).not.toBe(true)
})

it('draws the paired navigation avatars at their display resolution and stops animation when motion is reduced', async () => {
  vi.stubGlobal('devicePixelRatio', 2)
  const motion = new EventTarget()
  motion.matches = true
  vi.stubGlobal('matchMedia', () => motion)
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  const frame = vi.fn(() => 17)
  const cancel = vi.fn()
  vi.stubGlobal('requestAnimationFrame', frame)
  vi.stubGlobal('cancelAnimationFrame', cancel)
  const draw = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  await mount(MultiAgentNavIcon)
  const [primary, companion] = [...container.querySelectorAll('canvas')]
  expect([primary.style.width, primary.style.height, primary.width, primary.height]).toEqual(['22px', '22px', 44, 44])
  expect([companion.style.width, companion.style.height, companion.width, companion.height]).toEqual(['13px', '13px', 26, 26])
  expect(draw).toHaveBeenCalled()
  expect(frame).not.toHaveBeenCalled()
  motion.matches = false
  await act(async () => motion.dispatchEvent(new Event('change')))
  expect(frame).toHaveBeenCalledTimes(2)
  motion.matches = true
  await act(async () => motion.dispatchEvent(new Event('change')))
  expect(cancel).toHaveBeenCalledWith(17)
  frame.mock.calls[0][0](100)
  expect(frame).toHaveBeenCalledTimes(2)
})

it('keeps a transparent avatar grain tile when an offscreen canvas cannot allocate a 2D context', async () => {
  const { grainTile } = await import('../packages/dtt-desktop-ui/workspace/components/application/agent-avatar/avatar-grain')
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  try {
    const tile = grainTile()
    expect([tile.width, tile.height]).toEqual([192, 192])
    expect(grainTile()).toBe(tile)
    expect(context).toHaveBeenCalledOnce()
  } finally {
    context.mockRestore()
  }
})

it.each(['program', 'fragment shader'])('keeps the settings artwork visible when WebGL cannot create a %s', async missing => {
  const { PlanArtFlame } = await import('../packages/dtt-desktop-ui/workspace/components/application/settings/plan-art-flame')
  const program = {}, shader = {}
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, viewport: vi.fn(),
    createProgram: () => missing === 'program' ? null : program,
    createShader: type => type === 1 ? shader : null,
    shaderSource: vi.fn(), compileShader: vi.fn(), attachShader: vi.fn(), deleteShader: vi.fn(), deleteProgram: vi.fn()
  }
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(gl)
  try {
    await mount(PlanArtFlame)
    expect(container.querySelector('canvas')).toBeNull()
    expect(container.querySelector('[aria-hidden] > span')).not.toBeNull()
    if (missing === 'fragment shader') {
      expect(gl.deleteProgram).toHaveBeenCalledWith(program)
      expect(gl.deleteShader).toHaveBeenCalledWith(shader)
      expect(gl.attachShader).toHaveBeenCalledExactlyOnceWith(program, shader)
    }
  } finally {
    context.mockRestore()
  }
})

it('coalesces composer multiline checks and avoids toggling multiline attributes while already wrapped', async () => {
  const { ChatComposerLoader } = await import('../packages/dtt-desktop-ui/workspace/chat-controls')
  vi.useFakeTimers()
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  try {
    let inputHeight = 36
    let removedCount = 0
    function Harness({ running }) {
      return React.createElement('div', { 'data-composer-card': '' },
        React.createElement('div', { className: 'uV2eYG_promptRow' },
          React.createElement('div', { className: 'uV2eYG_input' }, 'hello')),
        React.createElement('div', { className: 'uV2eYG_row' },
          React.createElement(ChatComposerLoader, { running })))
    }
    if (!document.fonts) {
      Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() })
    }
    // The slot renders inside the composer toolbar, not inside promptRow, and
    // an omitted running flag must stay idle instead of enabling the loader.
    await mount(Harness, {})
    await act(async () => { vi.advanceTimersByTime(500) })
    // Inactive ComposerLoader unmounts its feGaussianBlur GPU filters and CSS animations after fade-out while preserving SVG geometry.
    expect(container.querySelector('.dshWorkComposerLoader svg')).not.toBeNull()
    expect(container.querySelectorAll('.dshWorkComposerLoader feGaussianBlur')).toHaveLength(0)

    const prompt = container.querySelector('.uV2eYG_promptRow')
    const input = container.querySelector('.uV2eYG_input')
    vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({
      lineHeight: '24px', paddingTop: '6px', paddingBottom: '6px', overflowY: 'visible'
    }))
    input.getBoundingClientRect = () => ({ height: inputHeight, width: 400, top: 0, bottom: inputHeight, left: 0, right: 400 })
    const origRemove = prompt.removeAttribute.bind(prompt)
    prompt.removeAttribute = name => {
      if (name === 'data-dsh-multiline') removedCount += 1
      return origRemove(name)
    }

    inputHeight = 60
    await act(async () => {
      input.textContent = 'first wrapped line\nsecond wrapped line'
      await Promise.resolve()
      vi.runAllTimers()
    })
    expect(prompt.hasAttribute('data-dsh-multiline')).toBe(true)
    removedCount = 0

    await act(async () => {
      input.textContent = 'first wrapped line\nsecond wrapped line with more text'
      await Promise.resolve()
      vi.runAllTimers()
    })
    expect(prompt.hasAttribute('data-dsh-multiline')).toBe(true)
    expect(removedCount).toBe(0)

    inputHeight = 36
    await act(async () => {
      input.textContent = 'short'
      await Promise.resolve()
      vi.runAllTimers()
    })
    expect(prompt.hasAttribute('data-dsh-multiline')).toBe(false)

    // Scene switch away from 'chat' clears multiline without poisoning cached single-line metrics.
    document.body.dataset.dshWorkspaceScene = 'workspace'
    await act(async () => {
      await Promise.resolve()
      vi.runAllTimers()
    })
    expect(prompt.hasAttribute('data-dsh-multiline')).toBe(false)
    document.body.dataset.dshWorkspaceScene = 'chat'
    await act(async () => {
      await Promise.resolve()
      vi.runAllTimers()
    })
    expect(prompt.hasAttribute('data-dsh-multiline')).toBe(false)
  } finally {
    delete document.body.dataset.dshWorkspaceScene
    vi.restoreAllMocks()
    vi.useRealTimers()
  }
})
