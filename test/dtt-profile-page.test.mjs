// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ProfilePage } from '../packages/dtt-desktop-ui/workspace/profile-page'

let root, host, receive
const data = {
  totals: { message_count: 2, input_tokens: 42, output_tokens: 8, total_tokens: 50, missing_usage_count: 0 },
  points: []
}
const ready = { summary: { status: 'ready', data } }
const mount = async usage => {
  window.dshEnterpriseChat = {
    state: async () => ({ connected: true }),
    subscribe: listener => { receive = listener; return () => {} },
    usage
  }
  await act(async () => root.render(React.createElement(ProfilePage)))
}

beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('fetch', async () => Response.json({ connected: true, user: { username: 'QA' } }))
  host = document.body.appendChild(document.createElement('main'))
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  delete window.dshEnterpriseChat
  vi.unstubAllGlobals()
})

it('offers a retry on summary failure and never substitutes example metrics or charts', async () => {
  const usage = vi.fn().mockResolvedValueOnce({ summary: { status: 'error' } }).mockResolvedValueOnce(ready)
  await mount(usage)
  expect(host.textContent).not.toMatch(/90 亿|5.63 亿|62 天|7,462|个代理/)
  expect(host.textContent).toContain('用量统计加载失败')
  await act(async () => host.querySelector('button').click())
  expect(usage).toHaveBeenCalledTimes(2)
  expect(host.textContent).toContain('50累计词元')
  expect(host.textContent).toContain('暂无用量记录')
  expect(host.textContent).not.toContain('个代理')
})

it('keeps the signed-out state if a previous summary arrives late', async () => {
  let resolve
  const pending = new Promise(done => { resolve = done })
  await mount(() => pending)
  expect(host.textContent).toContain('正在加载')
  await act(async () => receive({ connected: false }))
  await act(async () => resolve(ready))
  expect(host.textContent).toContain('登录企业账号')
  expect(host.textContent).not.toMatch(/累计词元|QA/)
})
