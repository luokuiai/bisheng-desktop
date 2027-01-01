import { expect, it, vi } from 'vitest'
import { createWorkResourceSelections } from '../packages/dsh-desktop-enterprise/work-resources.js'

const space = { id: 7, name: 'Policy' }

function setup() {
  const rooms = new Map([['room', { header: {} }], ['member', { header: {} }], ['child', { header: { delegationDepth: 1 } }]])
  const account = { connected: true, connectionKey: 'a' }
  const request = vi.fn(async () => ({ spaces: [space] }))
  const resources = createWorkResourceSelections({ sessionFor: id => rooms.get(id), request, state: () => ({ ...account }) })
  return { resources, request, account, rooms }
}

it('clears only the requested session without a catalog or connected account', async () => {
  const { resources, request, account } = setup()
  await resources.select('room', [7])
  await resources.select('member', [7])
  request.mockClear()
  request.mockRejectedValue(new Error('Catalog unavailable'))
  await expect(resources.select('room', [])).resolves.toEqual([])
  expect(resources.get('room')).toEqual([])
  expect(resources.get('member')).toEqual([space])
  account.connected = false
  await expect(resources.select('member', [])).resolves.toEqual([])
  await expect(resources.select('member', [7])).rejects.toThrow('Connect your enterprise account')
  expect(request).not.toHaveBeenCalled()
})

it('retains current-session, cancellation, active-retrieval and authorization checks', async () => {
  const { resources, request } = setup()
  await resources.select('room', [7])
  await expect(resources.select('missing', [])).rejects.toThrow('active main')
  await expect(resources.select('child', [])).rejects.toThrow('active main')
  await expect(resources.select('room', null)).rejects.toThrow('Invalid')
  await expect(resources.select('room', [], AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' })
  await expect(resources.select('room', [8])).rejects.toThrow('unavailable')
  expect(resources.get('room')).toEqual([space])
  let done
  request.mockReturnValueOnce(new Promise(resolve => { done = resolve }))
  const search = resources.retrieve('room', 'policy')
  await expect(resources.select('room', [])).rejects.toThrow('current knowledge search')
  done({ chunks: [] })
  await search
})

it('does not restore an earlier selection after a text-only request clears it', async () => {
  const { resources, request } = setup()
  let done
  request.mockReturnValueOnce(new Promise(resolve => { done = resolve }))
  const pending = resources.select('room', [7])
  await resources.select('room', [])
  done({ spaces: [space] })
  await expect(pending).rejects.toThrow('changed')
  expect(resources.get('room')).toEqual([])
})
