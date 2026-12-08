const { join } = require('node:path')
const fs = require('node:fs/promises')
const { spawn, execFileSync } = require('node:child_process')
const { createServer } = require('node:net')
const { setTimeout: delay } = require('node:timers/promises')
const assert = require('node:assert/strict')
const { chromium } = require(join(process.env.USERPROFILE, '.config/opencode/skills/ui-verify/node_modules/playwright'))

async function main() {
  const repo = process.cwd(), output = join(repo, '.ui-verify')
  const profile = await fs.mkdtemp(join(process.env.LOCALAPPDATA, 'Temp/opencode/bisheng-plugins-'))
  await fs.mkdir(join(output, 'shots'), { recursive: true })
  const socket = createServer()
  await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  // Detach the test desktop so disconnecting automation leaves one review window.
  const child = spawn(join(repo, 'node_modules/electron/dist/electron.exe'),
    [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, repo], {
      cwd: repo, detached: true, stdio: 'ignore',
      env: { ...process.env, BISHENG_DEV_USER_DATA: profile, BISHENG_DEV_PORT_OFFSET: '358' },
    })
  child.unref()
  const checks = [], problems = []
  let browser, page, passed = false
  try {
    const endpoint = `http://127.0.0.1:${port}`
    for (let attempt = 0; ; attempt++) {
      if (await fetch(`${endpoint}/json/version`).then(response => response.ok, () => false)) break
      if (attempt >= 99) throw new Error('Test Electron debugging endpoint did not start')
      await delay(200)
    }
    browser = await chromium.connectOverCDP(endpoint)
    const context = browser.contexts()[0]
    page = context.pages()[0] ?? await context.waitForEvent('page', { timeout: 15000 })
    await page.waitForURL(url => url.hostname === '127.0.0.1', { timeout: 180000 })
    await page.locator('[data-dsh-account-launcher] button').first().waitFor({ timeout: 30000 })
    await page.keyboard.press('Control+,')
    const panel = page.locator('[data-dsh-settings-section]').first()
    if (!await panel.isVisible()) {
      await page.locator('[data-dsh-account-launcher] button').first().click()
      await page.getByText(/^(设置|Settings)$/).last().click()
    }
    async function resize(width, height) {
      // Electron exposes renderer CDP but not Chrome's Browser window domain.
      // Resize the real native window in physical pixels, including its frame.
      const content = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, scale: devicePixelRatio }))
      const deltaWidth = Math.round((width - content.width) * content.scale)
      const deltaHeight = Math.round((height - content.height) * content.scale)
      const command = `
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class PluginReviewNativeWindow {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect rectangle);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr window, int x, int y, int width, int height, bool repaint);
}
'@
[PluginReviewNativeWindow]::SetProcessDPIAware() | Out-Null
$reviewHandle = (Get-Process -Id ${child.pid}).MainWindowHandle
if ($reviewHandle -eq [IntPtr]::Zero) { throw 'Test window handle unavailable' }
$reviewBounds = New-Object PluginReviewNativeWindow+Rect
if (-not [PluginReviewNativeWindow]::GetWindowRect($reviewHandle, [ref]$reviewBounds)) { throw 'Could not read test window bounds' }
$reviewWidth = $reviewBounds.Right - $reviewBounds.Left + (${deltaWidth})
$reviewHeight = $reviewBounds.Bottom - $reviewBounds.Top + (${deltaHeight})
if (-not [PluginReviewNativeWindow]::MoveWindow($reviewHandle, $reviewBounds.Left, $reviewBounds.Top, $reviewWidth, $reviewHeight, $true)) { throw 'Could not resize test window' }
`
      execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'pipe' })
      await page.waitForFunction(([w, h]) => Math.abs(innerWidth - w) <= 2 && Math.abs(innerHeight - h) <= 2, [width, height])
    }
    async function geometry(locator) {
      await locator.scrollIntoViewIfNeeded()
      const result = await locator.evaluate(element => {
        const box = element.getBoundingClientRect()
        return { box: box.toJSON(), viewport: [innerWidth, innerHeight], overflow: document.documentElement.scrollWidth > innerWidth,
          hit: element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)),
          background: getComputedStyle(element).backgroundColor }
      })
      assert.ok(!result.overflow && result.hit && result.box.left >= 0 && result.box.top >= 0
        && result.box.right <= result.viewport[0] && result.box.bottom <= result.viewport[1], JSON.stringify(result))
      return result
    }
    for (const [theme, label] of [['light', '浅色'], ['dark', '深色']]) {
      await panel.getByRole('button', { name: '通用设置', exact: true }).click()
      await panel.getByText(label, { exact: true }).click()
      await page.waitForFunction(value => document.documentElement.style.colorScheme === value, theme)
      await panel.getByRole('button', { name: '内置插件', exact: true }).click()
      const tabs = panel.getByRole('tablist', { name: '插件视图', exact: true })
      const inventory = tabs.getByRole('tab', { name: '插件列表', exact: true })
      const other = tabs.getByRole('tab').nth(1)
      assert.ok(await tabs.getByRole('tab').count() >= 2)
      for (const [width, height] of [[1280, 800], [1024, 700], [920, 660]]) {
        await resize(width, height)
        await inventory.click()
        const search = panel.getByRole('searchbox', { name: '搜索插件', exact: true })
        await search.waitFor()
        const card = panel.locator('[data-plugin-scope=preset] [data-plugin-module]').first()
        await card.waitFor()
        const moduleName = await card.getAttribute('data-plugin-module')
        await search.fill(moduleName)
        const selectedCard = panel.locator('[data-plugin-scope=preset] [data-plugin-module]').first()
        const trigger = selectedCard.locator(':scope > button')
        await trigger.click()
        assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
        const record = { theme, width, height, tab: await geometry(inventory), search: await geometry(search) }
        checks.push(record)
        record.inventoryShot = `shots/plugins-settings-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.inventoryShot), animations: 'disabled' })
        await inventory.focus()
        await page.keyboard.press('ArrowRight')
        assert.equal(await other.getAttribute('aria-selected'), 'true')
        assert.equal(await search.isVisible(), false)
        assert.equal(await panel.locator('input[aria-label="搜索插件"]').count(), 1)
        record.otherTab = await geometry(other)
        record.otherShot = `shots/plugins-settings-other-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.otherShot), animations: 'disabled' })
        await other.focus()
        await page.keyboard.press('ArrowLeft')
        assert.equal(await inventory.getAttribute('aria-selected'), 'true')
        assert.equal(await search.inputValue(), moduleName)
        assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
        assert.equal(await page.evaluate(() => document.querySelectorAll('[data-plugin-scope=preset]').length), 1)
        await trigger.click()
        await search.clear()
      }
    }
    assert.notEqual(checks[0].search.background, checks.at(-1).search.background)
    await resize(1280, 800)
    await panel.getByRole('button', { name: '通用设置', exact: true }).click()
    await panel.getByText('浅色', { exact: true }).click()
    await panel.getByRole('button', { name: '内置插件', exact: true }).click()
    await panel.getByRole('tab', { name: '插件列表', exact: true }).click()
    await page.bringToFront()
    passed = true
  } catch (error) {
    problems.push({ error: error.stack })
    if (page && !page.isClosed()) {
      await page.screenshot({ path: join(output, 'shots/plugins-settings-failure.png') })
      await fs.writeFile(join(output, 'plugins-settings-failure.txt'), await page.locator('body').innerText())
    }
    throw error
  } finally {
    // CDP disconnect preserves a successful desktop for review. Failed test
    // instances are stopped as a tree so a rerun cannot create duplicates.
    if (browser) await browser.close()
    if (!passed && child.pid) execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    if (passed) process.kill(child.pid, 0)
    const report = { verdict: passed ? 'PASS' : 'FAIL', pid: child.pid, retained: passed, profile, checks, problems }
    await fs.writeFile(join(output, 'plugins-settings-report.json'), JSON.stringify(report, null, 2))
    await fs.writeFile(join(output, 'plugins-settings-report.md'), ['# Plugins settings shell source migration', '', `**${report.verdict}**`, '',
      `Real Windows Electron; isolated Profile: ${profile}; PID ${child.pid}; retained for review: ${passed}.`, '',
      'Light/dark × three native window sizes. Inventory and image-tool contributions, keyboard tab navigation, retained search and card expansion, one inventory instance, hit targets and horizontal bounds. Final review window shows the light theme at 1280×800.', '',
      ...checks.map(row => `- ${row.theme} ${row.width}×${row.height}: [Inventory](${row.inventoryShot}) · [Other contribution](${row.otherShot})`), '',
      ...problems.map(problem => problem.error), ''].join('\n'))
    console.log(JSON.stringify({ verdict: report.verdict, pid: report.pid, retained: report.retained, profile, checks: checks.length, problems }))
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
