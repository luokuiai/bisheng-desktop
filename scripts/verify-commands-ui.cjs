const { main } = require('./verify-permission-schedule-ui.cjs')
const fs = require('node:fs/promises')
const { join } = require('node:path')
const assert = require('node:assert/strict')

main({
  reviewName: 'commands',
  async prepareProfile(profile) {
    const documents = join(profile, 'documents')
    await fs.mkdir(join(documents, 'luokuiai-eai/default-workspace'), { recursive: true })
    const web = join(profile, 'harness/profiles/web')
    await fs.mkdir(web, { recursive: true })
    await fs.writeFile(join(web, 'cordis.patch.yml'), `- id: workspace-controller\n  config:\n    documentsDirectory: ${JSON.stringify(documents)}\n`)
  },
  async verifyBoot({ page }) {
    const graph = await page.evaluate(() => window.__DSH_BOOT__)
    const batch = graph.batches.find(row => row.entries.includes('@deepseek-ai/dsh-client-ui-commands'))
    assert.ok(batch)
    const response = await page.request.get(new URL(batch.url, page.url()).href)
    assert.equal(response.status(), 200)
    assert.ok((await response.text()).includes((await fs.readFile('.build/owned-settings-ui/ui-commands/lib/client.js', 'utf8')).trim()))
  },
  async verifyAdditional({ page, settings, geometry, openSettings, theme, width, output, record }) {
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'hidden' })
    await page.locator('[data-workspace-route="/chat"]').first().click()
    const work = page.locator('#dsh-panel-work')
    const editor = work.locator('[contenteditable="true"]').first()
    const clear = async () => { await editor.focus(); await editor.press('Control+A'); await editor.press('Backspace') }
    record.extraShots = []
    const shot = async (id, label) => {
      const path = `shots/commands-${id}-${theme}-${width}.png`
      await page.screenshot({ path: join(output, path), animations: 'disabled' })
      record.extraShots.push({ label, path })
    }
    await clear()
    await editor.pressSequentially('/skills')
    const candidates = page.locator('[data-trigger-menu="/"]:not([data-exiting])')
    const skills = candidates.getByRole('option').filter({ hasText: 'skills' }).first()
    await geometry(skills)
    await skills.click()
    const popup = page.locator('[data-dsh-command-popup]')
    await popup.waitFor()
    record.popup = await geometry(popup)
    const search = popup.getByRole('textbox')
    await search.fill('migration-no-match')
    await geometry(search)
    await shot('popup', 'Command popup search and cancellation')
    await page.keyboard.press('Escape')
    await popup.waitFor({ state: 'hidden' })
    await clear()
    await editor.pressSequentially('/feedback')
    const feedback = candidates.getByRole('option').filter({ hasText: 'feedback' }).first()
    await geometry(feedback)
    await feedback.click()
    const dialog = page.getByRole('dialog', { name: '提交反馈', exact: true })
    await dialog.waitFor()
    await geometry(dialog)
    await shot('action', 'Command action opens the existing feedback dialog')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await clear()
    await openSettings()
    await settings.waitFor()
  },
}).catch(error => { console.error(error); process.exitCode = 1 })
