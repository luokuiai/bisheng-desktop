import { expect, it, vi } from 'vitest'
import { EnterpriseChatProjects } from '../packages/dsh-desktop-enterprise/desktop/chat-projects'

const projectId = '11111111-1111-4111-8111-111111111111'
const otherProjectId = '22222222-2222-4222-8222-222222222222'
const creation = { conversationId: 'created-chat', projectId }
const snapshot = (created = false) => ({
  identity: { user_id: 7, tenant_id: 2 },
  projects: [{ id: projectId, name: 'Research' }, { id: otherProjectId, name: 'Other project' }],
  memberships: [
    { chat_id: 'chat-one', project_id: otherProjectId },
    ...(created ? [{ chat_id: creation.conversationId, project_id: projectId }] : [])
  ]
})
const json = (data: unknown) => new Response(JSON.stringify({ status_code: 200, data }), {
  headers: { 'content-type': 'application/json' }
})

async function fixture() {
  const fetch = vi.fn(async () => json(snapshot()))
  const changed = vi.fn()
  const controller = new EnterpriseChatProjects({ epoch: 4, changed, note: vi.fn(), renew: async () => {}, fetch })
  await controller.refresh()
  return { controller, fetch, changed }
}

it('publishes a created conversation immediately and reconciles it with the server', async () => {
  const { controller, fetch, changed } = await fixture()
  try {
    const persisted = snapshot(true)
    persisted.projects[0] = { id: projectId, name: 'Renamed by the server' }
    fetch.mockResolvedValueOnce(json(persisted))
    controller.conversationCreated(creation)
    expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({
      assignments: { 'chat-one': otherProjectId, 'created-chat': projectId }
    }))
    await vi.waitFor(() => expect(controller.state().projects[0]?.name).toBe('Renamed by the server'))
    expect(controller.state().assignments['created-chat']).toBe(projectId)
    expect(fetch).toHaveBeenCalledTimes(2)
  } finally { controller.dispose() }
})

it('discards an in-flight snapshot read before a conversation was created', async () => {
  const { controller, fetch, changed } = await fixture()
  try {
    let resolveOld = (_response: Response): void => { throw new Error('Old snapshot request is missing.') }
    const old = new Promise<Response>(resolve => { resolveOld = resolve })
    fetch.mockReturnValueOnce(old).mockResolvedValueOnce(json(snapshot(true)))
    const pending = controller.refresh()
    controller.conversationCreated(creation)
    changed.mockClear()
    resolveOld(json(snapshot()))
    await pending
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(controller.state().assignments['created-chat']).toBe(projectId)
    for (const [state] of changed.mock.calls) expect(state.assignments['created-chat']).toBe(projectId)
  } finally { controller.dispose() }
})

it('validates creation hints and preserves an existing assignment', async () => {
  const { controller, fetch } = await fixture()
  try {
    expect(() => controller.conversationCreated({ ...creation, conversationId: '../bad' })).toThrow()
    expect(() => controller.conversationCreated({ ...creation, conversationId: 'new' })).toThrow()
    controller.conversationCreated({ ...creation, projectId: '33333333-3333-4333-8333-333333333333' })
    controller.conversationCreated({ ...creation, conversationId: 'chat-one' })
    expect(controller.state().assignments).toEqual({ 'chat-one': otherProjectId })
    expect(fetch).toHaveBeenCalledOnce()
  } finally { controller.dispose() }
  expect(() => controller.conversationCreated(creation)).toThrow('identity changed')
})

it('reads the remote project when the desktop regains focus with a warm snapshot', async () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(10000)
  const fetch = vi.fn(async () => json(snapshot()))
  const controller = new EnterpriseChatProjects({ epoch: 4, changed: vi.fn(), note: vi.fn(), renew: async () => {}, fetch })
  try {
    controller.start()
    await vi.waitFor(() => expect(controller.state().phase).toBe('ready'))
    const next = snapshot()
    next.projects[0] = { id: projectId, name: 'Renamed on Web' }
    fetch.mockResolvedValueOnce(json(next))
    clock.mockReturnValue(10500)
    controller.refreshOnFocus()
    await vi.waitFor(() => expect(controller.state().projects[0]?.name).toBe('Renamed on Web'))
    expect(fetch).toHaveBeenCalledTimes(2)
  } finally {
    controller.dispose()
    clock.mockRestore()
  }
})

it.each(['responds with old data', 'fails on the old connection'] as const)(
  'coalesces focus events when the in-flight snapshot %s',
  async (outcome) => {
    const fetch = vi.fn(async () => json(snapshot()))
    const controller = new EnterpriseChatProjects({ epoch: 4, changed: vi.fn(), note: vi.fn(), renew: async () => {}, fetch })
    try {
      controller.start()
      await vi.waitFor(() => expect(controller.state().phase).toBe('ready'))
      let finishOld = (): void => { throw new Error('Deferred old snapshot missing.') }
      const old = new Promise<Response>((resolve, reject) => {
        finishOld = () => {
          if (outcome === 'responds with old data') resolve(json(snapshot()))
          else reject(new Error('Connection lost'))
        }
      })
      const next = snapshot()
      next.projects[0] = { id: projectId, name: 'Renamed on Web' }
      fetch.mockReturnValueOnce(old).mockResolvedValueOnce(json(next))
      const pending = controller.refresh()
      controller.refreshOnFocus()
      controller.refreshOnFocus()
      controller.refreshOnFocus()
      expect(fetch).toHaveBeenCalledTimes(2)
      finishOld()
      await pending
      expect(controller.state().projects[0]?.name).toBe('Renamed on Web')
      expect(fetch).toHaveBeenCalledTimes(3)
    } finally { controller.dispose() }
  },
)
