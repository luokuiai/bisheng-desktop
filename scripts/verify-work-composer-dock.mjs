import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import electron from 'electron'

const root = resolve(import.meta.dirname, '..')
const temporary = await mkdtemp(join(tmpdir(), 'dsh-work-composer-dock-'))
const installedCss = async (plugin, filename) => {
  const source = await readFile(join(root, `node_modules/@deepseek-ai/dsh-client-ui-${plugin}/lib/client.js`), 'utf8')
  const region = source.split('\n').findIndex(line => line.includes(`/${filename}.module.css.mjs`))
  if (region === -1) throw new Error(`Installed stylesheet not found: ${filename}`)
  const declaration = source.split('\n')[region + 1].trim()
  return JSON.parse(declaration.slice(declaration.indexOf('= ') + 2, -1))
}
try {
  const css = await Promise.all([
    installedCss('conversation', 'ConversationRoot'),
    installedCss('chat', 'ChatView'),
    readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static/work-conversation.css'), 'utf8')
  ])
  const html = join(temporary, 'index.html')
  await writeFile(html, `<!doctype html><meta charset="utf-8"><style>
    ${css.join('\n')}
    html, body, main { height: 100%; margin: 0; }
    .fixture-message { line-height: 20px; white-space: pre-line; }
    textarea { height: 90px; }
  </style>
  <body data-dsh-workspace-scene="chat"><main id="dsh-panel-work">
    <div class="wSkVaW_root" data-phase="active">
      <div class="wSkVaW_body" data-conversation-content data-content-phase="active">
        <div class="wSkVaW_scrollBody" data-conversation-scroll>
          <div data-slot="conversation.session" style="display:contents">
            <div class="wSkVaW_viewArea" data-dsh-conversation-view="chat">
              <div class="EvIC1a_frame"><div class="EvIC1a_root" data-chat-following-tail>
                <div class="EvIC1a_scroll"><div class="EvIC1a_column" data-chat-flow></div>
                  <div class="EvIC1a_turnSpacer" data-chat-turn-spacer></div>
                </div>
                <div class="EvIC1a_toBottomSlot"><button class="EvIC1a_toBottom" aria-label="Return to bottom">↓</button></div>
              </div></div>
            </div>
          </div>
          <div class="wSkVaW_composerSeat" data-composer-seat>
            <textarea aria-label="Message"></textarea>
          </div>
        </div>
      </div>
    </div>
  </main></body>`)
  const scenario = async () => {
    const get = selector => document.querySelector(selector)
    const scroller = get('[data-conversation-scroll]')
    const composer = get('[data-composer-seat]')
    const body = get('[data-conversation-content]')
    const view = get('[data-dsh-conversation-view]')
    const flow = get('[data-chat-flow]')
    const spacer = get('[data-chat-turn-spacer]')
    const editor = get('textarea')
    const jump = get('[aria-label="Return to bottom"]')
    const todo = document.createElement('section')
    todo.dataset.testid = 'todo-panel'
    todo.innerHTML = `<button aria-expanded="true">Tasks</button><div data-dsh-todo-disclosure><ul>${
      Array.from({ length: 3 }, (_, index) => `<li data-status="completed">Task ${index + 1}</li>`).join('')
    }</ul></div>`
    const disclosure = todo.querySelector('[data-dsh-todo-disclosure]')
    const toggle = todo.firstElementChild
    toggle.addEventListener('click', () => {
      disclosure.hidden = !disclosure.hidden
      toggle.setAttribute('aria-expanded', String(!disclosure.hidden))
    })
    const settle = async () => {
      for (let frame = 0; frame < 4; frame++) await new Promise(resolve => requestAnimationFrame(resolve))
    }
    const observer = new ResizeObserver(() => {
      scroller.style.setProperty('--dsh-composer-height', `${composer.offsetHeight}px`)
      scroller.style.setProperty('--dsh-conversation-viewport-height', `${scroller.clientHeight}px`)
    })
    observer.observe(composer)
    observer.observe(scroller)
    const append = text => {
      const message = document.createElement('article')
      message.className = 'fixture-message'
      message.textContent = text
      return flow.appendChild(message)
    }
    const require = (condition, label) => { if (!condition) throw new Error(label) }
    const bottom = () => scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'instant' })
    jump.addEventListener('click', bottom)
    const assertDocked = label => {
      const seat = composer.getBoundingClientRect()
      const viewport = scroller.getBoundingClientRect()
      require(Math.abs(seat.bottom - viewport.bottom) <= 1, `${label}: seat ${seat.bottom}, viewport ${viewport.bottom}`)
      const editorBox = editor.getBoundingClientRect()
      require(document.elementFromPoint(editorBox.left + 16, editorBox.bottom - 10) === editor, `${label}: editor is not reachable`)
    }
    const previous = append('Previous response\n'.repeat(42))
    composer.prepend(todo)
    await settle()
    bottom()
    await settle()
    assertDocked('previous expanded Todo')
    require(composer.offsetParent === body, 'Composer positioning must be independent of transcript scrolling')
    editor.focus({ preventScroll: true })
    todo.remove()
    append('Second prompt\n'.repeat(23))
    spacer.style.height = '300px'
    await settle()
    bottom()
    assertDocked('second long prompt')
    previous.textContent = 'Folded previous response'
    spacer.style.height = '0px'
    const answer = append('New response\n'.repeat(34))
    composer.prepend(todo)
    await settle()
    scroller.scrollTop = 0
    await settle()
    require(scroller.scrollTop === 0, 'Dock must not force a reader to the tail')
    assertDocked('scrolled up after completion')
    const jumpBox = jump.getBoundingClientRect()
    require(jumpBox.bottom <= composer.getBoundingClientRect().top, 'Return button must sit above the composer')
    jump.click()
    await settle()
    assertDocked('returned to the tail')
    require(answer.getBoundingClientRect().bottom <= composer.getBoundingClientRect().top, 'Last response is covered by the dock')
    toggle.click()
    await settle()
    bottom()
    assertDocked('collapsed Todo')
    require(answer.getBoundingClientRect().bottom <= composer.getBoundingClientRect().top, 'Collapsing Todo lost the message clearance')
    require(document.activeElement === editor, 'Composer focus was lost during the turn')
    view.dataset.dshConversationView = 'trajectory'
    await settle()
    require(getComputedStyle(composer).display === 'none', 'Trajectory must hide the dock')
    view.dataset.dshConversationView = 'chat'
    editor.setAttribute('data-conversation-composer-overlay', '')
    await settle()
    require(composer.offsetParent === scroller, 'Question overlays must retain the upstream containing block')
    require(getComputedStyle(scroller, '::after').content === 'none', 'Question overlays must not reserve transcript space')
    editor.removeAttribute('data-conversation-composer-overlay')
    body.dataset.contentPhase = 'hero'
    body.parentElement.dataset.phase = 'hero'
    await settle()
    require(getComputedStyle(composer).position === 'static', 'Blank Work composer must remain in flow')
    observer.disconnect()
  }
  const entry = join(temporary, 'main.cjs')
  await writeFile(entry, `
    const { app, BrowserWindow } = require('electron')
    app.setPath('userData', ${JSON.stringify(join(temporary, 'profile'))})
    app.whenReady().then(async () => {
      const window = new BrowserWindow({ width: 960, height: 800, show: false, webPreferences: { backgroundThrottling: false } })
      for (const size of [[960, 800], [640, 640]]) {
        window.setSize(...size)
        await window.loadFile(${JSON.stringify(html)})
        await window.webContents.executeJavaScript(${JSON.stringify(`(${scenario})()`)})
      }
      console.log('Work composer dock passed in both Electron window sizes')
      app.exit(0)
    }).catch(error => { console.error(error); app.exit(1) })
  `)
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(electron, [entry], { env, stdio: 'inherit' })
  const status = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', code => resolve(code))
  })
  process.exitCode = status ?? 1
} finally {
  await rm(temporary, { recursive: true, force: true })
}
