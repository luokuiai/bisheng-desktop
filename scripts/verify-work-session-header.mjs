import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

// Render the installed session header with production desktop chrome and styles.
// Darwin DOM branches on Windows cover Chromium layout, not native macOS input.
const root = resolve(import.meta.dirname, '..')
const temporary = await mkdtemp(join(tmpdir(), 'work-session-header-'))
const evidence = resolve(process.env.DSH_HEADER_EVIDENCE ?? '.ui-verify')
await mkdir(join(evidence, 'shots'), { recursive: true })
try {
  const installed = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js'), 'utf8')
  const headerStart = installed.indexOf('function deriveAncestry(')
  const headerEnd = installed.indexOf('\n\t\t/**', installed.indexOf('function ConversationSessionHeader('))
  const classesStart = installed.indexOf('var ConversationRoot_module_css_default = ')
  const classesEnd = installed.indexOf(';', classesStart)
  const headerCss = installed.match(/const css\$\d+ = ("\.wSkVaW_root(?:[^"\\]|\\.)*");/)
  assert.ok(headerStart > 0 && headerEnd > headerStart && classesStart > 0 && headerCss, 'Installed header and stylesheet are available')
  const desktop = await readFile(join(root, 'packages/dsh-desktop-client-ui/client.js'), 'utf8')
  const modeCss = desktop.match(/function installDesktopModes\(ctx(?:, services)?\)[\s\S]*?style\.textContent = `([\s\S]*?)`/)
  assert.ok(modeCss)
  const css = await Promise.all(['workspace-chrome.css', 'work-conversation.css'].map(name => readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static', name), 'utf8')))
  const chromeSource = await readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.js'), 'utf8')
  const markNames = ['luokui-ai-logo.png', ...(chromeSource.includes('dshWorkspaceNavMarkDark') ? ['luokui-ai-logo-dark.png'] : [])]
  const marks = await Promise.all(markNames.map(async name => 'data:image/png;base64,' + (await readFile(join(root, '.build/desktop-workspace', name))).toString('base64')))
  const html = join(temporary, 'index.html')
  await writeFile(html, `<!doctype html><html data-platform="darwin"><head><meta charset="utf-8"><style>
    ${JSON.parse(headerCss[1])}\n${modeCss[1]}\n${css.join('\n')}
    html,body,#root{height:100%;margin:0}
    body{--dsw-alias-bg-base:white;--dsw-alias-bg-layer-1:white;--dsw-alias-bg-module-platform:#f5f6f7;--dsw-alias-label-primary:#222;--dsw-alias-label-secondary:#555;--dsw-alias-label-tertiary:#666;--dsw-alias-border-l3:#ddd;--dsw-alias-state-business-primary:#356bce;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:14px sans-serif}
    body[data-theme=dark]{--dsw-alias-bg-base:#18181b;--dsw-alias-bg-layer-1:#18181b;--dsw-alias-bg-module-platform:#252528;--dsw-alias-label-primary:#eee;--dsw-alias-label-secondary:#ccc;--dsw-alias-label-tertiary:#bbb;--dsw-alias-border-l3:#555}
    .fixture-main{position:absolute;inset:var(--dsh-workspace-bar) 0 0 80px}
    .dshModes,#dsh-panel-work,.pI_x6G_centerCol{height:100%}
    .dshModes{position:relative}
    .dshChatSegment{display:flex;border-radius:8px;background:var(--dsw-alias-bg-module-platform);-webkit-app-region:no-drag}
    .dshChatSegment button{width:88px;height:30px}
    button{color:inherit;background:transparent;border:0;min-height:28px;padding:4px 8px;cursor:pointer}
    .fixture-message{max-width:680px;margin:40px auto;padding:16px}
  </style></head><body><div id="root"></div><script src="renderer.js"></script></body></html>`)
  await build({ stdin: { resolveDir: root, loader: 'jsx', contents: `
    import React from 'react'
    import * as react from 'react'
    import * as react_jsx_runtime from 'react/jsx-runtime'
    import { createRoot } from 'react-dom/client'
    import { flushSync } from 'react-dom'
    import { createWorkspaceChrome } from './packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.js'
    const clsx = (...values) => values.filter(Boolean).join(' ')
    ${installed.slice(classesStart, classesEnd + 1)}
    const resolveActiveView = (tabs, id) => tabs.find(tab => tab.id === id)
    ${installed.slice(headerStart, headerEnd)}
    const Chrome = createWorkspaceChrome(React)
    const snapshot = { mode: 'work', nativeWork: true, workspaceEntries: [] }
    const navigation = { snapshot: () => snapshot, navigate() {} }
    const renderer = createRoot(document.getElementById('root'))
    let clicks = 0
    window.headerClicks = () => clicks
    const action = (label, key) => <button key={key} data-header-action={key} onClick={() => clicks++}>{label}</button>
    window.renderScene = (theme, fullscreen) => {
      document.body.dataset.theme = theme
      document.documentElement.toggleAttribute('data-fullscreen', fullscreen)
      if (fullscreen) document.documentElement.dataset.fullscreen = 'true'
      flushSync(() => renderer.render(<>
        <Chrome path="/chat" navigation={navigation} t={key => key} />
        <main className="fixture-main"><div className="dshModes">
          <div className="dshWorkspaceModePicker"><span className="dshChatSegment"><button>聊天</button><button>工作</button></span></div>
          <section id="dsh-panel-work"><div className="pI_x6G_centerCol"><div className="wSkVaW_root" data-phase="active">
            <header className="wSkVaW_header"><ConversationSessionHeader sessionId="work"
              useSessions={select => select({ byId: { work: { id: 'work', displayTitle: '撰写通知并生成 Word 文档' } } })}
              useConversationViews={select => select([{ id:'chat', label:'对话' }, { id:'trace', label:'轨迹' }])}
              useStore={select => select({ view:'chat' })} t={key => key} selectView={() => clicks++}
              renderSlot={(name, owner, options) => {
                if (name.endsWith('.actions')) return action('标准模式', 'mode')
                if (name.endsWith('.utilities')) return <>{action('文件', 'files')}{action('更多', 'more')}</>
                if (name.endsWith('.corner')) return action('侧栏', 'sidebar')
                return options?.fallback ?? null
              }} />
            </header><div className="fixture-message">我会起草一份日常工作通知，并整理成可编辑的 Word 文档。</div>
          </div></div></section>
        </div></main></>))
      document.querySelectorAll('.dshWorkspaceNavBrand img').forEach(image => {
        image.src = image.classList.contains('dshWorkspaceNavMarkDark') ? ${JSON.stringify(marks[1] ?? marks[0])} : ${JSON.stringify(marks[0])}
      })
    }
  ` }, outfile: join(temporary, 'renderer.js'), bundle: true, platform: 'browser' })
  const entry = join(temporary, 'main.cjs')
  await writeFile(entry, `
    const assert = require('node:assert/strict')
    const fs = require('node:fs/promises')
    const { app, BrowserWindow } = require('electron')
    app.setPath('userData', ${JSON.stringify(join(temporary, 'profile'))})
    app.whenReady().then(async () => {
      const win = new BrowserWindow({ width:1280,height:800,show:false,frame:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false} })
      await win.loadFile(${JSON.stringify(html)})
      const run = code => win.webContents.executeJavaScript(code)
      const results = []
      for (const theme of ['light','dark']) for (const [width,height] of [[1280,800],[1024,700],[800,600]]) for (const fullscreen of [false,true]) {
        win.setContentSize(width,height)
        await run('renderScene(' + JSON.stringify(theme) + ',' + fullscreen + ')')
        await run('document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))')
        const state = await run(
          '(' + (() => {
            const bounds = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return {left:r.left,right:r.right,top:r.top,bottom:r.bottom} }
            const controls = [...document.querySelectorAll('[data-header-action], [data-conversation-tabs] button')]
            const covered = controls.filter(el => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return !el.contains(hit) }).map(el => el.outerHTML)
            controls.forEach(el => el.click())
            return { picker:bounds('.dshChatSegment'), title:bounds('.wSkVaW_titleRow'), tabs:bounds('[data-conversation-tabs]'), covered, count:document.querySelectorAll('.wSkVaW_titleRow').length, captionSeats:document.querySelectorAll('[data-workspace-session-toolbar]').length, overflow:document.documentElement.scrollWidth>innerWidth, background:getComputedStyle(document.body).backgroundColor, clicks:window.headerClicks() }
          }).toString() + ')()')
        assert.ok(state.title.top >= state.picker.bottom, JSON.stringify(state))
        assert.ok(state.tabs.top >= state.title.bottom, JSON.stringify(state))
        assert.ok(state.title.left >= 0 && state.title.right <= width, JSON.stringify(state))
        assert.equal(state.count,1)
        assert.equal(state.captionSeats,0)
        assert.equal(state.overflow,false)
        assert.deepEqual(state.covered,[])
        assert.equal(state.clicks,(results.length+1)*6)
        const shot = theme+'-'+width+'x'+height+'-'+(fullscreen?'fullscreen':'windowed')+'.png'
        await fs.writeFile(${JSON.stringify(join(evidence, 'shots'))}+'/'+shot,(await win.webContents.capturePage()).toPNG())
        results.push({theme,width,height,fullscreen,shot,...state})
      }
      assert.notEqual(results[0].background,results[6].background,'Theme must change the background')
      await fs.writeFile(${JSON.stringify(join(evidence, 'report.json'))},JSON.stringify({status:'PASS',platform:process.platform,results},null,2))
      await fs.writeFile(${JSON.stringify(join(evidence, 'report.md'))},'# Work session header: PASS\\n\\nInstalled Harness session header and production desktop chrome. Light/dark; 1280x800, 1024x700, 800x600; Darwin windowed/fullscreen DOM branches.\\n\\nAll 12 cases: title below Chat/Work tabs, view tabs below title, no horizontal overflow, no covered controls, exactly one title, no caption portal, six actions dispatch per case. No layout errors found.\\n\\nBoundary: Electron on Windows; native macOS traffic lights, drag input, and real-account sessions remain unverified.\\n\\n'+results.map(r => '- [Screenshot '+r.shot+'](shots/'+r.shot+')').join('\\n')+'\\n')
      console.log('PASS: 12 header layouts; evidence: '+${JSON.stringify(evidence)})
      win.destroy(); app.quit()
    }).catch(error => { console.error(error); app.exit(1) })
  `)
  const require = createRequire(import.meta.url)
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const code = await new Promise((done, fail) => {
    const child = spawn(require('electron'), [entry], { env, stdio: 'inherit' })
    child.once('error', fail)
    child.once('exit', done)
  })
  assert.equal(code, 0, 'Native header fixture passed')
} finally {
  await rm(temporary, { recursive: true, force: true })
}
