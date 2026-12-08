const { main } = require('./verify-permission-schedule-ui.cjs')
const { createReviewModel, submitReview } = require('./ui-review-model.cjs')
const fs = require('node:fs/promises')
const { join } = require('node:path')
const assert = require('node:assert/strict')
let model, initialized = false

main({
  reviewName: 'deliverables',
  reviewNote: 'Light/dark × three native sizes. Five real present-tool files, four-card limit, expand/collapse and Markdown sidebar preview. Deterministic loopback-only model requests; no external model service or scheduled task is used. Shared permission/schedule geometry checks also pass.',
  async prepareProfile(profile) { model = await createReviewModel(profile, { fileCount: 5 }) },
  async verifyBoot({ page }) {
    const graph = await page.evaluate(() => window.__DSH_BOOT__)
    const batch = graph.batches.find(row => row.entries.includes('@deepseek-ai/dsh-client-ui-deliverables'))
    assert.ok(batch)
    const response = await page.request.get(new URL(batch.url, page.url()).href)
    assert.equal(response.status(), 200)
    assert.ok((await response.text()).includes((await fs.readFile('.build/owned-settings-ui/ui-deliverables/lib/client.js', 'utf8')).trim()))
  },
  async verifyAdditional({ page, settings, geometry, openSettings, theme, width, output, record }) {
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'hidden' })
    await page.locator('[data-workspace-route="/chat"]').first().click()
    if (!initialized) { await submitReview(page); initialized = true }
    const work = page.locator('#dsh-panel-work')
    const cards = work.locator('[data-presented-file]')
    await cards.first().waitFor()
    assert.equal(await cards.count(), 4)
    record.extraShots = []
    const shot = async id => {
      const path = `shots/deliverables-${id}-${theme}-${width}.png`
      await page.screenshot({ path: join(output, path), animations: 'disabled' })
      record.extraShots.push({ label: id, path })
    }
    await geometry(cards.first().getByRole('button').first())
    await shot('list')
    await work.getByRole('button', { name: '展开全部 5 个交付文件', exact: true }).click()
    assert.equal(await cards.count(), 5)
    await geometry(cards.last().getByRole('button').first())
    await shot('expanded')
    await work.getByRole('button', { name: '收起交付文件列表', exact: true }).click()
    assert.equal(await cards.count(), 4)
    const preview = cards.first().getByRole('button', { name: /^在侧边栏预览 / })
    await preview.click()
    const dock = page.locator('[data-sidebar-right-panel][data-sidebar-right-open] [data-dockkit-surface]')
    const tab = dock.getByRole('tab', { selected: true })
    await tab.waitFor()
    await geometry(tab)
    await shot('preview')
    await tab.locator('[data-dockkit-tab-close]').click()
    const collapse = dock.locator('[data-sidebar-right-toggle]').first()
    if (await collapse.isVisible()) await collapse.click()
    record.localModelRequests = model.requests
    await openSettings()
    await settings.waitFor()
  },
}).catch(error => { console.error(error); process.exitCode = 1 }).finally(async () => { await model?.close() })
