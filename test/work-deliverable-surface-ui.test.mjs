import { beforeAll, describe, expect, it, vi } from 'vitest'
import { loadDesktopClient } from './work-deliverable-client-harness.mjs'

let plugin

beforeAll(async () => {
  plugin = await loadDesktopClient()
})

function workNavigation(patch = {}) {
  return {
    connected: true,
    mode: 'work',
    workspacePath: '/chat',
    nativeWork: true,
    panelOpen: false,
    ...patch
  }
}

function sessionList(...rows) {
  return { byId: Object.fromEntries(rows.map(row => [row.id, row])) }
}

function liveSession(id = 'session-1', delegationDepth = 0) {
  return { id, header: { delegationDepth } }
}

describe('Work deliverable surface eligibility', () => {
  it('returns the only live main Work session on the native Work surface', () => {
    expect(plugin.selectWorkDeliverableSurfaceSession({
      navigation: workNavigation(),
      sessionList: sessionList(
        { id: 'other', retainedBy: { mainView: 0 } },
        { id: 'session-1', retainedBy: { mainView: 1 } }
      ),
      liveFor: id => id === 'session-1' ? liveSession() : undefined
    })).toBe('session-1')
  })

  it.each([
    ['Chat mode', { mode: 'chat' }],
    ['Bot route', { workspacePath: '/multi-agent-chat' }],
    ['native Work unavailable', { nativeWork: false }],
    ['a panel is open', { panelOpen: true }],
    ['a native workspace panel is active', { workspaceNative: true }],
    ['a remote page is open', { remotePageId: 'knowledge' }],
    ['a hosted app is open', { hostedApp: { slug: 'app' } }],
    ['the enterprise account is disconnected', { connected: false }]
  ])('rejects the surface when %s', (_label, patch) => {
    expect(plugin.selectWorkDeliverableSurfaceSession({
      navigation: workNavigation(patch),
      sessionList: sessionList({ id: 'session-1', retainedBy: { mainView: 1 } }),
      liveFor: () => liveSession()
    })).toBeUndefined()
  })

  it('requires exactly one retained main view session', () => {
    const navigation = workNavigation()
    expect(plugin.selectWorkDeliverableSurfaceSession({
      navigation,
      sessionList: sessionList({ id: 'session-1', retainedBy: { mainView: 0 } }),
      liveFor: () => liveSession()
    })).toBeUndefined()
    expect(plugin.selectWorkDeliverableSurfaceSession({
      navigation,
      sessionList: sessionList(
        { id: 'session-1', retainedBy: { mainView: 1 } },
        { id: 'session-2', retainedBy: { mainView: 1 } }
      ),
      liveFor: () => liveSession()
    })).toBeUndefined()
  })

  it('rejects a session that is not live or has been released', () => {
    const navigation = workNavigation()
    const list = sessionList({ id: 'session-1', retainedBy: { mainView: 1 } })
    expect(plugin.selectWorkDeliverableSurfaceSession({
      navigation, sessionList: list
    })).toBeUndefined()
    expect(plugin.selectWorkDeliverableSurfaceSession({
      navigation, sessionList: list, liveFor: () => null
    })).toBeUndefined()
    expect(plugin.selectWorkDeliverableSurfaceSession({
      navigation, sessionList: list, liveFor: () => liveSession('session-2')
    })).toBeUndefined()
  })

  it('rejects a child agent session', () => {
    expect(plugin.selectWorkDeliverableSurfaceSession({
      navigation: workNavigation(),
      sessionList: sessionList({ id: 'session-1', retainedBy: { mainView: 1 } }),
      liveFor: () => liveSession('session-1', 1)
    })).toBeUndefined()
  })
})

describe('Work deliverable confirmation prompt', () => {
  const meta = { files: [{ seq: 1, index: 0 }] }

  it('prompts for a result produced during the current visit', () => {
    expect(plugin.shouldPromptWorkDeliverable({
      phase: 'result', meta, time: 1_000, now: 30_000
    })).toBe(true)
  })

  it('does not prompt for historical results or incomplete calls', () => {
    expect(plugin.shouldPromptWorkDeliverable({
      phase: 'result', meta, time: 1_000, now: 1_000 + 3 * 60 * 1000
    })).toBe(false)
    expect(plugin.shouldPromptWorkDeliverable({
      phase: 'preparing', meta, time: 1_000, now: 2_000
    })).toBe(false)
    expect(plugin.shouldPromptWorkDeliverable({
      phase: 'result', meta: undefined, time: 1_000, now: 2_000
    })).toBe(false)
  })
})

describe('Work deliverable surface lease controller', () => {
  const token = 'a'.repeat(43)

  function harness({ navigation: navigationPatch = {}, delegationDepth = 0 } = {}) {
    let navigation = workNavigation(navigationPatch)
    const navigationListeners = new Set()
    const sessionListeners = new Set()
    const bridge = {
      attach: vi.fn(async () => ({ token, leaseId: 'lease-1', expiresAt: new Date(Date.now() + 60_000).toISOString() })),
      detach: vi.fn(async () => ({ ok: true })),
      renew: vi.fn(async () => ({ token, leaseId: 'lease-1', expiresAt: new Date(Date.now() + 60_000).toISOString() }))
    }
    const sessions = {
      list: {
        getSnapshot: () => sessionList({ id: 'session-1', retainedBy: { mainView: 1 } }),
        subscribe: listener => { sessionListeners.add(listener); return () => sessionListeners.delete(listener) }
      },
      binding: id => id === 'session-1'
        ? { session: { getSnapshot: () => liveSession('session-1', delegationDepth) } }
        : undefined
    }
    const navigationStore = {
      snapshot: () => navigation,
      subscribe: listener => { navigationListeners.add(listener); return () => navigationListeners.delete(listener) }
    }
    const notifyNavigation = next => {
      navigation = { ...navigation, ...next }
      for (const listener of navigationListeners) listener()
    }
    return { bridge, sessions, navigationStore, notifyNavigation }
  }

  async function loadController(options) {
    const value = harness(options)
    const withBridge = await loadDesktopClient({ dshWorkDeliverableSurface: value.bridge })
    const controller = withBridge.createWorkDeliverableSurface(value.navigationStore, value.sessions)
    await flush()
    return { ...value, controller, plugin: withBridge }
  }

  async function flush() {
    await new Promise(resolve => setTimeout(resolve, 0))
  }

  it('attaches one lease for the eligible main Work session', async () => {
    const { bridge, controller } = await loadController()
    expect(bridge.attach).toHaveBeenCalledTimes(1)
    expect(bridge.attach).toHaveBeenCalledWith('session-1')
    expect(controller.snapshot().phase).toBe('active')
    expect(controller.tokenFor('session-1')).toBe(token)
    expect(controller.tokenFor('session-2')).toBeUndefined()
    controller.dispose()
    expect(bridge.detach).toHaveBeenCalledWith(token)
  })

  it.each([
    ['the Bot route', { workspacePath: '/multi-agent-chat' }],
    ['an open panel', { panelOpen: true }],
    ['a disconnected account', { connected: false }]
  ])('never attaches on %s', async (_label, patch) => {
    const { bridge, controller } = await loadController({ navigation: patch })
    expect(bridge.attach).not.toHaveBeenCalled()
    expect(controller.snapshot().phase).not.toBe('active')
    controller.dispose()
  })

  it('never attaches for a child agent session', async () => {
    const { bridge, controller } = await loadController({ delegationDepth: 1 })
    expect(bridge.attach).not.toHaveBeenCalled()
    controller.dispose()
  })

  it('detaches when the Work surface is left or the account changes', async () => {
    const { bridge, controller, notifyNavigation } = await loadController()
    expect(controller.snapshot().phase).toBe('active')
    notifyNavigation({ panelOpen: true })
    await flush()
    expect(bridge.detach).toHaveBeenCalledWith(token)
    expect(controller.snapshot().phase).toBe('idle')

    notifyNavigation({ panelOpen: false })
    await flush()
    expect(bridge.attach).toHaveBeenCalledTimes(2)
    notifyNavigation({ connected: false })
    await flush()
    expect(bridge.detach).toHaveBeenCalledTimes(2)
    expect(controller.snapshot().phase).toBe('idle')
    controller.dispose()
  })
})
