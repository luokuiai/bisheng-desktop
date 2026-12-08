const { main } = require('./verify-permission-schedule-ui.cjs')
const { join } = require('node:path')
const fs = require('node:fs/promises')
const { createHash } = require('node:crypto')
const assert = require('node:assert/strict')

main({
  reviewName: 'primitives',
  async verifyBoot({ page }) {
    const local = JSON.parse(await fs.readFile('.build/owned-frontend/desktop-source-build.json', 'utf8'))
    const metadata = await page.request.get(new URL('/desktop-source-build.json', page.url()).href)
    assert.equal(metadata.status(), 200)
    assert.deepEqual(await metadata.json(), local)
    const entry = await page.locator('script[type="module"][src]').first().getAttribute('src')
    const response = await page.request.get(new URL(entry, page.url()).href)
    assert.equal(response.status(), 200)
    assert.equal(createHash('sha256').update(await response.body()).digest('hex'), local.files[entry.replace(/^\.?\//, '').split('?')[0]])
  },
  async verifyAdditional({ page, settings, geometry, openSettings, theme, width, output, record }) {
    record.extraShots = []
    async function shot(label) {
      const path = `shots/primitives-${label}-${theme}-${width}.png`
      await page.screenshot({ path: join(output, path), animations: 'disabled' })
      record.extraShots.push({ label, path })
    }
    const shortcuts = settings.getByRole('button', { name: '编辑快捷键', exact: true })
    await shortcuts.click()
    const shortcutDialog = page.getByRole('dialog', { name: '快捷键', exact: true })
    await shortcutDialog.waitFor()
    await geometry(shortcutDialog)
    await shot('shortcuts')
    await page.keyboard.press('Escape')
    await shortcutDialog.waitFor({ state: 'hidden' })
    for (const label of ['模型', 'Agent 预设', '内置插件']) {
      await settings.getByRole('button', { name: label, exact: true }).click()
      await geometry(settings.getByRole('button', { name: '关闭', exact: true }))
      await shot(label === '模型' ? 'models' : label === 'Agent 预设' ? 'presets' : 'inventory')
    }
    const inventorySearch = settings.getByRole('searchbox', { name: '搜索插件', exact: true })
    await inventorySearch.fill('ui-chat')
    await inventorySearch.clear()
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: '插件', exact: true }).first().click()
    const plugins = page.locator('[data-plugin-panel]')
    const add = plugins.getByRole('button', { name: '添加插件', exact: true })
    await add.waitFor()
    await geometry(add)
    await plugins.getByRole('button', { name: '刷新', exact: true }).click()
    await shot('plugins')
    await add.click()
    const dialog = page.getByRole('dialog', { name: '添加插件', exact: true })
    await dialog.waitFor()
    await geometry(dialog)
    const spec = dialog.getByRole('textbox', { name: '包名或地址', exact: true })
    await spec.fill('luokui-ai-plugin-whale-pet')
    await geometry(spec)
    await shot('install')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await add.evaluate(element => element === document.activeElement), true)
    // Restore the settings owner expected by the shared verification runner.
    await openSettings()
    await settings.waitFor()
  },
}).catch(error => { console.error(error); process.exitCode = 1 })
