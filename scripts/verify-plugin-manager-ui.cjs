const { join } = require('node:path')
const fs = require('node:fs/promises')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const { createServer } = require('node:net')
const { setTimeout: delay } = require('node:timers/promises')
const assert = require('node:assert/strict')
const { chromium } = require(join(process.env.USERPROFILE, '.config/opencode/skills/ui-verify/node_modules/playwright'))

async function main() {
  const repo = process.cwd(), output = join(repo, '.ui-verify')
  const profile = await fs.mkdtemp(join(process.env.LOCALAPPDATA, 'Temp/opencode/bisheng-manager-'))
  await fs.mkdir(join(output, 'shots'), { recursive: true })
  const socket = createServer()
  await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  // A previous successful review remains open until this build takes over.
  // Give both instances independent mobile/Harness ports during that overlap.
  let runtimeOffset
  for (let attempt = 0; attempt < 30 && runtimeOffset === undefined; attempt++) {
    const candidate = 500 + Math.floor(Math.random() * 10000)
    const reservations = []
    try {
      for (const base of [45227, 45229]) {
        const reservation = createServer()
        await new Promise((resolve, reject) => {
          reservation.once('error', reject)
          reservation.listen(base + candidate, '127.0.0.1', resolve)
        })
        reservations.push(reservation)
      }
      runtimeOffset = candidate
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error
    } finally {
      for (const reservation of reservations) await new Promise(resolve => reservation.close(resolve))
    }
  }
  assert.ok(runtimeOffset !== undefined, 'an independent runtime port pair is available')
  // Detach the test desktop so disconnecting automation leaves one review window.
  const child = spawn(join(repo, 'node_modules/electron/dist/electron.exe'),
    [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, repo], {
      cwd: repo, detached: true, stdio: 'ignore',
      env: { ...process.env, BISHENG_DEV_USER_DATA: profile, BISHENG_DEV_PORT_OFFSET: String(runtimeOffset) },
    })
  child.unref()
  const checks = [], problems = [], replacedPids = []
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
    const settings = page.locator('[data-dsh-settings-section]').first()
    const manager = page.locator('[data-plugin-panel]')
    async function openSettings() {
      await page.keyboard.press('Control+,')
      if (!await settings.isVisible()) {
        await page.locator('[data-dsh-account-launcher] button').first().click()
        await page.getByText(/^(设置|Settings)$/).last().click()
      }
    }
    async function openManager() {
      await page.getByRole('button', { name: '插件', exact: true }).first().click()
      await manager.waitFor({ timeout: 20000 })
      await manager.getByRole('button', { name: '添加插件', exact: true }).waitFor({ timeout: 20000 })
    }
    await openManager()
    // The preceding successful review is now a duplicate of this newer build.
    for (const reportName of ['plugins-settings-report.json', 'plugin-manager-report.json']) {
      let previous
      try { previous = JSON.parse(await fs.readFile(join(output, reportName), 'utf8')) } catch (error) {
        if (error.code === 'ENOENT') continue
        throw error
      }
      if (previous.retained && Number.isSafeInteger(previous.pid) && previous.pid !== child.pid) {
        const cleanup = `$candidate = Get-CimInstance Win32_Process -Filter 'ProcessId = ${previous.pid}'; if ($candidate -and ($candidate.CommandLine -like '*bisheng-plugins-*' -or $candidate.CommandLine -like '*bisheng-manager-*') -and $candidate.CommandLine -like '*--remote-debugging-port=*') { taskkill.exe /PID ${previous.pid} /T /F; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; Write-Output 'stopped:${previous.pid}' }`
        const result = execFileSync('powershell.exe', ['-NoProfile', '-Command', cleanup], { encoding: 'utf8' })
        if (result.includes(`stopped:${previous.pid}`)) replacedPids.push(previous.pid)
      }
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
      await openSettings()
      await settings.getByRole('button', { name: '通用设置', exact: true }).click()
      await settings.getByText(label, { exact: true }).click()
      await page.waitForFunction(value => document.documentElement.style.colorScheme === value, theme)
      await settings.getByRole('button', { name: '关闭', exact: true }).click()
      await settings.waitFor({ state: 'hidden' })
      await openManager()
      for (const [width, height] of [[1280, 800], [1024, 700], [920, 660]]) {
        await resize(width, height)
        const add = manager.getByRole('button', { name: '添加插件', exact: true })
        const refresh = manager.getByRole('button', { name: '刷新', exact: true })
        const record = { theme, width, height, add: await geometry(add), refresh: await geometry(refresh) }
        checks.push(record)
        await refresh.click()
        await page.waitForFunction(() => document.querySelector('[data-plugin-panel] button[aria-label="刷新"]')?.getAttribute('aria-busy') !== 'true')
        record.listShot = `shots/plugin-manager-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.listShot), animations: 'disabled' })
        const details = manager.locator('[data-plugin-package] button[aria-label^="查看 "]').first()
        await details.click()
        const back = manager.locator('[data-plugin-detail-back]')
        await back.waitFor()
        record.back = await geometry(back)
        record.detailShot = `shots/plugin-manager-detail-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.detailShot), animations: 'disabled' })
        await back.focus()
        await page.keyboard.press('Enter')
        await add.waitFor()
        await add.click()
        const dialog = page.getByRole('dialog').last()
        await dialog.waitFor()
        const spec = dialog.getByRole('textbox', { name: '包名或地址', exact: true })
        await spec.waitFor()
        assert.match(await spec.getAttribute('placeholder'), /luokui-ai-plugin-whale-pet/)
        const guideToggle = dialog.getByRole('button', { name: '插件安装引导和示例', exact: true })
        if (await guideToggle.count()) await guideToggle.click()
        await dialog.getByRole('button', { name: '填入示例 luokui-ai-plugin-whale-pet', exact: true }).click()
        assert.equal(await spec.inputValue(), 'luokui-ai-plugin-whale-pet')
        record.input = await geometry(spec)
        record.dialog = await geometry(dialog)
        record.dialogShot = `shots/plugin-manager-install-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.dialogShot), animations: 'disabled' })
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'hidden' })
        assert.equal(await add.evaluate(element => element === document.activeElement), true)
      }
    }
    assert.notEqual(checks[0].input.background, checks.at(-1).input.background)
    await resize(1280, 800)
    await openSettings()
    await settings.getByRole('button', { name: '通用设置', exact: true }).click()
    await settings.getByText('浅色', { exact: true }).click()
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'hidden' })
    await openManager()
    await page.bringToFront()
    passed = true
  } catch (error) {
    problems.push({ error: error.stack })
    if (page && !page.isClosed()) {
      await page.screenshot({ path: join(output, 'shots/plugin-manager-failure.png') })
      await fs.writeFile(join(output, 'plugin-manager-failure.txt'), await page.locator('body').innerText())
    }
    throw error
  } finally {
    // CDP disconnect preserves a successful desktop for review. Failed test
    // instances are stopped as a tree so a rerun cannot create duplicates.
    if (browser) await browser.close()
    if (!passed && child.pid) {
      const cleanup = spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
      // Exit 128 means the failing instance already exited; retain its original error.
      if (cleanup.status !== 0 && cleanup.status !== 128) problems.push({ cleanupError: `taskkill returned ${cleanup.status}` })
    }
    if (passed) process.kill(child.pid, 0)
    const report = { verdict: passed ? 'PASS' : 'FAIL', pid: child.pid, retained: passed, profile, runtimeOffset, replacedPids, checks, problems }
    await fs.writeFile(join(output, 'plugin-manager-report.json'), JSON.stringify(report, null, 2))
    await fs.writeFile(join(output, 'plugin-manager-report.md'), ['# Plugin manager source migration', '', `**${report.verdict}**`, '',
      `Real Windows Electron; isolated Profile: ${profile}; PID ${child.pid}; retained for review: ${passed}.`, '',
      'Light/dark × three native window sizes. Actual host package list and refresh, detail navigation/back, install guide example and brand, modal bounds, Escape/focus return and hit targets. No package is downloaded, enabled or uninstalled. Final review is retained in light mode at 1280×800.', '',
      ...checks.map(row => `- ${row.theme} ${row.width}×${row.height}: [List](${row.listShot}) · [Details](${row.detailShot}) · [Install dialog](${row.dialogShot})`), '',
      ...problems.map(problem => problem.error), ''].join('\n'))
    console.log(JSON.stringify({ verdict: report.verdict, pid: report.pid, retained: report.retained, profile, checks: checks.length, problems }))
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
