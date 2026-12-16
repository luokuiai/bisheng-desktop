// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { CHAT_LAYOUT_CSS, chatLayoutCss } from '../src/main/enterprise/chat-layout'

afterEach(() => { document.head.replaceChildren(); document.body.replaceChildren() })

it('removes the desktop Chat section row and its reserved height without changing Work tabs', () => {
  const style = document.createElement('style')
  style.textContent = `.dsh-chat-surface .dsh-chat-header { display:grid; height:76px; grid-template-rows:30px 25.5px; row-gap:10px }
    .dsh-chat-surface .dsh-chat-section-row { display:flex }
    ${CHAT_LAYOUT_CSS}`
  document.head.append(style)
  document.body.innerHTML = `<main class="dsh-chat-surface"><header class="dsh-chat-header"><div class="dsh-chat-header-row">Title</div><div class="dsh-chat-section-row">Conversation</div></header><article>Messages</article></main><section id="work"><div role="tablist">Conversation / Trace</div></section>`
  const header = document.querySelector('.dsh-chat-header')!
  const row = document.querySelector('.dsh-chat-section-row')!
  expect(getComputedStyle(row).display).toBe('none')
  expect(getComputedStyle(header).height).toBe('48px')
  expect(getComputedStyle(header).userSelect).toBe('none')
  expect(getComputedStyle(header).gridTemplateRows).toBe('30px')
  expect(getComputedStyle(document.querySelector('#work [role=tablist]')!).display).not.toBe('none')
  expect(getComputedStyle(document.querySelector('article')!).display).not.toBe('none')
})

it('drops the knowledge page frame when the desktop host owns the module canvas', () => {
  const css = chatLayoutCss('win32')
  expect(css).toContain('html[data-bisheng-surface="desktop"][data-dsh-page="knowledge"] .dsh-web-chat .dshLuokuiChatControl.luokui-catalog {\n  background: transparent !important;\n}')
  expect(css).toContain('margin-block: 0 !important;')
  expect(css).toContain('border-width: 0 !important;')
  expect(css).toContain('border-radius: 0 !important;')
})
