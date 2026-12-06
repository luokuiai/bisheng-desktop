/** Verify the running Desktop's shell components using an opt-in loopback debug port. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const port = process.env.DESKTOP_SHELL_DEBUG_PORT ?? '45370'
if (!/^\d+$/.test(port)) throw new Error('DESKTOP_SHELL_DEBUG_PORT must be a port number')
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const target = targets.find(item => item.type === 'page' && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(item.url.split('?')[0]))
assert.ok(target, 'The full Desktop application page is running')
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
const sha256 = text => createHash('sha256').update(text).digest('hex')
const artifacts = join(root, 'artifacts/desktop-shell')
await mkdir(artifacts, { recursive: true })
try {
  await call('Page.bringToFront')
  await evaluate(`new Promise((resolve,reject)=>{
    const read=()=>{if(document.querySelector('[data-desktop-shell-content]')&&document.querySelector('[data-desktop-shell-titlebar]')){observer.disconnect();clearTimeout(timer);resolve(true)}};
    const observer=new MutationObserver(read);
    const timer=setTimeout(()=>{observer.disconnect();reject(Error('Shell components did not mount'))},25000);
    observer.observe(document.body,{childList:true,subtree:true});read();
  })`)
  const assets = {}
  for (const name of ['desktop-navigation', 'desktop-titlebar', 'desktop-content']) {
    const asset = await evaluate(`(async()=>{const response=await fetch('/desktop-workspace/desktop-shell/${name}.js');return {status:response.status,body:await response.text()}})()`)
    assert.equal(asset.status, 200, `${name} is published`)
    const source = await readFile(join(root, 'packages/dsh-desktop-client-ui/workspace/static/desktop-shell', name + '.js'), 'utf8')
    assert.equal(sha256(asset.body), sha256(source), `${name} uses this checkout's source`)
    assets[name] = sha256(source)
  }
  await evaluate(`void(window.__desktopShellProbe={work:document.querySelector('#dsh-panel-work'),actions:document.querySelector('[data-workspace-actions-slot]'),right:document.querySelector('[data-workspace-right-sidebar-slot]')})`)
  for (let index = 0; index < 2; index++) {
    await evaluate(`document.querySelector('[data-workspace-sidebar-toggle]').click()`)
    assert.equal(await evaluate(`document.querySelectorAll('[data-desktop-shell-navigation]:not([inert])').length`), 1)
    assert.equal(await evaluate(`document.querySelectorAll('#dsh-workspace-safe-mode-seat').length`), 1)
    assert.equal(await evaluate(`__desktopShellProbe.work===document.querySelector('#dsh-panel-work')&&__desktopShellProbe.actions===document.querySelector('[data-workspace-actions-slot]')&&__desktopShellProbe.right===document.querySelector('[data-workspace-right-sidebar-slot]')`), true)
  }
  const state = await evaluate(`(()=>{const active=document.querySelector('[data-desktop-shell-navigation]:not([inert])');return {
    contentSeats:document.querySelectorAll('[data-desktop-shell-content]').length,
    titlebars:document.querySelectorAll('[data-desktop-shell-titlebar]').length,
    workSeats:document.querySelectorAll('#dsh-panel-work').length,
    brand:active.querySelector('img').alt||active.querySelector('strong')?.textContent,
    lightLogo:active.querySelector('.dshWorkspaceNavMarkLight')?.getAttribute('src'),
    darkLogo:active.querySelector('.dshWorkspaceNavMarkDark')?.getAttribute('src'),
    overflow:document.documentElement.scrollWidth>innerWidth}})()`)
  assert.equal(state.contentSeats, 1)
  assert.equal(state.titlebars, 1)
  assert.equal(state.workSeats, 1)
  assert.equal(state.brand, 'TanTan-AI')
  assert.equal(state.darkLogo, '/desktop-workspace/luokui-ai-logo-dark.png')
  assert.equal(state.overflow, false)
  const screenshot = await call('Page.captureScreenshot', { format: 'png' })
  await writeFile(join(artifacts, 'desktop-shell.png'), Buffer.from(screenshot.data, 'base64'))
  const result = { platform: process.platform, state, assets,
    checks: ['full-desktop', 'source-matched-assets', 'navigation-toggle', 'stable-work-seat', 'stable-titlebar-contributions', 'product-brand', 'light-dark-artwork', 'no-overflow'] }
  await writeFile(join(artifacts, 'result.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
} finally {
  await evaluate('delete window.__desktopShellProbe').catch(error => console.warn('Shell probe cleanup failed:', error.message))
  socket.close()
}
