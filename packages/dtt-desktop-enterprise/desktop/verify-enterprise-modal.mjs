import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

// Native view/IPC regression with local semantic portal fixtures and an isolated profile.
// Run on Windows for platform acceptance; other hosts report their actual platform.
const root = resolve(import.meta.dirname, '../../..')
const output = resolve(process.argv.slice(2).find(argument => !argument.startsWith('--')) || 'outputs/enterprise-modal')
const bundleOnly = process.argv.includes('--bundle-only')
const settingsOnly = process.argv.includes('--settings-only')
const detailsOnly = process.argv.includes('--details-only')
const temporary = await mkdtemp(join(tmpdir(), 'dsh-modal-'))
await mkdir(output, { recursive: true })
const html = `<!doctype html><html><head><style>
*{box-sizing:border-box}body{margin:0;background:#fff;color:#222;font:15px sans-serif}
#root{height:100vh;background:#fff;padding:30px}button{padding:8px 20px;margin:8px}
.w-screen{width:100vw}
#layout-center{margin:auto;width:4px}
.mask{position:fixed;inset:0;background:transparent;z-index:100}
[role=dialog],[role=alertdialog]{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,90vw);background:white;padding:24px;border-radius:12px;z-index:101;box-shadow:0 5px 18px #0003}
</style></head><body><main id="root"><div class="dsh-web-chat w-screen"><div id="layout-center"></div><h2>Tools and skills · local fixture</h2><button id="upload">Upload skill</button><p>The page keeps its original content bounds.</p></div></main><script>
window.maskClicks=0;window.pageClicks=0;
document.querySelector('#upload').onclick=()=>openModal();
document.querySelector('#root').onclick=()=>window.pageClicks++;
window.openModal=(nested=false)=>{const portal=document.createElement('section');portal.className='portal';
portal.innerHTML='<div class="mask dsh-knowledge-overlay"></div><div role="'+(nested?'alertdialog':'dialog')+'" aria-modal="true" data-state="open"><h3>'+(nested?'Confirm action':'Upload skill')+'</h3><p>Local presentation fixture</p><button class="close">Cancel</button><button class="nested">Confirm</button></div>';
document.body.append(portal);portal.querySelector('.close').onclick=()=>portal.remove();portal.querySelector('.nested').onclick=()=>openModal(true);
portal.querySelector('.mask').onclick=()=>{window.maskClicks++;portal.remove()};portal.querySelector('.close').focus()};
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelector('.portal:last-child')?.remove()});
</script></body></html>`
const hostHTML = `<body style="margin:0;background:#f6f7f8;font:15px sans-serif">
<aside style="width:280px;padding:40px 20px">Conversation list<button onclick="window.sidebarClicks++">New conversation</button></aside>
<div id="settings" role="dialog" aria-modal="true" hidden style="position:fixed;inset:0;z-index:1000;background:#0006">
<button id="settings-close" style="position:absolute;top:160px;left:480px;background:white" onclick="window.settingsClicks++">Close</button>
</div><script>window.sidebarClicks=0;window.settingsClicks=0</script>`
const settingsHTML = `<body>Enterprise settings<script>
window.dshChatPresentation.reportSettings(location.pathname.split('/').at(-1))
</script></body>`
const channelHTML = `<!doctype html><html data-bisheng-surface="desktop"><head><style>
:root{--bg-page:255 255 255;--border-base:210 211 212}body{margin:0}
.dsh-web-chat{padding:16px;background:rgb(var(--bg-page));min-height:100vh;box-sizing:border-box}
.text-title{font-size:32px;line-height:40px}.border-b-2{border-bottom:2px solid #888}
.channel-test-row{position:relative;display:flex;align-items:center;font-family:sans-serif}
.pt-5{padding-top:20px}
.channel-test-switcher{display:flex;align-items:center;flex:1;min-width:0}
.channel-test-centered{position:absolute;left:50%;transform:translateX(-50%);display:flex;justify-content:center}
.flex-1{flex:1}.channel-test-back{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:32px;height:32px;flex:none;margin:0;padding:0;border:0}
.channel-test-filters,.channel-test-actions,.channel-test-filters>.ml-auto{display:flex;align-items:center;gap:12px}
.channel-test-filters>.ml-auto{margin-left:auto}.channel-test-filters button,.channel-test-actions button{height:32px}
.border-b{border-bottom:1px solid #888;margin-top:2px}iframe{width:100%;height:240px}
</style></head><body data-dsh-chat-theme="dark"><div id="root"><main class="dsh-web-chat">
<header hidden><h1 data-module-home-title>Subscriptions</h1></header>
<div class="space-y-4 pt-5">
<div><div class="channel-test-row relative"><button class="channel-test-back size-8" aria-label="Back"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8l4-4v3h6v2H7v3z" fill="currentColor"/></svg></button>
<div class="channel-test-switcher h-10 gap-6"><div class="channel-test-centered"><span class="text-title text-[32px] leading-[40px]" style="font-family:serif">Channel title</span></div><span class="min-w-0 flex-1" aria-hidden="true"></span><div class="channel-test-actions shrink-0 gap-3" id="channel-actions"><button>Share</button><button>More</button></div></div></div></div>
<div class="channel-test-filters"><div class="ml-auto"><button>Search</button><button class="min-w-[140px]">All sources</button><button id="unread-only">Unread only</button></div></div></div>
<div class="border-b-2 border-text-2">Original page · Share · Full screen</div>
<div aria-hidden="true" class="border-b border-text-2"></div>
<iframe srcdoc="<html><head><style>html,body{background:#fff !important}</style></head><body><h2>Article</h2><p>Reading area</p></body></html>"></iframe>
</main></div></body></html>`
try {
  await build({ entryPoints: [join(root, 'packages/dsh-desktop-enterprise/desktop/preload/enterprise-chat.ts')], outfile: join(temporary, 'preload/enterprise-chat.cjs'), bundle: true, platform: 'node', format: 'cjs', external: ['electron'] })
  await build({ stdin: { contents: `
    import assert from 'node:assert/strict'
    import { createServer } from 'node:http'
    import { writeFile } from 'node:fs/promises'
    import { app, BrowserWindow, webContents } from 'electron'
    import { EnterpriseChatView } from '../../dsh-desktop-enterprise/desktop/chat-view'
    app.setPath('userData', ${JSON.stringify(join(temporary, 'profile'))})
    const pause = () => new Promise(r => setTimeout(r, 30))
    async function until(check) { for(let i=0;i<150;i++){if(await check())return;await pause()}throw new Error('Presentation timed out: '+check) }
    app.whenReady().then(async()=>{
      const server=createServer((req,res)=>{
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
        res.end(req.url.startsWith('/workspace/settings/') ? ${JSON.stringify(settingsHTML)} : req.url.startsWith('/workspace/channel') ? ${JSON.stringify(channelHTML)} : ${JSON.stringify(html)})
      })
      await new Promise(r=>server.listen(0,'127.0.0.1',r))
      const base='http://127.0.0.1:'+server.address().port
      const window=new BrowserWindow({width:1084,height:998,show:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
      await window.loadURL('data:text/html,'+encodeURIComponent(${JSON.stringify(hostHTML)}))
      const enterprise={snapshot:()=>({connected:true,connectionKey:'fixture'}),subscribe:()=>()=>{},webSession:async()=>({base,cookieName:'fixture',cookie:'fixture',expiresAt:Date.now()+300000})}
      const host=new EnterpriseChatView(enterprise,line=>{if(line.includes('failed'))console.error(line)})
      const results=[]
      try {
        for(const size of ${JSON.stringify(settingsOnly || detailsOnly ? [] : [900, 1084])})for(const zoom of [0.8,1,1.25])for(const theme of ['light','dark']){
          window.setSize(size,998)
          window.webContents.setZoomFactor(zoom)
          const [width,height]=window.getContentSize()
          const bounds={x:280/zoom,y:40/zoom,width:(width-280)/zoom,height:(height-40)/zoom}
          const presentation={visible:true,theme,bounds}
          host.present(window,presentation)
          await until(()=>host.snapshot().phase==='ready')
          const wc=webContents.getAllWebContents().find(w=>w!==window.webContents&&w.getURL().startsWith(base))
          assert.ok(wc)
          wc.setZoomFactor(zoom)
          await wc.loadURL(base+'/workspace/knowledge')
          await until(()=>host.snapshot().phase==='ready')
          host.present(window,presentation)
          const view=window.contentView.children[0]
          const region={x:280,y:40,width:width-280,height:height-40}
          assert.deepEqual(view.getBounds(),region)
          const before=await wc.executeJavaScript('JSON.stringify(document.querySelector("#root").getBoundingClientRect())')
          const center = async () => (await wc.executeJavaScript('document.querySelector("#layout-center").getBoundingClientRect().x + 2')) * zoom + view.getBounds().x
          const beforeCenter = await center()
          const rootLeft = () => wc.executeJavaScript('document.querySelector("#root").getBoundingClientRect().x')
          host.present(window,{...presentation,coveredLeft:96/zoom})
          await until(async()=>Math.abs((await rootLeft())*zoom+96)<1)
          assert.deepEqual(view.getBounds(),{...region,x:376,width:region.width-96})
          assert.ok(Math.abs((await center())-beforeCenter)<1)
          host.present(window,presentation)
          await until(async()=>Math.abs(await rootLeft())<1)
          assert.deepEqual(view.getBounds(),region)
          await wc.executeJavaScript('openModal()')
          await until(()=>view.getBounds().x===0)
          await until(async()=>Math.abs((await rootLeft())*zoom-280)<1)
          assert.deepEqual(view.getBounds(),{x:0,y:0,width,height})
          const geometry=await wc.executeJavaScript('(()=>{const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}};return {root:rect("#root"),mask:rect(".mask"),dialog:rect("[role=dialog]"),hit:document.elementFromPoint(30,100).className}})()')
          const close=(a,b)=>assert.ok(Math.abs(a-b)<1, a+' != '+b)
          close(geometry.root.x*zoom,280);close(geometry.root.y*zoom,40)
          close(geometry.root.width,JSON.parse(before).width);close(geometry.root.height,JSON.parse(before).height)
          close(geometry.mask.width*zoom,width);close(geometry.mask.height*zoom,height)
          close((geometry.dialog.x+geometry.dialog.width/2)*zoom,width/2)
          assert.equal(geometry.hit,'mask dsh-knowledge-overlay')
          assert.equal(await wc.executeJavaScript('getComputedStyle(document.querySelector(".mask")).backgroundColor'), 'rgba(0, 0, 0, 0)')
          await wc.executeJavaScript('openModal(true)')
          await wc.executeJavaScript('document.querySelector(".portal:last-child").remove()')
          await pause();assert.equal(view.getBounds().x,0)
          if(size===1084&&zoom===1&&theme==='light')await writeFile(${JSON.stringify(join(output, 'window-modal.png'))},(await wc.capturePage()).toPNG())
          wc.sendInputEvent({type:'mouseDown',x:30,y:100,button:'left',clickCount:1})
          wc.sendInputEvent({type:'mouseUp',x:30,y:100,button:'left',clickCount:1})
          await until(()=>view.getBounds().x===280)
          assert.equal(await wc.executeJavaScript('window.maskClicks'),1)
          assert.equal(await window.webContents.executeJavaScript('window.sidebarClicks'),0)
          await wc.executeJavaScript('openModal()');await until(()=>view.getBounds().x===0)
          wc.sendInputEvent({type:'keyDown',keyCode:'Escape'});wc.sendInputEvent({type:'keyUp',keyCode:'Escape'})
          await until(()=>view.getBounds().x===280)
          assert.deepEqual(view.getBounds(),region)
          results.push({size,zoom,theme,geometry});console.log('PASS native portal width='+size+' zoom='+zoom+' theme='+theme)
        }
        if (!${settingsOnly} && process.platform === 'win32') {
          const palette = {surface:[34,35,35],raised:[53,54,56],strong:[97,102,107],labelPrimary:[249,250,251],labelSecondary:[207,211,214],labelTertiary:[173,178,184],borderBase:[71,71,73],borderDeep:[85,85,87]}
          window.webContents.setZoomFactor(1)
          host.present(window,{visible:true,theme:'light',bounds:{x:240,y:40,width:640,height:700}})
          await until(()=>host.snapshot().phase==='ready')
          const view = window.contentView.children[0], wc = view.webContents
          wc.setZoomFactor(1)
          for (const width of [1440, 1084, 900]) for (const theme of ['light', 'dark']) {
            window.setSize(width, 800)
            const [w,h] = window.getContentSize()
            const bounds = {x:240,y:40,width:w-240,height:h-40}
            const presentation = {visible:true,theme,bounds,palette}
            host.present(window,presentation)
            for (const route of ['capabilities', 'square']) {
              await wc.loadURL(base+'/workspace/'+route)
              host.present(window,presentation)
              await wc.executeJavaScript('window.detailResizes=0; addEventListener("resize",()=>window.detailResizes++); document.querySelector("#upload").click()')
              await until(()=>wc.executeJavaScript('document.activeElement?.className === "close"'))
              await pause()
              assert.deepEqual(view.getBounds(),bounds)
              const shot = route+'-'+theme+'-'+width+'.png'
              await writeFile(${JSON.stringify(output)}+'/'+shot,(await wc.capturePage()).toPNG())
              wc.sendInputEvent({type:'keyDown',keyCode:'Escape'})
              wc.sendInputEvent({type:'keyUp',keyCode:'Escape'})
              await until(()=>wc.executeJavaScript('!document.querySelector("[role=dialog]")'))
              await pause()
              assert.deepEqual(view.getBounds(),bounds)
              assert.equal(await wc.executeJavaScript('window.detailResizes'),0)
              results.push({route,theme,width,shot,bounds})
            }
            await wc.loadURL(base+'/workspace/channel/fixture')
            host.present(window,presentation)
            await until(()=>wc.executeJavaScript('getComputedStyle(document.querySelector(".text-title")).fontSize === "14px"'))
            const reader = await wc.executeJavaScript(\`(() => {
              const frame = document.querySelector('iframe')
              const doc = frame.contentDocument
              const toolbar = document.querySelector('.border-b-2')
              const title = document.querySelector('.text-title')
              const titleStyle = getComputedStyle(title)
              const outerTitle = getComputedStyle(document.querySelector('[data-module-home-title]'))
              const back = document.querySelector('.channel-test-back').getBoundingClientRect()
              const channel = title.getBoundingClientRect()
              const actions = document.querySelector('#channel-actions').getBoundingClientRect()
              const unread = document.querySelector('#unread-only').getBoundingClientRect()
              return {body:getComputedStyle(document.querySelector('main')).backgroundColor,frame:getComputedStyle(frame).backgroundColor,inner:frame.contentWindow.getComputedStyle(doc.documentElement).backgroundColor,divider:parseFloat(getComputedStyle(toolbar).borderBottomWidth),gap:getComputedStyle(document.querySelector('.border-b')).display,frameDisplay:getComputedStyle(frame).display,spacing:frame.getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom, titleGap:channel.left-back.right, titleAligned:Math.abs(channel.y+channel.height/2-back.y-back.height/2)<1, titleMatches:titleStyle.fontSize===outerTitle.fontSize && titleStyle.fontWeight===outerTitle.fontWeight && titleStyle.lineHeight===outerTitle.lineHeight && titleStyle.fontFamily===getComputedStyle(document.querySelector('.channel-test-row')).fontFamily, actionsAlign:Math.abs(actions.y+actions.height/2-unread.y-unread.height/2)<1, actionsGap:actions.left-unread.right, separateRows:channel.bottom<=actions.top}
            })()\`)
            assert.equal(reader.body,reader.frame)
            assert.equal(reader.inner,reader.body)
            assert.ok(reader.divider > 0 && reader.divider <= 1)
            assert.equal(reader.gap,'none')
            assert.equal(reader.frameDisplay,'block')
            assert.ok(Math.abs(reader.spacing) < 0.1)
            assert.ok(Math.abs(reader.titleGap) < 0.1)
            assert.ok(reader.titleAligned && reader.titleMatches && reader.actionsAlign && reader.separateRows)
            assert.equal(await wc.executeJavaScript('getComputedStyle(document.querySelector(".space-y-4.pt-5")).paddingTop'), '0px')
            assert.deepEqual(await wc.executeJavaScript('(() => { const button = document.querySelector(".channel-test-back"); const icon = button.querySelector("svg"); return [getComputedStyle(button).marginInlineStart, getComputedStyle(icon).insetInlineStart] })()'), ['-11px', 'auto'])
            assert.ok(Math.abs(reader.actionsGap - 8) < 0.1)
            const shot = 'channel-'+theme+'-'+width+'.png'
            await pause()
            await writeFile(${JSON.stringify(output)}+'/'+shot,(await wc.capturePage()).toPNG())
            results.push({route:'channel',theme,width,shot,...reader})
            await wc.executeJavaScript(\`(() => {
              const drawer = document.createElement('aside')
              drawer.dataset.slot = 'sheet-content'
              drawer.className = 'right-0 border-l sm:max-w-[1000px]'
              drawer.style.cssText = 'position:fixed;inset:0 0 0 auto;width:65%;color:inherit'
              const style = document.createElement('style')
              style.textContent = '.border-l{border-left:2px solid white;background-color:#f0f0f0}'
              document.head.append(style)
              drawer.innerHTML = '<div data-slot="sheet-header" style="padding:24px"><h2 data-slot="sheet-title">Channel preview</h2><button id="close-preview">Close</button></div>'
              document.body.append(drawer)
              drawer.querySelector('button').onclick = () => {
                drawer.dataset.state = 'closed'
                drawer.replaceChildren()
                drawer.animate([{transform:'translateX(0)'},{transform:'translateX(100%)'}],{duration:300,fill:'both'}).pause()
              }
            })()\`)
            const drawer = await wc.executeJavaScript(\`(() => {
              const drawer = document.querySelector('[data-slot=sheet-content]')
              const style = getComputedStyle(drawer)
              const bounds = drawer.getBoundingClientRect()
              const button = drawer.querySelector('button').getBoundingClientRect()
              return {border:style.borderLeftWidth,background:style.backgroundColor,left:bounds.left,right:bounds.right,viewport:innerWidth,clickable:document.elementFromPoint(button.x+button.width/2,button.y+button.height/2)?.id === 'close-preview'}
            })()\`)
            assert.equal(drawer.border, '0px')
            assert.equal(drawer.background, reader.body)
            assert.ok(drawer.left >= 0 && drawer.right <= drawer.viewport + 1)
            assert.equal(drawer.clickable, true)
            const previewShot = 'channel-preview-'+theme+'-'+width+'.png'
            await writeFile(${JSON.stringify(output)}+'/'+previewShot,(await wc.capturePage()).toPNG())
            results.push({route:'channel-preview',theme,width,shot:previewShot,...drawer})
            await wc.executeJavaScript('document.querySelector("#close-preview").click()')
            const exitFrames = []
            for (const time of [0, 100, 220]) {
              const frame = await wc.executeJavaScript(\`(() => {
                const drawer = document.querySelector('[data-slot=sheet-content][data-state=closed]')
                drawer.getAnimations()[0].currentTime = \${time}
                const style = getComputedStyle(drawer)
                return {border:style.borderLeftWidth,background:style.backgroundColor,empty:drawer.childElementCount === 0}
              })()\`)
              assert.deepEqual(frame,{border:'0px',background:reader.body,empty:true})
              const shot = 'channel-preview-exit-'+theme+'-'+width+'-'+time+'.png'
              await writeFile(${JSON.stringify(output)}+'/'+shot,(await wc.capturePage()).toPNG())
              exitFrames.push({time,shot,...frame})
            }
            results.push({route:'channel-preview-exit',theme,width,exitFrames})
            console.log('PASS detail views width='+width+' theme='+theme)
          }
        }
        window.webContents.setZoomFactor(1)
        const region={x:280,y:40,width:680,height:720}
        const presentation={visible:true,theme:'light',bounds:region}
        host.present(window,presentation)
        await until(()=>host.snapshot().phase==='ready')
        const view=window.contentView.children[0]
        const contents=view.webContents
        contents.setZoomFactor(1)
        const setDialog=async open=>window.webContents.executeJavaScript('document.querySelector("#settings").hidden='+!open)
        for(const path of ${JSON.stringify(detailsOnly ? [] : ['/workspace/c/new','/workspace/knowledge','/workspace/apps'])}){
          await contents.loadURL(base+path)
          host.present(window,presentation)
          await contents.executeJavaScript(\`(() => {
            document.body.insertAdjacentHTML('beforeend','<div style="height:2000px"></div><input id="draft">')
            document.querySelector('#draft').value='retained draft'
            window.scrollTo(0,123)
            const patch=document.createElement('div')
            patch.style.cssText='position:fixed;left:20px;top:20px;width:60px;height:60px;background:rgb(250,0,0)'
            document.body.append(patch)
          })()\`)
          await pause()
          let navigations=0
          const countNavigation=()=>navigations++
          contents.on('did-start-navigation',countNavigation)
          await setDialog(true)
          host.present(window,{...presentation,visible:false,backdrop:true})
          await until(()=>!view.getVisible())
          const pixel=await window.webContents.capturePage({x:region.x+40,y:region.y+40,width:1,height:1})
          const [blue,green,red]=pixel.toBitmap()
          assert.ok(red>100&&red<200&&green<20&&blue<20, 'Expected the enterprise page beneath the dimmed host settings mask')
          const modalButton=await window.webContents.executeJavaScript('document.elementFromPoint(490,168).id')
          assert.equal(modalButton,'settings-close')
          const settingsBounds={x:510,y:260,width:380,height:420}
          host.present(window,{...presentation,bounds:settingsBounds,backdrop:true,settings:'my-tasks'})
          await until(()=>host.snapshot().settingsReady)
          const settings=window.contentView.children[1]
          assert.equal(settings.getVisible(),true)
          assert.deepEqual(settings.getBounds(),settingsBounds)
          assert.equal(settings.webContents.session,contents.session)
          await setDialog(false)
          host.present(window,presentation)
          assert.equal(view.getVisible(),true)
          assert.equal(window.contentView.children.length,1)
          assert.equal(contents.getURL(),base+path)
          assert.deepEqual(await contents.executeJavaScript('[document.querySelector("#draft").value,window.scrollY]'),['retained draft',123])
          assert.equal(navigations,0)
          contents.off('did-start-navigation',countNavigation)
          console.log('PASS desktop settings preserves '+path)
        }
        await writeFile(${JSON.stringify(join(output, 'native-results.json'))},JSON.stringify({platform:process.platform,electron:process.versions.electron,fixture:'local semantic body portals',results},null,2))
      }finally{host.dispose();window.destroy();server.close()}
      app.exit(0)
    }).catch(error=>{console.error(error);app.exit(1)})
  `, resolveDir: import.meta.dirname, loader: 'ts' }, outfile: join(temporary, 'main/index.mjs'), bundle: true, platform: 'node', format: 'esm', external: ['electron'], banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" } })
  if (bundleOnly) {
    console.log('Bundled the production enterprise view and preload for the isolated modal fixture')
  } else {
    const env = { ...process.env, DSH_HOME: join(temporary, 'harness') }
    delete env.ELECTRON_RUN_AS_NODE
    const child = spawn(createRequire(import.meta.url)('electron'), [join(temporary, 'main/index.mjs')], { env, stdio: 'inherit', signal: AbortSignal.timeout(60_000) })
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve) })
    assert.equal(code, 0, 'Native modal verification failed')
  }
} finally { await rm(temporary, { recursive: true, force: true }) }
