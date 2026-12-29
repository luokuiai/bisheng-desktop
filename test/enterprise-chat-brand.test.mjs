import { JSDOM } from 'jsdom'
import { afterEach, expect, it, vi } from 'vitest'
import { chatLayoutCss } from '../packages/dsh-desktop-enterprise/desktop/chat-layout'
import { chatLocaleScript } from '../packages/dsh-desktop-enterprise/desktop/chat-locale'
import appIcon from '../build/app-icon.svg?raw'

const bridge = vi.hoisted(() => ({ exposeInMainWorld: vi.fn(), executeInMainWorld: vi.fn() }))
vi.mock('electron', () => ({ contextBridge: bridge, ipcRenderer: { on: vi.fn(), send: vi.fn(), removeListener: vi.fn() } }))
let dom

afterEach(() => {
  dom.window.close()
  vi.unstubAllGlobals()
  vi.resetModules()
  vi.resetAllMocks()
})

async function mount(route = '/tenant/workspace/apps', mainFrame = true) {
  dom = new JSDOM('<title>旧品牌</title><main>BiSheng com_app.recent_apps_hint</main>', {
    url: 'https://enterprise.example' + route, runScripts: 'outside-only'
  })
  const { window } = dom
  const { document } = window
  vi.stubGlobal('process', { ...process, isMainFrame: mainFrame, argv: ['--dsh-enterprise-base-path=%2Ftenant'] })
  vi.stubGlobal('window', window)
  vi.stubGlobal('document', document)
  // Recreate the isolated preload boundary. A serialized function cannot close over imports.
  bridge.executeInMainWorld.mockImplementation(({ func }) => window.eval('(' + func.toString() + ')()'))
  await import('../packages/dsh-desktop-enterprise/desktop/preload/enterprise-chat')
  vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive')
  return window
}

it.each(['zh', 'en'])('applies the desktop identity before the web module snapshots %s and leaves content alone', async locale => {
  const page = await mount()
  const { document } = page
  const cached = { brandName: { zh: '旧品牌', en: 'Old brand' }, workbenchTheme: 'green', loading: { icon: { url: '/old.svg' } } }
  const original = JSON.stringify(cached)
  page.localStorage.setItem('bs_brand_runtime_config', original)
  let finish
  page.__BRAND_CONFIG_READY__ = new Promise(resolve => { finish = resolve })
  document.dispatchEvent(new page.Event('readystatechange'))
  const entry = page.__BRAND_CONFIG_READY__.then(() => page.BRAND_CONFIG)
  page.BRAND_CONFIG = cached
  finish(cached)
  const brand = await entry
  expect(brand.brandName[locale]).toBe('TanTan-AI')
  expect(brand.linsightAgentName[locale]).toBe('TanTan-AI')
  expect(brand).toMatchObject({ workbenchTheme: 'green', loading: { icon: null }, URLLoadingIcon: '', loadingIcon: '' })
  expect(document.title).toBe('TanTan-AI')
  expect(document.body.textContent).toBe('BiSheng com_app.recent_apps_hint')
  expect(page.localStorage.getItem('bs_brand_runtime_config')).toBe(original)
  expect(JSON.stringify(cached)).toBe(original)
  const receive = vi.fn()
  page.addEventListener('dsh:locale', receive)
  page.eval(chatLocaleScript(locale))
  expect(receive.mock.calls[0][0].detail).toEqual({ locale })
  document.dispatchEvent(new page.Event('readystatechange'))
  expect(bridge.executeInMainWorld).toHaveBeenCalledTimes(1)
})

it('retains report titles when settings load from the cached brand after a failed refresh', async () => {
  const page = await mount('/tenant/workspace/settings/account')
  page.document.title = 'BiSheng 项目报告'
  page.BRAND_CONFIG = { brandName: { en: 'BiSheng' } }
  page.__BRAND_CONFIG_READY__ = Promise.reject(new Error('offline'))
  page.document.dispatchEvent(new page.Event('readystatechange'))
  await Promise.resolve()
  expect(page.BRAND_CONFIG.brandName.en).toBe('TanTan-AI')
  expect(page.document.title).toBe('BiSheng 项目报告')
})

it.each([
  ['/tenant/apps/example', true], ['/tenant-other/workspace/apps', true],
  ['/tenant/workspace-other', true], ['/tenant/workspace/apps', false]
])('ignores documents outside the main workspace (%s, main=%s)', async (route, main) => {
  const page = await mount(route, main)
  page.document.dispatchEvent(new page.Event('readystatechange'))
  expect(bridge.executeInMainWorld).not.toHaveBeenCalled()
})

it('styles only the deployment’s built-in landing icon, preserving avatars and message images', () => {
  const base = 'https://enterprise.example/tenant'
  const path = '/workspace/assets/bisheng/logo-mark.svg'
  dom = new JSDOM(`<html data-bisheng-surface="desktop"><body><div class="dsh-chat-surface">
    <div class="dsh-chat-landing"><div class="dsh-chat-headline">
      <img class="dsh-chat-hero-mark" src="${base + path}">
      <img class="dsh-chat-hero-mark" src="https://other.example${path}">
      <img class="dsh-chat-hero-mark" src="${base}/avatar.svg">
    </div></div><img class="dsh-chat-hero-mark" src="${base + path}"></div></body></html>`)
  const { document } = dom.window
  const style = document.createElement('style')
  style.textContent = chatLayoutCss('linux', base)
  document.head.append(style)
  const [mark, ...others] = Array.from(document.images, image => dom.window.getComputedStyle(image).content)
  expect(mark).toContain(encodeURIComponent(appIcon))
  for (const content of others) expect(content).not.toContain('data:image')
})
