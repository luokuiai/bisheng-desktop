const { join } = require('node:path')
const fs = require('node:fs/promises')
const assert = require('node:assert/strict')
const { _electron } = require(join(process.env.USERPROFILE, '.config/opencode/skills/ui-verify/node_modules/playwright'))

async function main() {
  const repo = process.cwd(), output = join(repo, '.ui-verify')
  const profile = await fs.mkdtemp(join(process.env.LOCALAPPDATA, 'Temp/opencode/bisheng-inventory-'))
  const checks = [], problems = [], processes = []
  await fs.mkdir(join(output, 'shots'), { recursive: true })
  let app, page
  async function launch() {
    app = await _electron.launch({ executablePath: join(repo, 'node_modules/electron/dist/electron.exe'), args: [repo], cwd: repo,
      env: { ...process.env, BISHENG_DEV_USER_DATA: profile, BISHENG_DEV_PORT_OFFSET: '357' }, timeout: 30000 })
    processes.push({ pid: app.process().pid, launchedAt: new Date().toISOString() })
    page = await app.firstWindow()
    await page.waitForURL(url => url.hostname === '127.0.0.1', { timeout: 180000 })
    await page.locator('[data-dsh-account-launcher] button').first().waitFor({ timeout: 30000 })
    await page.keyboard.press('Control+,')
    const panel = page.locator('[data-dsh-settings-section]').first()
    if (!await panel.isVisible()) {
      await page.locator('[data-dsh-account-launcher] button').first().click()
      await page.getByText(/^(设置|Settings)$/).last().click()
    }
    return panel
  }
  async function close() {
    if (!app) return
    const child = app.process()
    await app.close()
    assert.ok(child.exitCode !== null || child.signalCode !== null, 'previous test process exited')
    processes.at(-1).closedAt = new Date().toISOString()
    app = undefined
  }
  async function inventory(panel) {
    await panel.getByRole('button', { name: '内置插件', exact: true }).click()
    const tab = panel.getByRole('tab', { name: '插件列表', exact: true })
    if (await tab.count()) await tab.click()
    const search = panel.getByRole('searchbox', { name: '搜索插件', exact: true })
    await search.waitFor({ timeout: 20000 })
    return search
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
  try {
    let panel = await launch()
    for (const [theme, label] of [['light', '浅色'], ['dark', '深色']]) {
      await panel.getByRole('button', { name: '通用设置', exact: true }).click()
      await panel.getByText(label, { exact: true }).click()
      await page.waitForFunction(value => document.documentElement.style.colorScheme === value, theme)
      const search = await inventory(panel)
      const win = await app.browserWindow(page)
      for (const [width, height] of [[1280, 800], [1024, 700], [920, 660]]) {
        await win.evaluate((window, size) => window.setContentSize(...size), [width, height])
        await page.waitForFunction(([w, h]) => Math.abs(innerWidth - w) <= 2 && Math.abs(innerHeight - h) <= 2, [width, height])
        const record = { theme, width, height }
        checks.push(record)
        const preset = panel.locator('[data-plugin-scope=preset]')
        const currentId = await preset.getAttribute('data-preset-id')
        const switcher = panel.getByRole('button', { name: '选择要查看的 Agent 预设', exact: true })
        record.switcher = await geometry(switcher)
        await switcher.click()
        const menu = page.getByRole('menu').last()
        await menu.waitFor()
        record.menu = await geometry(menu)
        await page.keyboard.press('Escape')
        await menu.waitFor({ state: 'hidden' })
        assert.equal(await switcher.evaluate(element => element === document.activeElement), true)
        const card = preset.locator('[data-plugin-module]').first()
        await card.waitFor()
        const moduleName = await card.getAttribute('data-plugin-module')
        await search.fill(moduleName)
        await preset.locator('[data-plugin-module]').first().waitFor()
        record.search = await geometry(search)
        record.shot = `shots/plugin-inventory-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.shot), animations: 'disabled' })
        const cardButton = preset.locator('[data-plugin-module] > button').first()
        await cardButton.focus()
        await page.keyboard.press('Enter')
        assert.equal(await cardButton.getAttribute('aria-expanded'), 'true')
        const details = preset.locator('[data-loader-entry]').first()
        await details.waitFor()
        record.details = await geometry(details)
        record.detailsShot = `shots/plugin-inventory-details-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.detailsShot), animations: 'disabled' })
        await cardButton.focus()
        await page.keyboard.press('Enter')
        assert.equal(await cardButton.getAttribute('aria-expanded'), 'false')
        await search.fill('no-such-plugin-7291')
        await panel.getByText('没有匹配的插件。', { exact: true }).waitFor()
        await search.clear()
        assert.equal(await preset.getAttribute('data-preset-id'), currentId)
        const globalToggle = panel.getByRole('button', { name: '全局插件', exact: true })
        await globalToggle.focus()
        await page.keyboard.press('Enter')
        assert.equal(await globalToggle.getAttribute('aria-expanded'), 'true')
        assert.ok(await panel.locator('[data-plugin-scope=global] [data-plugin-module]').count() > 0)
        await page.keyboard.press('Enter')
        assert.equal(await globalToggle.getAttribute('aria-expanded'), 'false')
      }
    }
    assert.notEqual(checks[0].search.background, checks.at(-1).search.background)
    await close()
    panel = await launch()
    await inventory(panel)
    assert.ok(await panel.locator('[data-plugin-scope=preset] [data-plugin-module]').count() > 0)
    checks.push({ freshProcessInventoryLoaded: true })
  } catch (error) {
    problems.push({ error: error.stack })
    if (page && !page.isClosed()) {
      await page.screenshot({ path: join(output, 'shots/plugin-inventory-failure.png') })
      await fs.writeFile(join(output, 'plugin-inventory-failure.txt'), await page.locator('body').innerText())
    }
    throw error
  } finally {
    await close()
    const report = { verdict: problems.length ? 'FAIL' : 'PASS', profile, processes, checks, problems }
    await fs.writeFile(join(output, 'plugin-inventory-report.json'), JSON.stringify(report, null, 2))
    await fs.writeFile(join(output, 'plugin-inventory-report.md'), ['# Plugin inventory source migration', '', `**${report.verdict}**`, '',
      `Real Windows Electron; isolated Profile: ${profile}. Processes: ${processes.map(process => process.pid).join(', ')}. All closed after verification.`, '',
      'Light/dark × three window sizes. Actual host inventory, search/no-match/reset, preset popup bounds and Escape/focus return, card keyboard expansion and original identities, global fold state, hit testing and fresh process loading.', '',
      ...checks.filter(row => row.shot).map(row => `- ${row.theme} ${row.width}×${row.height}: [List](${row.shot}) · [Details](${row.detailsShot})`), '',
      ...problems.map(problem => problem.error), ''].join('\n'))
    console.log(JSON.stringify(report))
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
