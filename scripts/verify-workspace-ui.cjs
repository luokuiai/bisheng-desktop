const { main } = require('./verify-permission-schedule-ui.cjs')
const fs = require('node:fs/promises')
const { join } = require('node:path')
const assert = require('node:assert/strict')

main({
  reviewName: 'workspace',
  async prepareProfile(profile) {
    const documents = join(profile, 'documents')
    await fs.mkdir(join(documents, 'luokuiai-eai/default-workspace'), { recursive: true })
    const web = join(profile, 'harness/profiles/web')
    await fs.mkdir(web, { recursive: true })
    await fs.writeFile(join(web, 'cordis.patch.yml'), `- id: workspace-controller\n  config:\n    documentsDirectory: ${JSON.stringify(documents)}\n`)
  },
  async verifyBoot({ page }) {
    const graph = await page.evaluate(() => window.__DSH_BOOT__)
    const id = '@deepseek-ai/dsh-client-ui-workspace'
    const batch = graph.batches.find(row => row.entries.includes(id))
    assert.ok(batch, 'workspace client is in the real Host graph')
    const response = await page.request.get(new URL(batch.url, page.url()).href)
    assert.equal(response.status(), 200)
    assert.ok((await response.text()).includes((await fs.readFile('.build/owned-settings-ui/ui-workspace/lib/client.js', 'utf8')).trim()))
  },
  async verifyAdditional({ page, settings, geometry, openSettings, theme, width, output, record }) {
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'hidden' })
    await page.locator('[data-workspace-route="/chat"]').first().click()
    const work = page.locator('#dsh-panel-work')
    await work.waitFor()
    const options = page.getByRole('button', { name: '视图选项', exact: true }).filter({ visible: true })
    const menu = page.locator('.dshWorkspaceViewOptions:visible')
    const pick = async label => {
      await options.click()
      await menu.waitFor()
      await menu.getByText(label, { exact: true }).click()
      await menu.waitFor({ state: 'hidden' })
    }
    record.extraShots = []
    const shot = async (id, label) => {
      const path = `shots/workspace-${id}-${theme}-${width}.png`
      await page.screenshot({ path: join(output, path), animations: 'disabled' })
      record.extraShots.push({ label, path })
    }
    for (const label of ['单列表', '按工作区树', '按工作区']) await pick(label)
    for (const label of ['手动排序', '最近更新', '仅显示已归档', '全部对话（显示已归档）', '隐藏已归档']) await pick(label)
    await geometry(options)
    const group = page.locator('[data-row-key^="workspace:"]:visible').first()
    await group.waitFor()
    await geometry(group)
    await options.click()
    record.options = await geometry(menu)
    await shot('options', 'Workspace grouping, sorting and archive filters')
    await page.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
    const actions = group.getByRole('button', { name: /工作区.*的操作/ })
    await group.hover()
    await actions.click()
    const popup = page.locator('.dshWorkspaceSidebarPopup:visible').last()
    await popup.waitFor()
    await geometry(popup)
    await shot('context', 'Workspace context menu')
    await popup.getByText('重命名', { exact: true }).click()
    const rename = page.getByRole('dialog', { name: '重命名工作区', exact: true })
    await rename.waitFor()
    await geometry(rename)
    await shot('rename', 'Workspace rename and cancellation')
    await rename.getByRole('button', { name: '取消', exact: true }).click()
    await rename.waitFor({ state: 'hidden' })
    const search = page.getByRole('button', { name: '搜索会话', exact: true }).filter({ visible: true })
    await search.click()
    const input = page.getByPlaceholder('搜索会话名称', { exact: true }).filter({ visible: true })
    await input.fill('migration-no-match')
    await geometry(input)
    await shot('search', 'Workspace history search')
    await page.keyboard.press('Escape')
    await group.waitFor()
    assert.equal(await work.count(), 1)
    await openSettings()
    await settings.waitFor()
  },
}).catch(error => { console.error(error); process.exitCode = 1 })
