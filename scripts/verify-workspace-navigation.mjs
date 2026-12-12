import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

// Native Chromium layout and input fixture. Run on Windows for Windows OS acceptance.
// Keep animation frames progressing while other verification windows have focus.
const root = resolve(import.meta.dirname, '..')
const temporary = await mkdtemp(join(tmpdir(), 'dsh-workspace-navigation-'))
try {
  const source = await readFile(join(root, 'packages/dsh-desktop-client-ui/client.js'), 'utf8')
  const styles = source.match(/function installDesktopModes\(ctx(?:, services)?\)[\s\S]*?style\.textContent = `([\s\S]*?)`/)
  assert.ok(styles, 'Desktop mode stylesheet is available')
  const chrome = await readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.css'), 'utf8')
  const conversation = await readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static/work-conversation.css'), 'utf8')
  const pluginSurfaces = await readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static/workspace-plugin-surfaces.css'), 'utf8')
  const contentMotion = await readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static/workspace-content-motion.css'), 'utf8')
  const sidebarFixture = join(temporary, 'sidebar.html')
  await writeFile(sidebarFixture, `<!doctype html><html data-platform="darwin"><head><style>
    ${chrome}\n${pluginSurfaces}\n${conversation}
    html,body{margin:0;height:100%}
    body[data-dsh-workspace-scene]{--dsw-alias-bg-layer-1:#fff;--dsw-alias-bg-module-platform:#e8ebef;--dsw-alias-label-secondary:#333;--dsh-workspace-motion:280ms ease-in-out}
    body[data-theme=dark]{--dsw-alias-bg-layer-1:#202124;--dsw-alias-bg-module-platform:#303439;--dsw-alias-label-secondary:#ddd}
    .pI_x6G_frame{display:grid;position:relative;height:100%;grid-template-rows:minmax(0,1fr) auto}
    .fixture-grid-edge{position:absolute;grid-area:1/content-start/2/main;inset:0}
    .fixture-embedded{grid-area:1/content-start/2/main}
    .fixture-embedded div,.fixture-embedded aside{height:100%}
    .fixture-embedded aside{width:260px}
    body:not([data-dsh-workspace-scene=chat]) .pI_x6G_sidebarCol{display:none}
    .bt-leftcol{position:fixed;width:260px;overflow:hidden}
    [data-dsh-workspace-native=agents] > .bt-leftcol{z-index:25}
    :where([data-shell-overlay]){position:absolute;inset:0;z-index:20;pointer-events:none}
    body:not([data-dsh-workspace-native=agents]) .dshWorkspaceToolbar{display:none}
  </style></head><body data-dsh-workspace-scene="chat" data-dsh-workspace-nav-density="expanded">
    <div class="pI_x6G_frame">
      <aside class="pI_x6G_sidebarCol"><div data-dsh-sidebar-root></div></aside>
      <div class="fixture-grid-edge"></div>
      <div class="fixture-embedded"></div>
      <div data-shell-overlay><header class="dshWorkspaceToolbar"><button class="dshWorkspaceTool" type="button" data-workspace-sidebar-toggle aria-label="Toggle sidebar"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M5 5h6v6H5z"/></svg></button></header><aside class="dshWorkspaceDirectory" aria-hidden="false"></aside><aside class="dshWorkspaceRail" aria-hidden="true"></aside></div>
    </div>
    <aside class="bt-leftcol" data-left="open"><div class="bt-side"></div></aside>
    <script>
      const frame = document.querySelector('.pI_x6G_frame')
      const edge = document.querySelector('.fixture-grid-edge')
      const dock = document.querySelector('.bt-leftcol')
      const embedded = document.querySelector('.fixture-embedded')
      const pluginDocks = {
        board: '<div class="sk-workspace-layout"><aside data-luokui-board-nav></aside></div>',
        image: '<div class="dig-body"><aside class="dig-project-nav"></aside></div>',
        code: '<div class="cwl-embedded"><aside class="cwl-projects"></aside></div>'
      }
      window.selectSidebarScene = async scene => {
        // Select the fixture at rest before starting the navigation-width change.
        frame.style.setProperty('transition', 'none', 'important')
        document.body.dataset.dshWorkspaceScene = scene === 'chat' ? 'chat' : 'workspace'
        if (scene === 'chat' || scene === 'workspace') delete document.body.dataset.dshWorkspaceNative
        else document.body.dataset.dshWorkspaceNative = scene
        document.body.dataset.dshWorkspaceDensity = 'expanded'
        embedded.innerHTML = pluginDocks[scene] ?? ''
        await nextPaint()
        frame.style.removeProperty('transition')
      }
      const nextPaint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      let transitions
      window.beginSidebarTransition = density => {
        frame.getBoundingClientRect()
        document.body.dataset.dshWorkspaceNavDensity = density
        document.querySelector('.dshWorkspaceDirectory').ariaHidden = String(density === 'compact')
        document.querySelector('.dshWorkspaceRail').ariaHidden = String(density === 'expanded')
        transitions = frame.getAnimations({ subtree: true })
        transitions.forEach(transition => transition.pause())
        return transitions.some(transition => transition.transitionProperty === 'grid-template-columns')
      }
      window.sidebarFrameAt = async progress => {
        for (const transition of transitions) transition.currentTime = transition.effect.getTiming().duration * progress
        await nextPaint()
        return Math.round(edge.getBoundingClientRect().left)
      }
      window.finishSidebarTransition = async () => {
        transitions.forEach(transition => transition.finish())
        await nextPaint()
      }
      window.beginDockSlide = leaving => {
        dock.toggleAttribute('data-leaving', leaving)
        const positions = [{ transform: 'translateX(-100%)' }, { transform: 'none' }]
        const slide = dock.animate(leaving ? positions.reverse() : positions, { duration: 280, easing: 'ease-in-out' })
        slide.pause()
        transitions = [slide]
      }
      window.dockBounds = () => {
        const { left, right } = dock.getBoundingClientRect()
        return { left: Math.round(left), right: Math.round(right) }
      }
      window.captionIconCenter = () => {
        const { left, top, width, height } = document.querySelector('[data-workspace-sidebar-toggle] svg').getBoundingClientRect()
        return { x: Math.floor(left + width / 2), y: Math.floor(top + height / 2) }
      }
    </script></body></html>`)
  await build({ stdin: { contents: `
    import { mountWindowsTitlebarLayout } from './src/preload/windows-titlebar'
    mountWindowsTitlebarLayout({ document, ipcRenderer: { invoke: async () => undefined } })
  `, resolveDir: root, loader: 'ts' }, outfile: join(temporary, 'host.js'), bundle: true, platform: 'browser' })
  await writeFile(join(temporary, 'host.html'), `<!doctype html><html><head><style>
    html,body{margin:0;width:100%;height:100%}.dshModes{position:absolute;top:40px;left:280px;right:0;bottom:0}
    ${styles[1]}
  </style></head><body><div class="dshModes"><header class="dshModesHeader">Chat / Work</header></div><script src="host.js"></script></body></html>`)
  const entry = join(temporary, 'main.cjs')
  await build({ stdin: { contents: `
    import assert from 'node:assert/strict'
    import { app, BrowserWindow, WebContentsView } from 'electron'
    import { chatLayoutCss } from './packages/dsh-desktop-enterprise/desktop/chat-layout'
    import { animateEnterpriseContent } from './packages/dsh-desktop-enterprise/desktop/workspace-content-arrival'
    app.setPath('userData', ${JSON.stringify(join(temporary, 'profile'))})
    app.whenReady().then(async () => {
      const win = new BrowserWindow({ width:1080,height:700,show:false,frame:false,
        webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false} })
      await win.loadFile(${JSON.stringify(sidebarFixture)})
      const run = js => win.webContents.executeJavaScript(js)
      const expandedWidth = await run('parseFloat(getComputedStyle(document.body).getPropertyValue("--dsh-workspace-sidebar-width"))')
      const navIcons = await run('Array.from(document.querySelectorAll(".dshWorkspaceRail, .dshWorkspaceDirectory"), nav => { const button = document.createElement("button"); button.className = "dshWorkspaceRoute"; button.innerHTML = "<svg></svg>"; nav.append(button); const width = getComputedStyle(button.firstElementChild).width; button.remove(); return [nav.className, width] })')
      assert.deepEqual(Object.fromEntries(navIcons), { dshWorkspaceDirectory: '16px', dshWorkspaceRail: '21px' })
      const ghost = await run('(() => { const panel = document.createElement("section"); panel.dataset.pluginPanel = ""; const button = document.createElement("button"); button.className = "bg-button-ghost-background"; button.textContent = "Refresh"; panel.append(button); document.body.append(panel); const style = getComputedStyle(button); const result = [style.backgroundColor, style.color]; panel.remove(); return result })()')
      assert.deepEqual(ghost, ['rgba(0, 0, 0, 0)', 'rgb(51, 51, 51)'], 'Plugin toolbar ghost buttons stay neutral')
      const pixel = async (x, y=100) => Array.from((await win.webContents.capturePage({x,y,width:1,height:1})).toBitmap().subarray(0,3))
      let sidebarFrames = 0
      for (const theme of ['light','dark']) {
        await run('document.body.dataset.theme = ' + JSON.stringify(theme))
        for (const scene of ['chat','workspace','board','image','code','agents']) {
          await run('selectSidebarScene(' + JSON.stringify(scene) + ')')
          for (const density of ['compact','expanded']) {
            assert.equal(await run('beginSidebarTransition(' + JSON.stringify(density) + ')'), true)
            for (const progress of [0.25,0.5,0.75]) {
              const edge = await run('sidebarFrameAt(' + progress + ')')
              assert.ok(edge > 60 && edge < expandedWidth, 'The grid must be between its start and end widths')
              const sample = [scene,theme,density,progress].join(' ')
              const sidebar = await pixel(edge - 4)
              const content = await pixel(edge + 300)
              assert.notDeepEqual(sidebar, content, 'Sidebar and content backgrounds must differ: ' + sample)
              if (scene === 'workspace') {
                assert.deepEqual(await pixel(edge - 4, 20), sidebar, 'Caption must cover the moving navigation track: ' + sample)
                assert.deepEqual(await pixel(edge + 4, 20), content, 'Caption must stop at the moving navigation edge: ' + sample)
              } else {
                assert.deepEqual(await pixel(edge + 4), sidebar, 'Gap between sidebars: ' + sample)
              }
              if (scene === 'agents') {
                const dock = await run('dockBounds()')
                assert.equal(dock.left, edge, 'Agent dock must follow the moving grid: ' + sample)
                assert.deepEqual(await pixel(dock.right - 4, 20), sidebar, 'Agent caption must follow the dock: ' + sample)
              } else if (scene !== 'workspace') {
                const right = edge + (scene === 'chat' ? 276 : 260)
                assert.deepEqual(await pixel(right - 4, 20), sidebar, 'Caption must cover the dock: ' + sample)
                assert.deepEqual(await pixel(right + 4, 20), content, 'Caption must end at the dock: ' + sample)
              }
              sidebarFrames++
            }
            await run('finishSidebarTransition()')
          }
        }
        await run('beginSidebarTransition("compact"); finishSidebarTransition()')
        const icon = await run('captionIconCenter()')
        const compactDock = await run('dockBounds()')
        assert.ok(icon.x > compactDock.left && icon.x < compactDock.right, 'The dock caption fill must overlap the test point')
        const iconPixel = await pixel(icon.x, icon.y)
        await run('document.querySelector("[data-workspace-sidebar-toggle]").style.opacity = "0"; nextPaint()')
        assert.notDeepEqual(iconPixel, await pixel(icon.x, icon.y), 'The Team caption button must paint above the dock in ' + theme)
        await run('document.querySelector("[data-workspace-sidebar-toggle]").style.removeProperty("opacity"); nextPaint()')
        await run('beginSidebarTransition("expanded"); finishSidebarTransition()')
        const dockAtRest = await run('dockBounds()')
        for (const leaving of [false,true]) {
          await run('beginDockSlide(' + leaving + ')')
          for (const progress of [0.25,0.5,0.75]) {
            await run('sidebarFrameAt(' + progress + ')')
            const { right } = await run('dockBounds()')
            assert.ok(right > expandedWidth + 4 && right < dockAtRest.right, 'The agent dock must be sliding')
            const sample = [theme,leaving,progress].join(' ')
            assert.deepEqual(await pixel(right - 4, 20), await pixel(right - 4), 'Caption and dock separate mid-slide: ' + sample)
            assert.deepEqual(await pixel(right + 4, 20), await pixel(right + 4), 'Caption must end at the dock edge: ' + sample)
            sidebarFrames++
          }
          await run('finishSidebarTransition()')
        }
      }
      console.log('Checked ' + sidebarFrames + ' rendered sidebar transition frames')
      const workCaption = await run(
        '(() => { document.body.dataset.dshWorkspaceScene = "chat"; delete document.body.dataset.dshWorkspaceNative;' +
        'const toolbar = document.querySelector(".dshWorkspaceToolbar"); toolbar.insertAdjacentHTML("afterbegin", "<span class=dshModeDragHole></span><div data-workspace-right-sidebar-slot><button>Inspector</button></div>");' +
        'toolbar.insertAdjacentHTML("afterend", "<div class=dshModes><div class=dshWorkspaceModePicker><span class=dshChatSegment><button>Work</button></span></div></div>");' +
        'return [toolbar, toolbar.querySelector(".dshModeDragHole"), toolbar.querySelector("[data-workspace-right-sidebar-slot]"), toolbar.querySelector("[data-workspace-right-sidebar-slot] button"), document.querySelector(".dshWorkspaceModePicker"), document.querySelector(".dshChatSegment")].map(e => getComputedStyle(e).webkitAppRegion) })()')
      assert.deepEqual(workCaption, ['drag', 'no-drag', 'none', 'no-drag', 'none', 'no-drag'], 'Only the visible Work caption controls exclude drag input')
      const pluginCaption = await run(
        '(() => { document.body.dataset.dshWorkspaceScene = "workspace";' +
        'const modes = document.querySelector(".dshModes"); modes.innerHTML = "<section id=dsh-panel-work class=dshWorkContent><span class=dshWorkspacePageDrag></span><button>Plugin Action</button><input aria-label=Search></section>";' +
        'return [document.querySelector(".dshWorkspaceToolbar"), modes.querySelector("span"), modes.querySelector("button"), modes.querySelector("input")].map(e => getComputedStyle(e).webkitAppRegion) })()')
      assert.deepEqual(pluginCaption, ['none', 'drag', 'no-drag', 'no-drag'], 'Lifted plugins keep a native drag area and interaction with their own controls')
      const remoteCaption = await run(
        '(() => { document.body.dataset.dshDesktopUi = "dsh"; document.body.dataset.dshWorkspaceScene = "workspace";' +
        'const modes = document.querySelector(".dshModes"); modes.innerHTML = "<section class=dshRemoteContent></section>";' +
        'const toolbar = document.querySelector(".dshWorkspaceToolbar"); const regions = () => [getComputedStyle(modes).marginBlockStart, getComputedStyle(toolbar).webkitAppRegion];' +
        'const windowed = regions(); document.documentElement.dataset.fullscreen = "true"; return [windowed, regions()] })()')
      assert.deepEqual(remoteCaption, [['-50px', 'drag'], ['-32px', 'drag']], 'Remote modules occupy their own caption without an extra host row')
      await win.loadFile(${JSON.stringify(join(temporary, 'host.html'))})
      win.show()
      win.focus()
      const view = new WebContentsView({webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
      win.contentView.addChildView(view)
      view.setBounds({x:200,y:0,width:700,height:600})
      await view.webContents.loadURL('data:text/html,' + encodeURIComponent('<!doctype html><html data-bisheng-surface="desktop" data-dsh-page="apps"><style>body{margin:0}.luokui-app-catalog-heading{display:flex;flex-direction:column;align-items:center;padding-inline:18px}.luokui-app-search{width:220px}</style><main id="root" class="dsh-web-chat luokui-app-catalog" data-catalog="mine"><header class="luokui-app-catalog-heading"><div class="luokui-app-catalog-heading-copy">Recently used</div><input class="luokui-app-search" aria-label="Search apps"></header></main></html>'))
      await view.webContents.insertCSS(chatLayoutCss('darwin'))
      const appHeading = await view.webContents.executeJavaScript('(() => { const h = document.querySelector("header"); const [label, search] = h.children; const center = e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2 }; return { direction: getComputedStyle(h).flexDirection, centerGap: Math.abs(center(search) - center(label)), searchRegion: getComputedStyle(search).webkitAppRegion } })()')
      assert.deepEqual(appHeading, { direction: 'row', centerGap: 0, searchRegion: 'no-drag' })
      view.setBounds({x:420,y:48,width:600,height:560})
      const contentMotion = ${JSON.stringify(contentMotion)}
      await win.webContents.insertCSS(contentMotion)
      await view.webContents.loadURL('data:text/html,' + encodeURIComponent('<!doctype html><main>Enterprise module</main>'))
      view.webContents.focus()
      // The guest can finish loading before macOS marks its window as visible.
      await view.webContents.executeJavaScript('new Promise((resolve,reject) => { if (!document.hidden) return resolve(); const timeout=setTimeout(() => reject(new Error("Enterprise fixture is hidden")),4000); document.addEventListener("visibilitychange", () => { if (!document.hidden) { clearTimeout(timeout); resolve() } }) })')
      const pathname = new URL(view.webContents.getURL()).pathname
      await view.webContents.executeJavaScript('window.arrivals = []; document.body.addEventListener("animationstart", () => window.arrivals.push(document.body.getAnimations()[0]?.effect.getTiming().duration))')
      await animateEnterpriseContent(view.webContents, contentMotion, '/different-route', () => true)
      assert.deepEqual(await view.webContents.executeJavaScript('window.arrivals'), [])
      for (const reduced of [false,true]) {
        for (const contents of [win.webContents, view.webContents]) {
          contents.debugger.attach('1.3')
          await contents.debugger.sendCommand('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:reduced?'reduce':'no-preference'}]})
        }
        const localDuration = await run('(() => { const content=document.querySelector(".dshModesHeader"); content.setAttribute("data-dsh-workspace-arriving", ""); const duration=content.getAnimations()[0]?.effect.getTiming().duration ?? 0; content.removeAttribute("data-dsh-workspace-arriving"); return duration })()')
        assert.equal(localDuration, reduced ? 0 : 160)
        await animateEnterpriseContent(view.webContents, contentMotion, pathname, () => true)
        assert.deepEqual(await view.webContents.executeJavaScript('window.arrivals'), [160])
        assert.equal(await view.webContents.executeJavaScript('document.documentElement.hasAttribute("data-dsh-workspace-arriving")'), false)
        for (const contents of [win.webContents, view.webContents]) contents.debugger.detach()
      }
      console.log('Verified desktop and native enterprise content arrival, route matching and reduced motion')
      let cases = 0
      for (const platform of ['win32','darwin']) {
        await win.webContents.executeJavaScript('document.documentElement.dataset.platform = ' + JSON.stringify(platform))
        const host = await win.webContents.executeJavaScript(
          '({content:getComputedStyle(document.querySelector(".dshModesHeader")).webkitAppRegion,caption:getComputedStyle(document.getElementById("dsh-desktop-windows-drag-region")).webkitAppRegion})')
        assert.equal(host.content, platform === 'darwin' ? 'drag' : 'none', 'content region on ' + platform)
        assert.equal(host.caption, 'drag', 'Windows caption retains its drag region')
        for (const sidebar of [280,0]) for (const zoom of [0.8,1,1.25]) for (const dark of [false,true]) for (const locale of ['en','zh']) {
          view.setBounds({x:sidebar,y:40,width:1080-sidebar,height:660})
          await view.webContents.loadURL('data:text/html,' + encodeURIComponent(
            '<style>body{margin:0;background:'+(dark?'#161616;color:white':'white;color:black')+';font:14px sans-serif}header{height:64px;display:flex;align-items:center;gap:8px;padding:0 16px}button{height:32px}#chat[hidden],#files[hidden]{display:none}</style>' +
            '<main id="chat" class="dsh-chat-surface"><header class="dsh-chat-header"><button id="open">Files</button></header></main>' +
            '<main id="files" hidden><header><button id="back" aria-label="Back"><svg width="16" height="16"><path d="M10 2 4 8l6 6" stroke="currentColor" fill="none"/></svg></button><button id="directory"><span>'+(locale==='zh'?'目录':'Folder')+'</span><svg width="16" height="16"><path d="m3 5 5 5 5-5" stroke="currentColor" fill="none"/></svg></button></header><div id="menu" hidden><button id="parent">Workspace</button></div><div id="path">Workspace / Folder</div></main>' +
            '<script>const files=document.getElementById("files"),chat=document.getElementById("chat"),menu=document.getElementById("menu");document.getElementById("open").onclick=()=>{chat.hidden=true;files.hidden=false};document.getElementById("directory").onclick=()=>{menu.hidden=!menu.hidden};document.getElementById("back").onclick=()=>{document.getElementById("path").textContent="Workspace"};document.getElementById("parent").onclick=()=>{document.getElementById("path").textContent="Workspace";menu.hidden=true}</script>'))
          await view.webContents.insertCSS(chatLayoutCss(platform))
          view.webContents.setZoomFactor(zoom)
          const region = await view.webContents.executeJavaScript('getComputedStyle(document.querySelector(".dsh-chat-header")).webkitAppRegion')
          assert.equal(region, platform === 'darwin' ? 'drag' : 'none', 'embedded header on ' + platform)
          win.focus(); view.webContents.focus()
          const click = async selector => {
            await view.webContents.executeJavaScript('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
            const point = await view.webContents.executeJavaScript('(()=>{const r=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()')
            point.x = Math.round(point.x * zoom); point.y = Math.round(point.y * zoom)
            view.webContents.sendInputEvent({type:'mouseDown',...point,button:'left',clickCount:1})
            view.webContents.sendInputEvent({type:'mouseUp',...point,button:'left',clickCount:1})
            await new Promise(r=>setTimeout(r,50))
          }
          console.log('SCENARIO', platform, sidebar, zoom, dark, locale)
          await click('#open')
          assert.equal(await view.webContents.executeJavaScript('document.getElementById("files").hidden'), false)
          await click('#directory svg')
          assert.equal(await view.webContents.executeJavaScript('document.getElementById("menu").hidden'), false)
          await click('#parent')
          assert.equal(await view.webContents.executeJavaScript('document.getElementById("path").textContent'), 'Workspace')
          await view.webContents.executeJavaScript('document.getElementById("path").textContent="Workspace / Folder"')
          await click('#back svg')
          assert.equal(await view.webContents.executeJavaScript('document.getElementById("path").textContent'), 'Workspace')
          cases++
        }
      }
      console.log(JSON.stringify({cases,hostPlatform:process.platform,electron:process.versions.electron,windowsAcceptance:process.platform==='win32'}))
      view.webContents.close(); win.destroy(); app.exit(0)
    }).catch(error=>{console.error(error);app.exit(1)})
  `, resolveDir: root, loader: 'ts' }, outfile: entry, bundle: true, platform: 'node', format: 'cjs', external: ['electron'] })
  const environment = { ...process.env }
  delete environment.ELECTRON_RUN_AS_NODE
  const child = spawn(createRequire(import.meta.url)('electron'), [entry], {
    env: environment, stdio: 'inherit', signal: AbortSignal.timeout(60_000)
  })
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve) })
  assert.equal(code, 0, 'Workspace navigation fixture failed')
} finally {
  await rm(temporary, { recursive: true, force: true })
}
