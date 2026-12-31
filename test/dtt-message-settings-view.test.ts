import { runInNewContext } from 'node:vm'
import { EventEmitter } from 'node:events'
import { BrowserWindow, session } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { EnterpriseSettingsView } from '../packages/dtt-desktop-enterprise/desktop/message-settings-view'

vi.mock('electron', () => ({
  session: { defaultSession: {} },
  BrowserWindow: class {
    contentView = { addChildView: vi.fn(), removeChildView: vi.fn() }
    isDestroyed = () => false
  },
  WebContentsView: class {
    setVisible = vi.fn()
    getVisible = () => false
    webContents = Object.assign(new EventEmitter(), {
      mainFrame: {}, setWindowOpenHandler: vi.fn(), close: vi.fn(),
      getURL: vi.fn(), isDestroyed: () => false, loadURL: vi.fn(async () => {}),
      executeJavaScript: vi.fn()
    })
  }
}))

const url = (panel: string) => `https://app.test/org/workspace/settings/${panel}?dshSettings=1&embed=dsh`

function fixture() {
  vi.useFakeTimers()
  const changed = vi.fn()
  const settings = new EnterpriseSettingsView(
    new BrowserWindow(), session.defaultSession, 'https://app.test', '/org/', 'preload', changed, vi.fn()
  )
  const wc = settings.view.webContents
  const window = new EventTarget()
  vi.mocked(wc.executeJavaScript).mockImplementation(async script => runInNewContext(script, { window, CustomEvent }))
  const ready = (section: string, senderFrame = wc.mainFrame) => wc.emit('ipc-message',
    { senderFrame }, 'enterprise-chat:settings-ready', { section, path: `/workspace/settings/${section}` })
  settings.load('my-tasks', url('my-tasks'))
  vi.mocked(wc.getURL).mockReturnValue(url('my-tasks'))
  ready('my-tasks')
  expect(settings.isReady()).toBe(true)
  expect(wc.loadURL).toHaveBeenCalledExactlyOnceWith(url('my-tasks'))
  return { settings, wc, window, ready, changed }
}

afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

it('keeps the next tab hidden until the same frame reports its mounted panel under the enterprise subpath', async () => {
  const { wc, window, ready, settings, changed } = fixture()
  const routes: unknown[] = []
  window.addEventListener('dsh:navigate', event => {
    if (event instanceof CustomEvent) routes.push(event.detail)
    event.preventDefault()
  })
  settings.load('notifications', url('notifications'))
  expect(routes).toEqual([{ path: '/settings/notifications?dshSettings=1' }])
  expect(settings.isReady()).toBe(false)
  expect(settings.view.setVisible).toHaveBeenLastCalledWith(false)
  ready('notifications')
  expect(settings.isReady()).toBe(false)
  vi.mocked(wc.getURL).mockReturnValue(url('notifications'))
  wc.emit('did-navigate-in-page', {}, url('notifications'), true)
  ready('my-tasks')
  ready('notifications', Object.create(wc.mainFrame))
  expect(settings.isReady()).toBe(false)
  changed.mockClear()
  ready('notifications')
  expect(settings.isReady()).toBe(true)
  expect(changed).toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(2500)
  expect(wc.loadURL).toHaveBeenCalledTimes(1)
})

it.each(['legacy', 'suspended', 'replaced'])('falls back once using the host entry URL if %s', async kind => {
  const { wc, window, settings } = fixture()
  if (kind === 'suspended') window.addEventListener('dsh:navigate', e => e.preventDefault())
  if (kind === 'replaced') vi.mocked(wc.executeJavaScript).mockRejectedValueOnce(new Error('document replaced'))
  settings.load('my-requests', url('my-requests'))
  await vi.advanceTimersByTimeAsync(kind === 'suspended' ? 1600 : 0)
  expect(wc.loadURL).toHaveBeenLastCalledWith(url('my-requests'))
  await vi.advanceTimersByTimeAsync(3000)
  expect(wc.loadURL).toHaveBeenCalledTimes(2)
  expect(settings.isReady()).toBe(false)
})

it.each(['dispose', 'newer'])('does not replay a pending navigation after %s', async kind => {
  const { wc, settings } = fixture()
  settings.load('notifications', url('notifications'))
  if (kind === 'dispose') settings.dispose()
  else settings.load('my-requests', url('my-requests'))
  await vi.advanceTimersByTimeAsync(2500)
  expect(wc.loadURL).not.toHaveBeenCalledWith(url('notifications'))
  if (kind === 'newer') expect(wc.loadURL).toHaveBeenLastCalledWith(url('my-requests'))
})

it.each(['ai-access', 'desktop-usage', 'my-tasks'] as const)('uses normal loading for %s and explicit reloads', section => {
  const { wc, settings } = fixture()
  settings.load(section, url(section))
  expect(wc.executeJavaScript).not.toHaveBeenCalled()
  expect(wc.loadURL).toHaveBeenCalledTimes(2)
})
