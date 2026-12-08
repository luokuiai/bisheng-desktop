const { main } = require('./verify-permission-schedule-ui.cjs')
const { createReviewModel, submitReview } = require('./ui-review-model.cjs')
const fs = require('node:fs/promises')
const { join } = require('node:path')
const assert = require('node:assert/strict')
let model, initialized = false

main({
  reviewName: 'trajectory',
  reviewNote: 'Light/dark × three native sizes. Populated native trajectory, timeline, search, turn folding and return to conversation. Deterministic loopback-only model requests produce real present-tool events; no external model service or scheduled task is used. Shared permission/schedule geometry checks also pass.',
  async prepareProfile(profile) { model = await createReviewModel(profile) },
  async verifyBoot({ page }) {
    const graph = await page.evaluate(() => window.__DSH_BOOT__)
    const batch = graph.batches.find(row => row.entries.includes('@deepseek-ai/dsh-client-ui-trajectory'))
    assert.ok(batch)
    const response = await page.request.get(new URL(batch.url, page.url()).href)
    assert.equal(response.status(), 200)
    assert.ok((await response.text()).includes((await fs.readFile('.build/owned-settings-ui/ui-trajectory/lib/client.js', 'utf8')).trim()))
  },
  async verifyAdditional({ page, settings, geometry, openSettings, theme, width, output, record }) {
    if (!initialized) {
      await settings.getByRole('button', { name: '通用设置', exact: true }).click()
      await settings.getByRole('switch', { name: '显示代码工作视图', exact: true }).check()
    }
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'hidden' })
    await page.locator('[data-workspace-route="/chat"]').first().click()
    if (!initialized) { await submitReview(page); initialized = true }
    const work = page.locator('#dsh-panel-work')
    await work.getByRole('tab', { name: '轨迹', exact: true }).click()
    const view = work.locator('[data-dsh-conversation-view="trajectory"]')
    const search = view.getByRole('searchbox', { name: '搜索轨迹', exact: true })
    await geometry(search)
    record.extraShots = []
    const shot = async id => {
      const path = `shots/trajectory-${id}-${theme}-${width}.png`
      await page.screenshot({ path: join(output, path), animations: 'disabled' })
      record.extraShots.push({ label: id, path })
    }
    await shot('ledger')
    await view.getByRole('button', { name: '收起所有轮次', exact: true }).click()
    await geometry(view.getByRole('button', { name: '展开所有轮次', exact: true }))
    await shot('folded')
    await view.getByRole('button', { name: '展开所有轮次', exact: true }).click()
    await search.fill('migration-no-match')
    await shot('search')
    await search.fill('')
    const duration = view.getByRole('button', { name: '使用实际时长', exact: true })
    if (await duration.count()) await duration.click()
    record.localModelRequests = model.requests
    await work.getByRole('tab', { name: '对话', exact: true }).click()
    await openSettings()
    await settings.waitFor()
  },
}).catch(error => { console.error(error); process.exitCode = 1 }).finally(async () => { await model?.close() })
