const { join } = require('node:path')
const fs = require('node:fs/promises')
const assert = require('node:assert/strict')
const { _electron } = require(join(process.env.USERPROFILE, '.config/opencode/skills/ui-verify/node_modules/playwright'))

async function main() {
  const repo = process.cwd(), output = join(repo, '.ui-verify')
  const profile = await fs.mkdtemp(join(process.env.LOCALAPPDATA, 'Temp/opencode/bisheng-models-'))
  const checks = [], problems = [], processes = []
  await fs.mkdir(join(output, 'shots'), { recursive: true })
  let app, page
  async function launch() {
    app = await _electron.launch({ executablePath: join(repo, 'node_modules/electron/dist/electron.exe'), args: [repo], cwd: repo,
      env: { ...process.env, BISHENG_DEV_USER_DATA: profile, BISHENG_DEV_PORT_OFFSET: '356' }, timeout: 30000 })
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
    assert.ok(child.exitCode !== null || child.signalCode !== null, 'previous test desktop exited before next launch')
    processes.at(-1).closedAt = new Date().toISOString()
    app = undefined
  }
  async function inspect(locator) {
    await locator.scrollIntoViewIfNeeded()
    const data = await locator.evaluate(element => {
      const rect = element.getBoundingClientRect()
      return { rect: rect.toJSON(), viewport: [innerWidth, innerHeight], overflow: document.documentElement.scrollWidth > innerWidth,
        hit: element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
        background: getComputedStyle(element).backgroundColor }
    })
    assert.ok(data.hit && !data.overflow && data.rect.left >= 0 && data.rect.right <= data.viewport[0]
      && data.rect.top >= 0 && data.rect.bottom <= data.viewport[1], JSON.stringify(data))
    return data
  }
  try {
    let panel = await launch()
    for (const [theme, label] of [['light', '浅色'], ['dark', '深色']]) {
      await panel.getByRole('button', { name: '通用设置', exact: true }).click()
      await panel.getByText(label, { exact: true }).click()
      await page.waitForFunction(value => document.documentElement.style.colorScheme === value, theme)
      await panel.getByRole('button', { name: '模型', exact: true }).click()
      const win = await app.browserWindow(page)
      for (const [width, height] of [[1280, 800], [1024, 700], [920, 660]]) {
        await win.evaluate((window, size) => window.setContentSize(...size), [width, height])
        await page.waitForFunction(([w, h]) => Math.abs(innerWidth - w) <= 2 && Math.abs(innerHeight - h) <= 2, [width, height])
        await panel.getByRole('button', { name: '添加模型提供商', exact: true }).click()
        await panel.getByRole('tab', { name: '自定义模型 API', exact: true }).click()
        const custom = panel.getByRole('tabpanel').filter({ has: page.getByRole('textbox', { name: 'Provider ID', exact: true }) })
        await custom.getByRole('textbox', { name: 'Provider ID', exact: true }).fill('migration-check')
        await custom.getByRole('textbox', { name: 'API 地址', exact: true }).fill('http://127.0.0.1:9/v1')
        // Password inputs have no implicit textbox role.
        const secret = custom.locator('input[aria-label="API 密钥"]')
        await secret.fill('test-only-not-a-real-key')
        assert.equal(await secret.getAttribute('type'), 'password')
        await custom.getByRole('button', { name: '显示密钥', exact: true }).click()
        assert.equal(await secret.getAttribute('type'), 'text')
        await secret.clear()
        await custom.getByRole('button', { name: '添加模型', exact: true }).click()
        await custom.getByRole('textbox', { name: '模型 ID 1', exact: true }).fill('model-one')
        await custom.getByRole('button', { name: '添加模型', exact: true }).click()
        await custom.getByRole('textbox', { name: '模型 ID 2', exact: true }).fill('model-two')
        const search = custom.getByRole('searchbox', { name: '搜索模型' })
        await search.fill('model-two')
        assert.equal(await custom.getByRole('textbox', { name: '模型 ID 1', exact: true }).count(), 0)
        await custom.getByRole('button', { name: '模型选项 2', exact: true }).click()
        await custom.getByRole('textbox', { name: '推理等级 2', exact: true }).fill('low, high, ')
        const vision = custom.getByRole('switch', { name: '支持图片输入 2', exact: true })
        await vision.check()
        const record = { theme, width, height, search: await inspect(search), vision: await inspect(vision),
          create: await inspect(custom.getByRole('button', { name: '创建提供商', exact: true })) }
        checks.push(record)
        await search.scrollIntoViewIfNeeded()
        record.shot = `shots/model-settings-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.shot), animations: 'disabled' })
        const reasoning = custom.getByRole('textbox', { name: '推理等级 2', exact: true })
        await reasoning.focus()
        await page.keyboard.press('Tab')
        await reasoning.evaluate(element => element.scrollIntoView({ block: 'center' }))
        record.reasoning = await inspect(reasoning)
        assert.equal(await reasoning.inputValue(), 'low, high')
        await vision.focus()
        await page.keyboard.press('Space')
        assert.equal(await vision.isChecked(), false)
        await page.keyboard.press('Space')
        assert.equal(await vision.isChecked(), true)
        await reasoning.evaluate(element => element.scrollIntoView({ block: 'center' }))
        record.advancedShot = `shots/model-settings-advanced-${theme}-${width}.png`
        await page.screenshot({ path: join(output, record.advancedShot), animations: 'disabled' })
        await panel.getByRole('tab', { name: '第三方模型提供商', exact: true }).click()
        await panel.getByRole('tab', { name: '自定义模型 API', exact: true }).click()
        assert.equal(await search.inputValue(), 'model-two')
        await custom.getByRole('textbox', { name: 'API 地址', exact: true }).fill('https://user:secret@example.test')
        assert.equal(await custom.getByRole('button', { name: '创建提供商', exact: true }).isDisabled(), true)
        await custom.getByRole('textbox', { name: 'API 地址', exact: true }).fill('http://127.0.0.1:9/v1')
        await search.clear()
        assert.equal(await custom.getByRole('textbox', { name: '模型 ID 1', exact: true }).inputValue(), 'model-one')
        await custom.getByRole('button', { name: '取消', exact: true }).click()
      }
    }
    // Commit one local-only provider without any real credential or network call.
    await panel.getByRole('button', { name: '添加模型提供商', exact: true }).click()
    await panel.getByRole('tab', { name: '自定义模型 API', exact: true }).click()
    let custom = panel.getByRole('tabpanel').filter({ has: page.getByRole('textbox', { name: 'Provider ID', exact: true }) })
    await custom.getByRole('textbox', { name: 'Provider ID', exact: true }).fill('migration-check')
    await custom.getByRole('textbox', { name: 'API 地址', exact: true }).fill('http://127.0.0.1:9/v1')
    await custom.getByRole('button', { name: '添加模型', exact: true }).click()
    await custom.getByRole('textbox', { name: '模型 ID 1', exact: true }).fill('model-one')
    await custom.getByRole('button', { name: '创建提供商', exact: true }).click()
    await panel.getByRole('button', { name: '编辑 migration-check', exact: true }).waitFor({ timeout: 15000 })
    await close()
    panel = await launch()
    await panel.getByRole('button', { name: '模型', exact: true }).click()
    await panel.getByRole('button', { name: '编辑 migration-check', exact: true }).click()
    await panel.locator('summary').filter({ hasText: '自定义设置' }).last().click()
    assert.equal(await panel.getByRole('textbox', { name: '模型 ID 1', exact: true }).last().inputValue(), 'model-one')
    checks.push({ persistedAfterFreshProcess: true })
  } catch (error) {
    problems.push({ error: error.stack })
    if (page && !page.isClosed()) {
      await page.screenshot({ path: join(output, 'shots/model-settings-failure.png') })
      await fs.writeFile(join(output, 'model-settings-failure.txt'), await page.locator('body').innerText())
    }
    throw error
  } finally {
    await close()
    const report = { verdict: problems.length ? 'FAIL' : 'PASS', profile, processes, checks, problems }
    await fs.writeFile(join(output, 'model-settings-report.json'), JSON.stringify(report, null, 2))
    await fs.writeFile(join(output, 'model-settings-report.md'), ['# Model settings source migration', '', `**${report.verdict}**`, '',
      `Real Windows Electron; isolated Profile: ${profile}. Processes: ${processes.map(process => process.pid).join(', ')}.`, '',
      'Two themes × three window sizes. Search/edit original indexes, image switches, reasoning draft, credential masking/reveal, tab draft retention, invalid endpoint gating, sticky action hit targets, local provider creation and persistence after restarting Electron.', '',
      ...checks.filter(row => row.shot).map(row => `- ${row.theme} ${row.width}×${row.height}: [Catalog](${row.shot}) · [Advanced](${row.advancedShot})`), '',
      'Known size warning: the compact DaisyUI switch is 33×20 CSS px. Bounds and keyboard operation are checked; the surrounding label enlarges the pointer target.', '',
      ...problems.map(problem => problem.error), ''].join('\n'))
    console.log(JSON.stringify(report))
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
