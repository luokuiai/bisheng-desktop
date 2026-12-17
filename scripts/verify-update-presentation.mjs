import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

// Exercise the actual manager, settings IPC bridge and built production preload.
// Only account notifications and the remote updater transport are controlled.
const root = resolve(import.meta.dirname, '..')
const temporary = await mkdtemp(join(tmpdir(), 'dsh-update-presentation-'))
const evidence = resolve(process.env.DSH_UPDATE_EVIDENCE ?? join(root, '.ui-verify', 'updates'))
const preload = resolve(process.env.DSH_UPDATE_PRELOAD ?? join(root, 'out/preload/app.cjs'))
await mkdir(join(evidence, 'shots'), { recursive: true })
try {
  await writeFile(join(temporary, 'updater.cjs'), `
    const { EventEmitter } = require('node:events')
    exports.WindowsUpdater = class extends EventEmitter {
      constructor() { super(); globalThis.updateFixtureTransport = this }
      setFeedURL() {}
      async checkForUpdates() {
        this.emit('checking-for-update')
        await new Promise(resolve => setTimeout(resolve, 100))
        this.emit('update-available', { version: '1.2.0' })
      }
      async downloadUpdate() {
        await new Promise((resolve, reject) => {
          globalThis.completeFixtureDownload = () => {
            this.emit('update-downloaded', { version: '1.2.0' })
            resolve(['installer.exe'])
          }
          globalThis.failFixtureDownload = reject
        })
      }
      async installDownloadedUpdate() {
        throw new Error('Fixture install stop')
      }
    }
  `)
  await build({ entryPoints: [join(root, 'src/main/update/update-manager.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: join(temporary, 'manager.cjs'), external: ['electron', 'electron-updater'], plugins: [{ name: 'controlled-transport', setup(plugin) {
    plugin.onResolve({ filter: /\.\/windows-updater$/ }, () => ({ path: join(temporary, 'updater.cjs') }))
  } }] })
  await writeFile(join(temporary, 'package.json'), JSON.stringify({ name: 'update-ui-verification', version: '1.1.9', dshDesktopUpdatesEnabled: true, dshDesktopUpdateSource: 'enterprise' }))
  const themeSource = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-theme/lib/client.js'), 'utf8')
  const themeDeclaration = themeSource.match(/var design_platform_css_default = ("[^\n]+");/)
  assert.ok(themeDeclaration, 'Installed Harness theme tokens')
  const html = `<!doctype html><html lang="zh"><head><meta charset="UTF-8"><style>
    ${JSON.parse(themeDeclaration[1])}
    body{margin:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:system-ui}
    [role=dialog]{position:fixed;inset:10% 12%;padding:32px;border-radius:24px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2)}
    button{font:inherit;padding:8px 12px}h2{margin-top:0}
  </style></head><body><div data-dsh-sidebar-root></div>
  <section role="dialog" aria-modal="true" aria-label="设置"><h2>关于与帮助</h2><p>TanTan-AI 版本 1.1.9</p><button id="check">检查更新</button></section>
  <script>document.getElementById('check').onclick=()=>window.dshDesktopEnterprise.settingsAction('check-for-updates')</script></body></html>`
  await writeFile(join(temporary, 'main.cjs'), `
    const assert = require('node:assert/strict')
    const { app, BrowserWindow, ipcMain, nativeTheme, protocol } = require('electron')
    const { writeFile } = require('node:fs/promises')
    const { join } = require('node:path')
    app.setPath('userData', ${JSON.stringify(join(temporary, 'profile'))})
    Object.defineProperty(app, 'isPackaged', { value: true })
    app.getAppPath = () => ${JSON.stringify(temporary)}
    app.getVersion = () => '1.1.9'
    protocol.registerSchemesAsPrivileged([{ scheme: 'dsh-app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
    const manager = require('./manager.cjs'), results = [], evidence = ${JSON.stringify(evidence)}
    let currentLocale = 'zh'
    let releaseInstall
    app.whenReady().then(async () => {
      protocol.handle('dsh-app', () => new Response(${JSON.stringify(html)}, { headers: { 'content-type': 'text/html; charset=utf-8' } }))
      ipcMain.on('dsh:storage-load-sync', event => { event.returnValue = {} })
      for (const channel of ['desktop-titlebar:set-theme', 'harness:renderer-healthy', 'dsh-desktop:locale-bootstrap', 'dsh-desktop:mobile-status', 'dsh-desktop:safe-mode-frame']) ipcMain.handle(channel, () => ({}))
      manager.registerUpdateHandlers({ locale: () => currentLocale, assertTrusted: () => {} })
      ipcMain.handle('enterprise:settings-action', (_event, action) => {
        assert.equal(action, 'check-for-updates')
        return manager.checkForUpdates(true)
      })
      const win = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: {
        preload: ${JSON.stringify(preload)}, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
      } })
      await win.loadURL('dsh-app://app/index.html')
      const js = code => win.webContents.executeJavaScript(code)
      const settle = () => js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
      win.webContents.debugger.attach('1.3')
      const shadow = async code => {
        const { root } = await win.webContents.debugger.sendCommand('DOM.getDocument', { depth: -1, pierce: true })
        const find = node => node.attributes?.includes('dsh-desktop-update-root') ? node : [...(node.children ?? []), ...(node.shadowRoots ?? [])].map(find).find(Boolean)
        const node = find(root)
        assert.ok(node?.shadowRoots?.[0], 'Actual production update shadow DOM')
        const { object } = await win.webContents.debugger.sendCommand('DOM.resolveNode', { nodeId: node.shadowRoots[0].nodeId })
        const result = await win.webContents.debugger.sendCommand('Runtime.callFunctionOn', { objectId: object.objectId,
          functionDeclaration: 'function(){' + code + '}', returnByValue: true, userGesture: true })
        assert.equal(result.exceptionDetails, undefined, 'Shadow DOM action')
        return result.result.value
      }
      const visible = () => js('document.getElementById("dsh-desktop-update-root").checkVisibility()')
      const luminance = rgb => {
        const values = rgb.match(/[\\d.]+/g).slice(0,3).map(Number).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
        return values[0] * .2126 + values[1] * .7152 + values[2] * .0722
      }
      const close = async () => {
        const closedButton = await shadow('const btn = this.querySelector(".dialog-close"); if (btn) { btn.click(); return true } return false')
        if (!closedButton) await js('window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))')
        await settle()
        assert.equal(await visible(), false)
      }
      let connected = false, listener
      const snapshot = () => ({ connected, base: 'https://updates.example.com/', connectionKey: 'k1' })
      manager.startUpdateManager({
        prepareToInstall: () => new Promise(resolve => { releaseInstall = resolve })
      })
      manager.bindEnterpriseUpdateAccount({ snapshot, subscribe(fn) { listener = fn; return () => {} } })
      connected = true; listener(snapshot())
      await manager.checkForUpdates()
      console.log('Initial update status:', JSON.stringify(manager.getUpdateStatus()))
      assert.equal(await visible(), true, 'Login offers an update automatically')
      for (const locale of ['zh', 'en']) {
        currentLocale = locale
        await js('document.documentElement.lang=' + JSON.stringify(locale))
        win.webContents.send('desktop:ui-locale', locale)
        for (const theme of ['light', 'dark']) {
          nativeTheme.themeSource = theme
          await js('document.body.toggleAttribute("data-ds-dark-theme",' + (theme === 'dark') + ');document.documentElement.style.colorScheme=' + JSON.stringify(theme))
          for (const [width, height] of [[1280,800],[1024,700],[800,600]]) {
            win.setSize(width, height)
            await settle()
            if (await visible()) await close()
            await js('document.getElementById("check").click()')
            await settle()
            assert.equal(await visible(), true, 'Manual result survives a previous dismissal')
            assert.equal(manager.getUpdateStatus().phase, 'available')
            const audit = await shadow(
              'const card=this.querySelector(".card"), r=card.getBoundingClientRect(), style=getComputedStyle(card);' +
              'return {text:card.textContent,background:style.backgroundColor,color:style.color,overflow:document.documentElement.scrollWidth>innerWidth,' +
              'issues:Array.from(this.querySelectorAll("button"),b=>{const q=b.getBoundingClientRect();return {label:b.textContent,' +
              'overflow:q.left<0||q.right>innerWidth||q.bottom>innerHeight,clipped:b.scrollWidth>b.clientWidth,' +
              'covered:!b.contains(this.elementFromPoint(q.x+q.width/2,q.y+q.height/2)),small:q.width<24||q.height<24}}).filter(b=>b.overflow||b.clipped||b.covered||b.small),' +
              'bounds:{x:r.x,y:r.y,width:r.width,height:r.height},cardOverflow:r.left<0||r.right>innerWidth||r.bottom>innerHeight}'
            )
            assert.ok(audit.text.includes('1.2.0'))
            assert.ok(audit.text.includes(locale === 'zh' ? '检测到新版本' : 'New version'))
            assert.equal(audit.overflow, false)
            assert.equal(audit.cardOverflow, false)
            assert.deepEqual(audit.issues, [])
            const levels = [audit.background, audit.color].map(luminance).sort((a,b) => a-b)
            audit.contrast = (levels[1]+.05)/(levels[0]+.05)
            assert.ok(audit.contrast >= 4.5, 'Update headline contrast: ' + audit.contrast)
            await writeFile(join(evidence, 'shots', locale+'-'+theme+'-'+width+'x'+height+'.png'), (await win.webContents.capturePage()).toPNG())
            const transfer = manager.downloadAvailableUpdate()
            await settle()
            assert.equal(await shadow('return this.querySelector("[role=progressbar]").hasAttribute("aria-valuenow")'), false, 'Unknown transfer size does not claim a percentage')
            audit.progress = []
            for (const percent of [0, 42.5, 100]) {
              globalThis.updateFixtureTransport.emit('download-progress', { percent })
              await settle()
              const progress = await shadow('const p=this.querySelector("[role=progressbar]"),r=p.getBoundingClientRect(),f=p.firstElementChild.getBoundingClientRect(),c=this.querySelector(".card").getBoundingClientRect();return {value:Number(p.getAttribute("aria-valuenow")),label:p.getAttribute("aria-label"),width:r.width,fillWidth:f.width,height:r.height,bottomGap:c.bottom-r.bottom,leftGap:r.left-c.left,rightGap:c.right-r.right}')
              assert.equal(progress.value, percent)
              assert.equal(progress.label, locale === 'zh' ? '更新下载进度' : 'Update download progress')
              assert.ok(Math.abs(progress.height-4) < .1, 'Four pixel progress track')
              assert.ok(Math.abs(progress.fillWidth-progress.width*percent/100) < 1, 'Actual percentage matches rendered width')
              assert.ok(progress.bottomGap >= 0 && progress.bottomGap <= 1.1, 'Progress is attached to the card bottom edge')
              assert.ok(progress.leftGap >= 0 && progress.leftGap <= 1.1 && progress.rightGap >= 0 && progress.rightGap <= 1.1, 'Progress spans the card interior')
              await writeFile(join(evidence,'shots','progress-'+locale+'-'+theme+'-'+width+'x'+height+'-'+percent+'.png'),(await win.webContents.capturePage()).toPNG())
              audit.progress.push(progress)
            }
            globalThis.completeFixtureDownload()
            await settle()
            assert.equal(await shadow('return Boolean(this.querySelector("[role=progressbar]"))'),false,'Completion removes the progress track')
            assert.equal(manager.getUpdateStatus().phase, 'downloaded')
            assert.equal(await shadow('return this.querySelector(".primary").textContent'), locale === 'zh' ? '重新启动并安装' : 'Restart and install', 'Completion still offers installation')
            releaseInstall()
            await transfer
            await settle()
            globalThis.updateFixtureTransport.emit('update-available',{version:'1.2.0'})
            await settle()
            await close()
            // Repeated events from a dismissed request stay dismissed.
            win.webContents.send('updates:status-changed', manager.getUpdateStatus())
            await settle()
            assert.equal(await visible(), false)
            connected=false; listener(snapshot()); connected=true; listener(snapshot())
            await manager.checkForUpdates()
            await settle()
            assert.equal(await visible(), true, 'Reconnecting reoffers the dismissed release')
            results.push({ locale, theme, width, height, ...audit })
          }
        }
      }
      await js('document.getElementById("check").click()')
      await settle()
      const failedTransfer = manager.downloadAvailableUpdate()
      globalThis.failFixtureDownload(new Error('Fixture connection lost'))
      await failedTransfer
      await settle()
      assert.equal(manager.getUpdateStatus().phase,'error')
      assert.equal(await shadow('return Boolean(this.querySelector("[role=progressbar]"))'),false,'Failure removes the progress track')
      assert.notEqual(results[0].background, results[3].background, 'Both actual card themes were applied')
      await writeFile(join(evidence, 'report.json'), JSON.stringify({ status:'PASS', platform:process.platform, results },null,2))
      await writeFile(join(evidence, 'report.md'), '# Update presentation: PASS\\n\\nProduction preload and update manager with the real settings IPC bridge. Controlled account notifications and remote updater transport; settings backdrop is a fixture.\\n\\nChinese/English × light/dark × 1280×800, 1024×700, 800×600: 12 cases. Login automatically offers 1.2.0; closing and manually checking reopens it; repeated same-request events remain dismissed; reconnecting reoffers it. No horizontal overflow, clipped/covered buttons, card overflow or targets below 24px. Actual card colors and bounds are recorded in report.json.\\n\\nDownload progress: unknown size is indeterminate; 0%, 42.5%, 100% match measured fill widths in all 12 cases (36 progress screenshots). The four-pixel track spans the bottom edge within the card border. Completion still offers installation; failures remain visible.\\n\\nScreenshots: shots/{zh,en}-{light,dark}-{1280x800,1024x700,800x600}.png and shots/progress-*.png.\\n\\nLimitations: full browser authorization and installed application upgrade were not automated; no actual installer download or installation performed by this UI fixture.\\n')
      console.log('PASS: 12 production preload update cases; evidence: ' + evidence)
      manager.stopUpdateManager(); win.destroy(); app.exit(0)
    }).catch(async error => {
      console.error(error)
      await writeFile(join(evidence,'report.json'),JSON.stringify({status:'FAIL',error:error.message,results},null,2))
      app.exit(1)
    })
  `)
  const environment = { ...process.env }
  delete environment.ELECTRON_RUN_AS_NODE
  const child = spawn(createRequire(import.meta.url)('electron'), [join(temporary, 'main.cjs')], { env: environment, stdio: 'inherit', signal: AbortSignal.timeout(300_000) })
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve) })
  if (code !== 0) process.exitCode = 1
} finally {
  await rm(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}
