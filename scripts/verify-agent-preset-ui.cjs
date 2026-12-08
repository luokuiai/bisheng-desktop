const { join } = require('node:path')
const fs = require('node:fs/promises')
const assert = require('node:assert/strict')
const { _electron } = require(join(process.env.USERPROFILE, '.config/opencode/skills/ui-verify/node_modules/playwright'))

async function main() {
  const repo = process.cwd(), output = join(repo, '.ui-verify')
  const profile = await fs.mkdtemp(join(process.env.LOCALAPPDATA, 'Temp/opencode/bisheng-preset-'))
  await fs.mkdir(join(output, 'shots'), { recursive: true })
  const app = await _electron.launch({ executablePath: join(repo, 'node_modules/electron/dist/electron.exe'), args: [repo], cwd: repo,
    env: { ...process.env, BISHENG_DEV_USER_DATA: profile, BISHENG_DEV_PORT_OFFSET: '355' }, timeout: 30000 })
  const pid = app.process().pid, checks = [], problems = []
  try {
    const page = await app.firstWindow()
    await page.waitForURL(url => url.hostname === '127.0.0.1', { timeout: 60000 })
    await page.locator('[data-dsh-account-launcher] button').first().waitFor({ timeout: 30000 })
    await page.keyboard.press('Control+,')
    const panel = page.locator('[data-dsh-settings-section]').first()
    if (!await panel.isVisible()) {
      await page.locator('[data-dsh-account-launcher] button').first().click()
      await page.getByText(/^(设置|Settings)$/).last().click()
    }
    const win = await app.browserWindow(page)
    for (const [theme, label] of [['light', '浅色'], ['dark', '深色']]) {
      await panel.getByRole('button', { name: '通用设置', exact: true }).click()
      await panel.getByText(label, { exact: true }).click()
      await page.waitForFunction(value => document.documentElement.style.colorScheme === value, theme)
      await panel.getByRole('button', { name: 'Agent 预设', exact: true }).click()
      const search = panel.getByRole('searchbox', { name: '搜索预设' })
      await search.waitFor()
      await panel.locator('[data-agent-preset-id]').first().waitFor()
      for (const [width, height] of [[1280, 800], [1024, 700], [920, 660]]) {
        await win.evaluate((window, size) => window.setContentSize(...size), [width, height])
        await page.waitForFunction(([w, h]) => Math.abs(innerWidth - w) <= 2 && Math.abs(innerHeight - h) <= 2, [width, height])
        const row = { theme, width, height }
        checks.push(row)
        const count = await panel.locator('[data-agent-preset-id]').count()
        await search.fill('no-matching-preset-7291')
        await page.waitForFunction(() => !document.querySelector('[data-agent-preset-id]'))
        await search.clear()
        await panel.locator('[data-agent-preset-id]').first().waitFor()
        assert.equal(await panel.locator('[data-agent-preset-id]').count(), count)
        await search.scrollIntoViewIfNeeded()
        row.layout = await search.evaluate(element => {
          const box = element.getBoundingClientRect()
          return { box: box.toJSON(), viewport: [innerWidth, innerHeight], overflow: document.documentElement.scrollWidth > innerWidth,
            hit: element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)), background: getComputedStyle(element).backgroundColor }
        })
        assert.ok(row.layout.hit && !row.layout.overflow && row.layout.box.left >= 0 && row.layout.box.right <= row.layout.viewport[0])
        row.shot = `shots/agent-preset-${theme}-${width}.png`
        await page.screenshot({ path: join(output, row.shot), animations: 'disabled' })
        await panel.getByRole('button', { name: /^模式说明:/ }).first().click()
        const dialog = page.locator('[role=dialog]:not([data-dsh-settings-section])').last()
        await dialog.waitFor()
        await dialog.getByRole('tab', { name: '如何使用', exact: true }).click()
        assert.equal(await dialog.getByRole('tab', { name: '如何使用', exact: true }).getAttribute('aria-selected'), 'true')
        row.dialog = await dialog.evaluate(element => {
          const box = element.getBoundingClientRect()
          return { box: box.toJSON(), width: innerWidth, height: innerHeight }
        })
        assert.ok(row.dialog.box.left >= 0 && row.dialog.box.right <= row.dialog.width && row.dialog.box.top >= 0 && row.dialog.box.bottom <= row.dialog.height)
        row.guideShot = `shots/agent-preset-guide-${theme}-${width}.png`
        await page.screenshot({ path: join(output, row.guideShot), animations: 'disabled' })
        await dialog.getByRole('button', { name: '关闭', exact: true }).click()
        await dialog.waitFor({ state: 'hidden' })
      }
    }
    assert.notEqual(checks[0].layout.background, checks.at(-1).layout.background)
    // Exercise the real Desktop route with a malformed archive; no preset is installed.
    await panel.locator('input[type=file]').setInputFiles({ name: 'invalid.dshpreset', mimeType: 'application/zip', buffer: Buffer.from('invalid archive') })
    await panel.getByRole('alert').last().waitFor({ timeout: 15000 })
    checks.push({ malformedArchive: await panel.getByRole('alert').last().innerText() })
  } catch (error) {
    problems.push({ error: error.stack })
    throw error
  } finally {
    await app.close()
    const report = { verdict: problems.length ? 'FAIL' : 'PASS', pid, profile, closed: true, checks, problems }
    await fs.writeFile(join(output, 'agent-preset-report.json'), JSON.stringify(report, null, 2))
    await fs.writeFile(join(output, 'agent-preset-report.md'), [ '# Agent preset source migration', '', `**${report.verdict}**`, '',
      `Real Windows Electron; isolated Profile: ${profile}; test PID ${pid}, closed after verification.`, '',
      'Search filtering and reset, official DaisyUI input themes, guide tabs and closing, viewport bounds and hit testing, malformed archive error through the real host route.', '',
      ...checks.filter(row => row.shot).map(row => `- ${row.theme} ${row.width}×${row.height}: [Settings](${row.shot}) · [Guide](${row.guideShot})`), '',
      ...problems.map(problem => problem.error), '' ].join('\n'))
    console.log(JSON.stringify({ verdict: report.verdict, pid, profile, checks: checks.length, problems }))
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
