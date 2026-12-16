import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

const root = resolve(import.meta.dirname, '..')
const temporary = await mkdtemp(join(tmpdir(), 'dsh-work-question-'))
const evidence = resolve(process.env.DSH_QUESTION_EVIDENCE ?? join(temporary, 'evidence'))
await mkdir(evidence, { recursive: true })
try {
  const source = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-user-questions/lib/client.js'), 'utf8')
  const stylesStart = source.indexOf('\t\tconst css$1 = ')
  const stylesEnd = source.indexOf('//#endregion', stylesStart)
  const componentStart = source.indexOf('//#region lib/types/client/QuestionComposer.js')
  const componentEnd = source.indexOf('//#endregion', componentStart)
  assert.ok(stylesStart >= 0 && stylesEnd > stylesStart && componentStart >= 0 && componentEnd > componentStart)
  const desktopCss = await readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static/work-conversation.css'), 'utf8')
  await build({ stdin: { resolveDir: root, loader: 'jsx', contents: `
    import * as react from 'react'
    import React from 'react'
    import * as react_jsx_runtime from 'react/jsx-runtime'
    import { createRoot } from 'react-dom/client'
    import { flushSync } from 'react-dom'
    const clsx = (...values) => values.filter(Boolean).join(' ')
    const Icon = props => <svg {...props} viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" /></svg>
    const _deepseek_ai_dsh_client_ui_primitives = new Proxy({
      Button: ({ variant, ...props }) => <button {...props} data-fixture-button="" />,
      MarkdownText: ({ text }) => <div>{text}</div>
    }, { get: (target, name) => target[name] ?? Icon })
    ${source.slice(stylesStart, stylesEnd)}
    ${source.slice(componentStart, componentEnd)}
    const renderer = createRoot(document.getElementById('root'))
    const listeners = new Set()
    let state = { progressByRequest: {} }, sequence = 0, submitted, closed
    const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener) }
    const snapshot = () => state
    const useStore = selector => selector(react.useSyncExternalStore(subscribe, snapshot))
    const actions = {
      clear() {}, prune() {},
      replace(key, progress) {
        state = { progressByRequest: { ...state.progressByRequest, [key]: progress } }
        listeners.forEach(listener => listener())
      }
    }
    const settle = async () => { for (let frame = 0; frame < 4; frame++) await new Promise(resolve => requestAnimationFrame(resolve)) }
    window.setup = async theme => {
      flushSync(() => renderer.render(null))
      document.body.dataset.theme = theme
      state = { progressByRequest: {} }; submitted = null; closed = 0; sequence++
      const card = { state: 'open', waitState: 'waiting', channel: 'rpc', closed: false }
      const pending = {
        key: 'fixture-' + sequence, dismissal: 'hide',
        questions: [{ id: 'image-method', header: '生图方式', question: '猫咪图片想怎么生成？', options: [
          { label: '重试一次生图', description: '重新调用已启用的企业生图工具' },
          { label: '用其他生图工具', description: '选择其他已启用的工具' },
          { label: '改用文字描述', description: '生成详细的文字描述' }
        ] }],
        liveKeys() { return new Set([this.key]) }, snapshot: () => card,
        holdFocus() {}, releaseFocus() {}, engage() {}, takeTime() {},
        answer: async answer => { submitted = answer }, dismiss: async () => { closed++ }
      }
      flushSync(() => renderer.render(<section id="dsh-panel-work">
        <header className="wSkVaW_header">Conversation</header>
        <QuestionFlow pending={pending} t={key => key} useStore={useStore}
          useQuestionCard={(_key, selector) => selector(card)} actions={actions} />
      </section>))
      await settle()
      const panel = document.querySelector('[data-question-key] > section')
      const bounds = panel.getBoundingClientRect()
      const header = panel.querySelector('header')
      const heading = header.querySelector('h2').getBoundingClientRect()
      const controls = header.lastElementChild
      const collapse = controls.querySelector('button')
      const close = controls.lastElementChild
      const closeBounds = close.getBoundingClientRect()
      return {
        headingInset: Math.round(heading.left - bounds.left),
        rightInset: Math.round(bounds.right - closeBounds.right),
        topInset: Math.round(closeBounds.top - bounds.top),
        gap: getComputedStyle(controls).gap, closeWidth: closeBounds.width, closeHeight: closeBounds.height,
        closeRadius: getComputedStyle(close).borderRadius, iconWidth: close.querySelector('svg').getBoundingClientRect().width,
        controlsInside: closeBounds.right <= bounds.right && collapse.getBoundingClientRect().left >= bounds.left,
        conversationInset: getComputedStyle(document.querySelector('.wSkVaW_header')).paddingInline
      }
    }
    window.checkActions = async () => {
      const click = label => document.querySelector('[aria-label="' + label + '"]').click()
      click('nav.minimize'); await settle()
      const minimized = !document.querySelector('[data-question-scroll]')
      click('nav.maximize'); await settle()
      const restored = Boolean(document.querySelector('[data-question-scroll]'))
      document.querySelector('[role=radio]').click(); await settle()
      const submit = [...document.querySelectorAll('[data-fixture-button]')].find(button => button.textContent === 'submit')
      const enabled = !submit.disabled
      submit.click(); await settle()
      const answer = submitted
      await window.setup('light'); click('nav.close'); await settle()
      return { minimized, restored, enabled, answer, closed }
    }
  ` }, outfile: join(temporary, 'renderer.js'), bundle: true, define: { 'process.env.NODE_ENV': '"production"' } })
  await writeFile(join(temporary, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;min-height:100%;font-family:system-ui,sans-serif}
    body{padding:16px;box-sizing:border-box;background:#f5f6f7;--dsh-chat-content-width:768px;--dsh-composer-side-clearance:0px;--dsw-radius-xl:20px;--dsw-radius-md:8px;--dsw-radius-xs:4px;--dsw-alias-label-primary:#202124;--dsw-alias-label-tertiary:#787c85;--dsw-alias-label-secondary:#62666e;--dsw-alias-bg-overlay:#eef0f3;--dsw-specific-input-major:#fff;--dsw-alias-interactive-bg-hover:#eef0f3;--dsw-alias-interactive-bg-active:#e1e4e8;--dsw-alias-state-business-primary:#466ef6;--dsw-elevation-panel:0 0 0 1px #dfe1e5}
    body[data-theme=dark]{background:#17181b;--dsw-specific-input-major:#25262a;--dsw-alias-label-primary:#f2f2f3;--dsw-alias-label-tertiary:#aaaeb7;--dsw-alias-interactive-bg-hover:#35363b}
    .fixture-button,button[data-fixture-button]{padding:8px 14px;border:1px solid #ddd;border-radius:10px;font:inherit}
    ${desktopCss}
  </style></head><body data-dsh-workspace-scene="chat"><div id="root"></div><script src="renderer.js"></script></body></html>`)
  const entry = join(temporary, 'main.cjs')
  await writeFile(entry, `
    const assert = require('node:assert/strict')
    const { writeFileSync } = require('node:fs')
    const { app, BrowserWindow } = require('electron')
    app.setPath('userData', ${JSON.stringify(join(temporary, 'profile'))})
    app.whenReady().then(async () => {
      const window = new BrowserWindow({ show: false, width: 900, height: 720,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } })
      await window.loadFile(${JSON.stringify(join(temporary, 'index.html'))})
      const results = []
      for (const width of [900, 540, 360]) for (const theme of ['light', 'dark']) {
        window.setSize(width, 720)
        const measured = await window.webContents.executeJavaScript('window.setup(' + JSON.stringify(theme) + ')')
        assert.deepEqual(measured, { headingInset: 20, rightInset: 20, topInset: 16, gap: '8px', closeWidth: 28,
          closeHeight: 28, closeRadius: '50%', iconWidth: 16, controlsInside: true, conversationInset: '0px' })
        results.push({ width, theme, ...measured })
        if (width === 900 && theme === 'light') writeFileSync(${JSON.stringify(join(evidence, 'question-panel.png'))}, (await window.webContents.capturePage()).toPNG())
      }
      const actions = await window.webContents.executeJavaScript('window.checkActions()')
      assert.deepEqual(actions, { minimized: true, restored: true, enabled: true,
        answer: { answers: [{ id: 'image-method', selected: ['重试一次生图'] }] }, closed: 1 })
      writeFileSync(${JSON.stringify(join(evidence, 'results.json'))}, JSON.stringify({ results, actions }, null, 2))
      console.log(JSON.stringify({ platform: process.platform, scenarios: results.length, actions }))
      window.destroy(); app.exit(0)
    }).catch(error => { console.error(error); app.exit(1) })
  `)
  const environment = { ...process.env }
  delete environment.ELECTRON_RUN_AS_NODE
  const child = spawn(createRequire(import.meta.url)('electron'), [entry], { env: environment, stdio: 'inherit', signal: AbortSignal.timeout(60_000) })
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve) })
  assert.equal(code, 0, 'Native Work question panel verification failed')
} finally {
  await rm(temporary, { recursive: true, force: true })
}
