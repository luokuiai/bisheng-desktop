// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'

const client = await readFile('packages/dtt-desktop-ui/client.js', 'utf8')
const disposers = []

afterEach(() => {
  for (const close of disposers.splice(0).reverse()) close()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

function fixture() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  document.body.innerHTML = '<div id="dsh-panel-work"><div data-conversation-session="a"></div></div>'
  const panel = document.querySelector('[data-conversation-session]')
  const root = createRoot(panel)
  const recordings = []
  class Recognition {
    start() { recordings.push(this) }
    stop = vi.fn()
    abort = vi.fn()
    result(text) { this.onresult?.({ resultIndex: 1, results: [[], [{ transcript: text }]] }) }
  }
  vi.stubGlobal('SpeechRecognition', Recognition)
  let plugin
  let slot
  vi.stubGlobal('__ModuleLoader__', { load({ factory }) {
    plugin = factory(id => id === 'react' ? React : {})
  } })
  new Function(client)()
  const effect = setup => {
    const dispose = setup()
    if (typeof dispose === 'function') disposers.push(dispose)
    return dispose
  }
  const actions = {
    insertText: vi.fn(() => true), persistDraft: vi.fn(), captureInsertion: vi.fn(() => ({ draftRev: 2 }))
  }
  const resolve = vi.fn(() => ({ actions }))
  plugin.apply({
    effect, on: () => () => {}, remote: { session: {} },
    get: key => key === 'conversation' ? { input: { for: resolve } } : undefined,
    get conversation() { throw new Error('conversation requires injection') },
    locale: { register() {}, bind: () => key => key },
    sessions: { scope: id => ({ id }), list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => {} } },
    slots: {
      inject: (name, setup) => name === 'conversation.input.right' ? effect(setup) : undefined,
      register(options, component) { slot = { ...options, component } },
      entries: () => [], subscribe: () => () => {}
    }
  })
  const render = id => {
    panel.dataset.conversationSession = id
    act(() => root.render(React.createElement(slot.component, slot.inject(id))))
  }
  disposers.push(() => act(() => root.unmount()))
  render('a')
  return { actions, recordings, render, resolve, button: panel.querySelector('button'), panel }
}

it('persists speech via the optional input service using the original draft position', () => {
  const { actions, recordings, button, resolve } = fixture()
  act(() => button.click())
  expect(actions.captureInsertion).toHaveBeenCalledOnce()
  act(() => button.click())
  act(() => button.click())
  expect(recordings[0].stop).toHaveBeenCalledOnce()
  act(() => recordings[0].result('完成'))
  expect(resolve).toHaveBeenCalledWith({ id: 'a' })
  expect(actions.insertText).toHaveBeenCalledWith('完成', { draftRev: 2 })
  expect(actions.persistDraft).toHaveBeenCalledOnce()
  act(() => recordings[0].onend())
  expect(button.getAttribute('aria-pressed')).toBe('false')
})

it('retires a recording when stop throws and ignores late results after retry', () => {
  const { actions, recordings, button } = fixture()
  const notice = vi.fn()
  window.addEventListener('dsh-desktop:toast', notice)
  try {
    act(() => button.click())
    const first = recordings[0]
    first.stop.mockImplementation(() => { throw new Error('Speech engine unavailable') })
    act(() => button.click())
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(first.abort).toHaveBeenCalledOnce()
    expect(notice).toHaveBeenCalledOnce()
    act(() => button.click())
    act(() => { first.result('stale'); first.onend() })
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(actions.insertText).not.toHaveBeenCalled()
    act(() => button.click())
    expect(recordings[1].stop).toHaveBeenCalledOnce()
    act(() => recordings[1].result('retry'))
    expect(actions.insertText).toHaveBeenCalledWith('retry', { draftRev: 2 })
  } finally {
    window.removeEventListener('dsh-desktop:toast', notice)
  }
})

it('does not let a failed recording stop its replacement or modify a draft', () => {
  const { recordings, button, actions } = fixture()
  act(() => button.click())
  act(() => recordings[0].onerror())
  act(() => button.click())
  act(() => recordings[0].onend?.())
  expect(button.getAttribute('aria-pressed')).toBe('true')
  act(() => recordings[0].result('过期'))
  expect(actions.insertText).not.toHaveBeenCalled()
  actions.insertText.mockReturnValue(false)
  act(() => recordings[1].result('草稿已变'))
  expect(actions.persistDraft).not.toHaveBeenCalled()
})

it('abandons speech on session change, including callbacks queued before cleanup', () => {
  const { recordings, actions, button, render, panel } = fixture()
  act(() => button.click())
  panel.dataset.conversationSession = 'b'
  act(() => recordings[0].result('不要跨窗口写入'))
  render('b')
  expect(recordings[0].abort).toHaveBeenCalledOnce()
  act(() => recordings[0].result('过期'))
  expect(actions.insertText).not.toHaveBeenCalled()
  expect(button.getAttribute('aria-pressed')).toBe('false')
})
