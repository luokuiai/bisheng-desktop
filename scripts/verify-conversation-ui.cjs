const { main } = require('./verify-permission-schedule-ui.cjs')
const fs = require('node:fs/promises')
const { join } = require('node:path')
const assert = require('node:assert/strict')

main({
  reviewName: 'conversation',
  async prepareProfile(profile) {
    const documents = join(profile, 'documents')
    await fs.mkdir(join(documents, 'luokuiai-eai/default-workspace'), { recursive: true })
    const web = join(profile, 'harness/profiles/web')
    await fs.mkdir(web, { recursive: true })
    await fs.writeFile(join(web, 'cordis.patch.yml'), `- id: workspace-controller\n  config:\n    documentsDirectory: ${JSON.stringify(documents)}\n`)
  },
  async verifyBoot({ page }) {
    const graph = await page.evaluate(() => window.__DSH_BOOT__)
    const batch = graph.batches.find(row => row.entries.includes('@deepseek-ai/dsh-client-ui-conversation'))
    assert.ok(batch)
    const response = await page.request.get(new URL(batch.url, page.url()).href)
    assert.equal(response.status(), 200)
    assert.ok((await response.text()).includes((await fs.readFile('.build/owned-settings-ui/ui-conversation/lib/client.js', 'utf8')).trim()))
  },
  async verifyAdditional({ page, settings, geometry, openSettings, theme, width, output, record }) {
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'hidden' })
    await page.locator('[data-workspace-route="/chat"]').first().click()
    const work = page.locator('#dsh-panel-work')
    const editor = work.locator('[contenteditable="true"]').first()
    await geometry(editor)
    record.extraShots = []
    const shot = async id => {
      const path = `shots/conversation-${id}-${theme}-${width}.png`
      await page.screenshot({ path: join(output, path), animations: 'disabled' })
      record.extraShots.push({ label: id, path })
    }
    await editor.fill('Migration draft: preserve text and attachments')
    await editor.press('Shift+Enter')
    await editor.pressSequentially('Second line')
    await geometry(work.locator('[data-composer-card]').first())
    await shot('draft')
    const rail = work.locator('[data-dsh-composer-attachments]')
    await work.locator('input[type="file"]').first().setInputFiles({
      name: 'conversation-review.md', mimeType: 'text/markdown', buffer: Buffer.from('# Conversation preview\n'),
    })
    const file = rail.locator('button').filter({ hasText: 'conversation-review.md' })
    await file.waitFor()
    await file.click()
    const dock = page.locator('[data-sidebar-right-panel][data-sidebar-right-open] [data-dockkit-surface]')
    const tab = dock.getByRole('tab', { selected: true })
    await tab.waitFor()
    await geometry(tab)
    assert.ok((await editor.innerText()).includes('Second line'))
    await shot('preview')
    await tab.locator('[data-dockkit-tab-close]').click()
    const collapse = dock.locator('[data-sidebar-right-toggle]').first()
    if (await collapse.isVisible()) await collapse.click()
    await rail.locator('button[aria-label*="conversation-review.md"]').click()
    await editor.focus()
    await editor.press('Control+A')
    await editor.press('Backspace')
    await openSettings()
    await settings.waitFor()
  },
}).catch(error => { console.error(error); process.exitCode = 1 })
