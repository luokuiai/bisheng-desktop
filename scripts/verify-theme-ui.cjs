const { main } = require('./verify-permission-schedule-ui.cjs')
const { join } = require('node:path')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs/promises')
const assert = require('node:assert/strict')

async function verify() {
  async function verifyThemeBytes(page) {
    const html = await (await page.request.get(page.url())).text()
    const preload = [...html.matchAll(/<link[^>]+>/g)].map(match => match[0]).find(tag => tag.includes('@deepseek-ai/dsh-client-ui-theme/client.js'))
    assert.ok(preload, 'the owned theme is in the authenticated preload graph')
    const href = preload.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&')
    const response = await page.request.get(new URL(href, page.url()).href)
    assert.equal(response.status(), 200)
    assert.ok((await response.text()).includes((await fs.readFile('.build/owned-settings-ui/ui-theme/lib/client.js', 'utf8')).trim()), 'Harness serves the complete current owned theme build')
  }
  const initial = await main({
    reviewName: 'theme',
    verifyBoot: ({ page }) => verifyThemeBytes(page),
    async verifyAdditional({ page, settings, geometry, theme, width, output, record }) {
      await settings.getByRole('button', { name: '通用设置', exact: true }).click()
      const font = settings.locator('.bVCLcG_row .dshSettingsControl button').first()
      await font.click()
      await page.getByRole('option', { name: '16', exact: true }).click()
      await page.waitForFunction(() => document.body.style.getPropertyValue('--dsh-content-font-size') === '16px')
      record.font = await geometry(font)
      record.shared = await settings.locator('.dshSharedWorkspaceUi').first().evaluate(element => ({
        font: getComputedStyle(element).getPropertyValue('--font-inter'),
        surface: getComputedStyle(element).getPropertyValue('--color-background-primary-default'),
      }))
      assert.match(record.shared.font, /LUOKUI Inter/)
      assert.ok(record.shared.surface.trim())
      const path = `shots/theme-font-${theme}-${width}.png`
      await page.screenshot({ path: join(output, path), animations: 'disabled' })
      record.extraShots = [{ label: 'Font size 16', path }]
      if (theme !== 'dark' || width !== 920) {
        await font.click()
        await page.getByRole('option', { name: '14', exact: true }).click()
        await page.waitForFunction(() => document.body.style.getPropertyValue('--dsh-content-font-size') === '14px')
      }
    },
  })
  // Restart only this recorded isolated test process; retain the verified successor.
  const cleanup = `$candidate = Get-CimInstance Win32_Process -Filter 'ProcessId = ${initial.pid}'; if (-not $candidate -or $candidate.CommandLine -notlike '*bisheng-theme-*' -or $candidate.CommandLine -notlike '*--remote-debugging-port=*') { throw 'Theme test root identity changed' }; taskkill.exe /PID ${initial.pid} /T /F; exit $LASTEXITCODE`
  execFileSync('powershell.exe', ['-NoProfile', '-Command', cleanup], { stdio: 'pipe' })
  const successor = await main({
    reviewName: 'theme-restart', profileDirectory: initial.profile, bootOnly: true,
    async verifyBoot({ page, output }) {
      await verifyThemeBytes(page)
      await page.waitForFunction(() => document.body.style.getPropertyValue('--dsh-content-font-size') === '16px')
      assert.equal(await page.evaluate(() => document.documentElement.style.colorScheme), 'light')
      await page.screenshot({ path: join(output, 'shots/theme-restart-persisted.png'), animations: 'disabled' })
    },
  })
  const reportPath = join('.ui-verify', 'theme-report.json')
  const report = JSON.parse(await fs.readFile(reportPath, 'utf8'))
  report.retained = false
  report.supersededBy = successor.pid
  report.restartVerified = true
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2))
  await fs.appendFile(join('.ui-verify', 'theme-report.md'), `\nOriginal PID ${initial.pid} was stopped after its matrix. [Fresh-process persistence acceptance](theme-restart-report.md) passed; retained successor PID ${successor.pid}, same isolated Profile. [Persisted 16px font and light theme](shots/theme-restart-persisted.png).\n`)
}
verify().catch(error => { console.error(error); process.exitCode = 1 })
