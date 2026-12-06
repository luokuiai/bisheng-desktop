/** Inspect the real running Desktop renderer through its opt-in loopback debugging port. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const port = process.env.OWNED_UI_DEBUG_PORT ?? '45350'
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const target = targets.find(item => item.type === 'page' && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(item.url.split('?')[0]))
assert.ok(target, 'A complete Desktop application page is running')
const socket = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
let next = 0
const pending = new Map()
socket.onmessage = event => {
  const message = JSON.parse(event.data)
  const waiter = pending.get(message.id)
  if (!waiter) return
  pending.delete(message.id)
  clearTimeout(waiter.timer)
  if (message.error) waiter.reject(new Error(message.error.message))
  else waiter.resolve(message.result)
}
function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++next
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method}`)) }, 35000)
    pending.set(id, { resolve, reject, timer })
    socket.send(JSON.stringify({ id, method, params }))
  })
}
async function evaluate(expression) {
  const response = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text)
  return response.result.value
}
async function waitFor(expression) {
  return evaluate(`new Promise((resolve,reject)=>{
    const read=()=>{if(${expression}){observer.disconnect();clearTimeout(timer);resolve(true)}};
    const observer=new MutationObserver(read);
    const timer=setTimeout(()=>{observer.disconnect();reject(Error('UI condition timed out'))},25000);
    observer.observe(document.body,{childList:true,subtree:true,attributes:true});read();
  })`)
}
async function click(selector) {
  return evaluate(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});if(!element)throw Error('Missing control: '+${JSON.stringify(selector)});element.click();return true})()`)
}
const artifacts = join(root, 'artifacts/owned-plugin-manager')
await mkdir(artifacts, { recursive: true })
try {
  await call('Page.bringToFront')
  await evaluate(`(()=>{if(document.querySelector('[data-plugin-panel]'))return;const entry=[...document.querySelectorAll('button[aria-label="插件"],button[aria-label="Plugins"]')].find(node=>node.getClientRects().length);if(!entry)throw Error('Plugin navigation missing');entry.click()})()`)
  await waitFor(`document.querySelector('[data-plugin-panel][data-dsh-ui-source="dsh-client-ui"]') && document.querySelector('[data-plugin-panel]').getAttribute('aria-busy')==='false'`)
  const served = await evaluate(`(async()=>{const entry=window.__DSH_BOOT__.entries.find(item=>item.id==='@deepseek-ai/dsh-client-ui-plugin-manager');if(!entry)throw Error('Manager absent from boot graph');const response=await fetch(new URL(entry.url,document.baseURI));return {status:response.status,type:response.headers.get('content-type'),body:await response.text(),revision:entry.rev}})()`)
  assert.equal(served.status, 200)
  assert.match(served.type, /javascript/)
  const built = await readFile(join(root, '.build/owned-ui/plugin-manager/lib/client.js'), 'utf8')
  const sha256 = text => createHash('sha256').update(text).digest('hex')
  assert.equal(sha256(served.body.slice(0, built.length)), sha256(built), 'Authenticated route serves this exact source-built manager')
  assert.match(served.body.slice(built.length), /^;\n\/\/# sourceMappingURL=\?\?@deepseek-ai\/dsh-client-ui-plugin-manager\/client\.js\.map&rev=[a-f\d]+\n$/)
  assert.equal(await evaluate(`document.querySelectorAll('[data-plugin-panel]').length`), 1)
  const itemSelector = '[data-plugin-panel] [data-plugin-item] button'
  if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(itemSelector)}))`)) {
    await click(itemSelector)
    await waitFor(`document.querySelector('[data-plugin-detail-back]')`)
    await click('[data-plugin-detail-back]')
    await waitFor(`document.querySelector('[data-plugin-panel] h1')`)
  }
  await click('[data-plugin-panel] button[aria-label="刷新"], [data-plugin-panel] button[aria-label="Refresh"]')
  await waitFor(`document.querySelector('[data-plugin-panel]').getAttribute('aria-busy')==='false'`)
  await evaluate(`(()=>{const button=[...document.querySelectorAll('[data-plugin-panel] button')].find(node=>/^(添加插件|Add plugin)$/.test(node.textContent.trim()));if(!button)throw Error('Add plugin button missing');button.click()})()`)
  await waitFor(`document.querySelector('[role="dialog"] input[type="text"]')`)
  assert.equal(await evaluate(`document.querySelectorAll('[role="dialog"]').length`), 1)
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await waitFor(`!document.querySelector('[role="dialog"]')`)
  const geometry = await evaluate(`(()=>{const panel=document.querySelector('[data-plugin-panel]');return {source:panel.dataset.dshUiSource,panels:document.querySelectorAll('[data-plugin-panel]').length,overflow:document.documentElement.scrollWidth>innerWidth,pluginCards:panel.querySelectorAll('[data-plugin-item],[data-plugin-package]').length}})()`)
  assert.equal(geometry.overflow, false)
  const shell = await evaluate(`(()=>{
    const content=document.querySelector('[data-desktop-shell-content]');
    const titlebar=document.querySelector('[data-desktop-shell-titlebar]');
    const columns=[...document.querySelectorAll('[data-desktop-shell-navigation]')];
    return {content:!!content,titlebar:!!titlebar,navigation:columns.length,
      activeNavigation:columns.filter(node=>!node.hasAttribute('inert')).length,
      safeModeSeats:document.querySelectorAll('#dsh-workspace-safe-mode-seat').length,
      workSeats:document.querySelectorAll('#dsh-panel-work').length}
  })()`)
  assert.deepEqual(shell, { content: true, titlebar: true, navigation: 2, activeNavigation: 1, safeModeSeats: 1, workSeats: 1 })
  for (const name of ['desktop-navigation', 'desktop-titlebar', 'desktop-content']) {
    const asset = await evaluate(`(async()=>{const response=await fetch('/desktop-workspace/desktop-shell/${name}.js');return {status:response.status,body:await response.text()}})()`)
    assert.equal(asset.status, 200, `${name} is included in the published Desktop resources`)
    const input = await readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static/desktop-shell', name + '.js'), 'utf8')
    assert.equal(sha256(asset.body), sha256(input), `${name} uses current Desktop source`)
  }
  await evaluate(`void(window.__desktopShellProbe={work:document.querySelector('#dsh-panel-work'),actions:document.querySelector('[data-workspace-actions-slot]'),right:document.querySelector('[data-workspace-right-sidebar-slot]')})`)
  for (let index = 0; index < 2; index++) {
    await click('[data-workspace-sidebar-toggle]')
    assert.equal(await evaluate(`document.querySelectorAll('[data-desktop-shell-navigation]:not([inert])').length`), 1)
    assert.equal(await evaluate(`document.querySelectorAll('#dsh-workspace-safe-mode-seat').length`), 1)
    assert.equal(await evaluate(`__desktopShellProbe.work===document.querySelector('#dsh-panel-work')&&__desktopShellProbe.actions===document.querySelector('[data-workspace-actions-slot]')&&__desktopShellProbe.right===document.querySelector('[data-workspace-right-sidebar-slot]')`), true)
  }
  await evaluate(`delete window.__desktopShellProbe`)
  const shot = await call('Page.captureScreenshot', { format: 'png' })
  await writeFile(join(artifacts, 'desktop-plugins.png'), Buffer.from(shot.data, 'base64'))
  const result = { ...geometry, shell, platform: process.platform,
    clientSha256: createHash('sha256').update(built).digest('hex'),
    checks: ['source-built-script-response', 'real-profile-controller', 'single-manager', 'official-detail-back', 'refresh', 'install-dialog', 'escape-dismissal', 'no-document-overflow', 'independent-shell-assets', 'navigation-toggle', 'stable-work-seat', 'stable-titlebar-contributions'] }
  await writeFile(join(artifacts, 'result.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
} finally { socket.close() }
