const { main } = require('./verify-permission-schedule-ui.cjs')
const fs = require('node:fs/promises')
const { join } = require('node:path')
const assert = require('node:assert/strict')

main({
  reviewName: 'model-selection',
  async prepareProfile(profile) {
    const documents = join(profile, 'documents')
    await fs.mkdir(join(documents, 'luokuiai-eai/default-workspace'), { recursive: true })
    const web = join(profile, 'harness/profiles/web')
    await fs.mkdir(web, { recursive: true })
    // Explicit local catalog; no model request is made by this verifier.
    const providers = { 'migration-check': { displayName: 'Migration check', api: 'openai-completions', baseURL: 'http://127.0.0.1:1/v1',
      models: ['alpha', 'beta'].map(id => ({ id, name: `Migration ${id}`, reasoningEfforts: { low: 'low', high: 'high' } })) } }
    await fs.writeFile(join(web, 'cordis.patch.yml'), `- id: workspace-controller\n  config:\n    documentsDirectory: ${JSON.stringify(documents)}\n- id: llm-pi-ai\n  config:\n    providers: ${JSON.stringify(providers)}\n`)
  },
  async verifyBoot({ page }) {
    const graph = await page.evaluate(() => window.__DSH_BOOT__)
    const batch = graph.batches.find(row => row.entries.includes('@deepseek-ai/dsh-client-ui-model-selection'))
    assert.ok(batch)
    const response = await page.request.get(new URL(batch.url, page.url()).href)
    assert.equal(response.status(), 200)
    assert.ok((await response.text()).includes((await fs.readFile('.build/owned-settings-ui/ui-model-selection/lib/client.js', 'utf8')).trim()))
  },
  async verifyAdditional({ page, settings, geometry, openSettings, theme, width, output, record }) {
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'hidden' })
    await page.locator('[data-workspace-route="/chat"]').first().click()
    const work = page.locator('#dsh-panel-work')
    const trigger = work.getByRole('button', { name: /请选择模型|选择模型，当前/ }).first()
    const picker = page.getByRole('dialog', { name: '模型选择', exact: true })
    const openPicker = async () => { await trigger.click(); await picker.waitFor() }
    record.extraShots = []
    const shot = async (id, label) => {
      const path = `shots/model-selection-${id}-${theme}-${width}.png`
      await page.screenshot({ path: join(output, path), animations: 'disabled' })
      record.extraShots.push({ label, path })
    }
    await openPicker()
    await picker.getByRole('tab', { name: 'Migration check', exact: true }).click()
    const beta = picker.getByRole('radio', { name: 'Migration check Migration beta', exact: true })
    await geometry(beta)
    record.picker = await geometry(picker)
    await shot('catalog', 'Source model catalog and Desktop picker')
    await beta.click()
    await picker.waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.querySelector('#dsh-panel-work')?.textContent.includes('Migration beta'))
    await openPicker()
    const selected = picker.getByRole('radio', { name: 'Migration check Migration beta', exact: true })
    assert.equal(await selected.getAttribute('aria-checked'), 'true')
    const effort = picker.getByRole('button', { name: /^推理等级/ })
    await effort.click()
    const effortDialog = page.getByRole('dialog', { name: '推理等级', exact: true })
    await effortDialog.waitFor()
    const slider = effortDialog.getByRole('slider')
    // React Aria uses a clipped native input for keyboard accessibility;
    // its visible track belongs to the dialog's layout, not that input box.
    await geometry(effortDialog)
    await slider.focus()
    await page.keyboard.press('End')
    // Selection commits on keyup, then the Host projection replaces the
    // temporary slider preview. Wait for that controlled value to return.
    await page.waitForFunction(element => element.value === element.max, await slider.elementHandle())
    assert.equal(await slider.inputValue(), await slider.getAttribute('max'))
    await shot('effort', 'Reasoning effort selection')
    await page.keyboard.press('Escape')
    await effortDialog.waitFor({ state: 'hidden' })
    await page.keyboard.press('Escape')
    await picker.waitFor({ state: 'hidden' })
    await openSettings()
    await settings.waitFor()
  },
}).catch(error => { console.error(error); process.exitCode = 1 })
