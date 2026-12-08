const { join, dirname, basename } = require('node:path')
const fs = require('node:fs/promises')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const { createServer } = require('node:net')
const { setTimeout: delay } = require('node:timers/promises')
const assert = require('node:assert/strict')
const { chromium } = require(join(process.env.USERPROFILE, '.config/opencode/skills/ui-verify/node_modules/playwright'))

async function main({ reviewName = 'permission-schedule', reviewNote, verifyAdditional, verifyBoot, prepareProfile, profileDirectory, preferredRuntimeOffset, bootOnly = false,
  applicationExecutable = process.env.DSH_UI_REVIEW_EXECUTABLE, applicationDirectory = process.env.DSH_UI_REVIEW_DIRECTORY, applicationArguments = [],
  readySelector = '[data-dsh-account-launcher] button', skipResidentControls = false } = {}) {
  assert.match(reviewName, /^[a-z-]+$/)
  const repo = process.cwd(), output = join(repo, '.ui-verify')
  const profile = profileDirectory ?? await fs.mkdtemp(join(process.env.LOCALAPPDATA, `Temp/opencode/bisheng-${reviewName}-`))
  await prepareProfile?.(profile)
  await fs.mkdir(join(output, 'shots'), { recursive: true })
  const socket = createServer()
  await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  // A previous successful review remains open until this build takes over.
  // Give both instances independent mobile/Harness ports during that overlap.
  let runtimeOffset
  for (let attempt = 0; attempt < 30 && runtimeOffset === undefined; attempt++) {
    const candidate = preferredRuntimeOffset ?? 500 + Math.floor(Math.random() * 10000)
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
      if (error.code !== 'EADDRINUSE' || preferredRuntimeOffset !== undefined) throw error
    } finally {
      for (const reservation of reservations) await new Promise(resolve => reservation.close(resolve))
    }
  }
  assert.ok(runtimeOffset !== undefined, 'an independent runtime port pair is available')
  // Detach the test desktop so disconnecting automation leaves one review window.
  const child = spawn(applicationExecutable ?? join(repo, 'node_modules/electron/dist/electron.exe'),
    [...applicationArguments, `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, ...(applicationExecutable ? [] : [repo])], {
      cwd: applicationDirectory ?? repo, detached: true, stdio: 'ignore',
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
    await page.waitForURL(url => url.hostname === '127.0.0.1' || url.pathname.endsWith('/plugin-recovery.html'), { timeout: 180000 })
    assert.equal(new URL(page.url()).hostname, '127.0.0.1', `Desktop recovery page shown; inspect ${join(profile, 'logs/harness.log')}`)
    await page.locator(readySelector).first().waitFor({ timeout: 30000 })
    await verifyBoot?.({ page, output, profile })
    const settings = page.locator('[data-dsh-settings-section]').first()
    const manager = page.locator('[data-testid="task-manager-page"]')
    async function openSettings() {
      await page.keyboard.press('Control+,')
      if (!await settings.isVisible()) {
        await page.locator('[data-dsh-account-launcher] button').first().click()
        await page.getByText(/^(设置|Settings)$/).last().click()
      }
    }
    async function openManager() {
      await page.getByRole('button', { name: '自动化任务', exact: true }).first().click()
      await manager.waitFor({ timeout: 20000 })
      await manager.getByRole('button', { name: '新建', exact: true }).waitFor({ timeout: 20000 })
    }
    if (!skipResidentControls) await openManager()
    // The preceding successful review is now a duplicate of this newer build.
    for (const reportName of (await fs.readdir(output)).filter(name => name.endsWith('-report.json'))) {
      let previous
      try { previous = JSON.parse(await fs.readFile(join(output, reportName), 'utf8')) } catch (error) {
        if (error.code === 'ENOENT') continue
        throw error
      }
      if (previous.retained && Number.isSafeInteger(previous.pid) && previous.pid !== child.pid) {
        if (typeof previous.profile !== 'string' || dirname(previous.profile) !== join(process.env.LOCALAPPDATA, 'Temp/opencode') || !basename(previous.profile).startsWith('bisheng-')) continue
        const profileArgument = `--user-data-dir=${previous.profile}`.replaceAll("'", "''")
        const cleanup = `$candidate = Get-CimInstance Win32_Process -Filter 'ProcessId = ${previous.pid}'; if ($candidate -and $candidate.Name -in @('electron.exe', 'LUOKUI-AI.exe') -and $candidate.CommandLine.Contains('${profileArgument}') -and $candidate.CommandLine -like '*--remote-debugging-port=*') { taskkill.exe /PID ${previous.pid} /T /F; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; Write-Output 'stopped:${previous.pid}' }`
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
          background: getComputedStyle(element).backgroundColor, color: getComputedStyle(element).color }
      })
      // Windows fractional DPI can leave a subpixel box beyond integer
      // innerWidth/innerHeight even when there is no document overflow.
      const tolerance = 1
      assert.ok(!result.overflow && result.hit && result.box.left >= -tolerance && result.box.top >= -tolerance
        && result.box.right <= result.viewport[0] + tolerance && result.box.bottom <= result.viewport[1] + tolerance, JSON.stringify(result))
      return result
    }
    for (const [theme, label] of (bootOnly ? [] : [['light', '浅色'], ['dark', '深色']])) {
      await openSettings()
      await settings.getByRole('button', { name: '通用设置', exact: true }).click()
      await settings.getByText(label, { exact: true }).click()
      await page.waitForFunction(value => document.documentElement.style.colorScheme === value, theme)
      await settings.getByRole('button', { name: '关闭', exact: true }).click()
      await settings.waitFor({ state: 'hidden' })
      await openManager()
      for (const [width, height] of [[1280, 800], [1024, 700], [920, 660]]) {
        await resize(width, height)
        const add = manager.getByRole('button', { name: '新建', exact: true })
        const search = manager.getByRole('searchbox')
        const record = { theme, width, height, add: await geometry(add), search: await geometry(search) }
        checks.push(record)
        await manager.locator('[aria-busy="false"]').first().waitFor({ state: 'attached' })
        record.listShot = `shots/${reviewName}-list-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.listShot), animations: 'disabled' })
        await search.fill('migration-no-match')
        const filter = manager.locator('.dshScheduleStatusFilter')
        const segments = filter.getByRole('radio')
        assert.equal(await segments.count(), 3)
        for (let index = 0; index < 3; index++) {
          const segment = segments.nth(index)
          await segment.click()
          assert.equal(await segment.getAttribute('aria-checked'), 'true')
          assert.equal(await search.inputValue(), 'migration-no-match')
          await geometry(segment)
        }
        await manager.getByRole('button', { name: '清空搜索', exact: true }).click()
        assert.equal(await search.inputValue(), '')
        await openSettings()
        await settings.getByRole('button', { name: '通用设置', exact: true }).click()
        const permission = settings.locator('.oY77xG_row .dshSettingsControl button').first()
        await permission.waitFor()
        record.permission = await geometry(permission)
        record.permissionShot = `shots/${reviewName}-settings-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.permissionShot), animations: 'disabled' })
        await permission.click()
        const full = page.getByRole('option', { name: '完全权限', exact: true })
        await full.click()
        const dialog = page.getByRole('dialog', { name: '确认启用完全权限？', exact: true })
        await dialog.waitFor()
        assert.equal(await dialog.getByRole('button', { name: '启用完全权限', exact: true }).isDisabled(), true)
        record.dialog = await geometry(dialog)
        record.dialogShot = `shots/${reviewName}-risk-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.dialogShot), animations: 'disabled' })
        await dialog.getByRole('button', { name: '取消', exact: true }).click()
        await dialog.waitFor({ state: 'hidden' })
        await verifyAdditional?.({ page, settings, manager, geometry, openSettings, theme, width, height, output, record })
        await settings.getByRole('button', { name: '关闭', exact: true }).click()
        await settings.waitFor({ state: 'hidden' })
        await openManager()
      }
    }
    if (checks.length) assert.notEqual(checks[0].search.color, checks.at(-1).search.color)
    await resize(1280, 800)
    if (!skipResidentControls) {
      await openSettings()
      await settings.getByRole('button', { name: '通用设置', exact: true }).click()
      await settings.getByText('浅色', { exact: true }).click()
      await settings.getByRole('button', { name: '关闭', exact: true }).click()
      await settings.waitFor({ state: 'hidden' })
      await openManager()
    }
    await page.bringToFront()
    passed = true
  } catch (error) {
    problems.push({ error: error.stack })
    if (page && !page.isClosed()) {
      await page.screenshot({ path: join(output, `shots/${reviewName}-failure.png`) })
      await fs.writeFile(join(output, `${reviewName}-failure.txt`), await page.locator('body').innerText())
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
    const report = { verdict: passed ? 'PASS' : 'FAIL', pid: child.pid, retained: passed, profile, runtimeOffset,
      executable: applicationExecutable ?? join(repo, 'node_modules/electron/dist/electron.exe'), directory: applicationDirectory ?? repo,
      replacedPids, checks, problems }
    await fs.writeFile(join(output, `${reviewName}-report.json`), JSON.stringify(report, null, 2))
    await fs.writeFile(join(output, `${reviewName}-report.md`), [`# ${reviewName} source migration`, '', `**${report.verdict}**`, '',
      `Real Windows Electron; isolated Profile: ${profile}; PID ${child.pid}; retained for review: ${passed}.`, '',
      reviewNote ?? (bootOnly ? 'Fresh-process persistence acceptance. See the caller-specific screenshot and assertions. Final window retained in light mode at 1280×800.' : 'Light/dark × three native window sizes. Actual Host schedule catalog, search/clear and status filtering preserve query. General-settings permission control, full-access risk gate disabled until acknowledgement, cancel without changing permissions, geometry and hit targets. Final window retained in light mode at 1280×800. No model request or scheduled task is executed.'), '',
      ...checks.map(row => `- ${row.theme} ${row.width}×${row.height}: [Tasks](${row.listShot}) · [Permission](${row.permissionShot}) · [Risk gate](${row.dialogShot})`), '',
      ...checks.flatMap(row => (row.extraShots ?? []).map(shot => `- ${row.theme} ${row.width}×${row.height}: [${shot.label}](${shot.path})`)), '',
      ...problems.map(problem => problem.error), ''].join('\n'))
    console.log(JSON.stringify({ verdict: report.verdict, pid: report.pid, retained: report.retained, profile, checks: checks.length, problems }))
  }
  return { pid: child.pid, profile, checks }
}
module.exports = { main }
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1 })
