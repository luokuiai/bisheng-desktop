const { main } = require('./verify-permission-schedule-ui.cjs')
const fs = require('node:fs/promises')
const { join } = require('node:path')
const assert = require('node:assert/strict')

main({
  reviewName: 'attachment',
  async prepareProfile(profile) {
    const documents = join(profile, 'documents')
    await fs.mkdir(join(documents, 'luokuiai-eai/default-workspace'), { recursive: true })
    const web = join(profile, 'harness/profiles/web')
    await fs.mkdir(web, { recursive: true })
    await fs.writeFile(join(web, 'cordis.patch.yml'), `- id: workspace-controller\n  config:\n    documentsDirectory: ${JSON.stringify(documents)}\n`)
  },
  async verifyBoot({ page, output }) {
    page.on('pageerror', error => { void fs.appendFile(join(output, 'attachment-browser-errors.log'), `${error.stack ?? error.message}\n`) })
    page.on('console', message => {
      if (message.type() === 'error') void fs.appendFile(join(output, 'attachment-browser-errors.log'), `${message.text()}\n`)
    })
    const graph = await page.evaluate(() => window.__DSH_BOOT__)
    const batch = graph.batches.find(row => row.entries.includes('@deepseek-ai/dsh-client-ui-attachment'))
    assert.ok(batch)
    const response = await page.request.get(new URL(batch.url, page.url()).href)
    assert.equal(response.status(), 200)
    assert.ok((await response.text()).includes((await fs.readFile('.build/owned-settings-ui/ui-attachment/lib/client.js', 'utf8')).trim()))
  },
  async verifyAdditional({ page, settings, geometry, openSettings, theme, width, output, record }) {
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'hidden' })
    await page.locator('[data-workspace-route="/chat"]').first().click()
    const work = page.locator('#dsh-panel-work')
    const rail = work.locator('[data-dsh-composer-attachments]')
    const fileName = 'attachment-review.md'
    const imageName = 'attachment-review.png'
    await work.locator('input[type="file"]').first().setInputFiles([
      { name: fileName, mimeType: 'text/markdown', buffer: Buffer.from('# Attachment review fixture\n') },
      { name: imageName, mimeType: 'image/png', buffer: await fs.readFile('build/icon.png') },
    ])
    await rail.waitFor()
    const file = rail.locator('button').filter({ hasText: fileName })
    await file.waitFor()
    record.file = await geometry(file)
    const image = rail.locator('[data-dsh-composer-image] button').first()
    await geometry(image)
    record.extraShots = []
    const shot = async (id, label) => {
      const path = `shots/attachment-${id}-${theme}-${width}.png`
      await page.screenshot({ path: join(output, path), animations: 'disabled' })
      record.extraShots.push({ label, path })
    }
    await shot('rail', 'Ready file card and image attachment')
    await image.click()
    const lightbox = page.getByRole('dialog').filter({ has: page.locator('img') })
    await lightbox.waitFor()
    record.lightbox = await geometry(lightbox)
    await shot('image', 'Original image preview')
    await page.keyboard.press('Escape')
    await lightbox.waitFor({ state: 'hidden' })
    await file.click()
    const dock = page.locator('[data-sidebar-right-panel][data-sidebar-right-open] [data-dockkit-surface]')
    await dock.waitFor()
    const tab = dock.getByRole('tab', { selected: true })
    await tab.waitFor()
    await geometry(tab)
    await shot('file', 'Uploaded file opens in the existing document preview')
    await tab.locator('[data-dockkit-tab-close]').click()
    const collapse = dock.locator('[data-sidebar-right-toggle]').first()
    if (await collapse.isVisible()) await collapse.click()
    const removeFile = rail.locator(`button[aria-label*="${fileName}"]`)
    const removeImage = rail.locator(`button[aria-label*="${imageName}"]`)
    await removeFile.click()
    await removeImage.click()
    await rail.waitFor({ state: 'detached' })
    await openSettings()
    await settings.waitFor()
  },
}).catch(error => { console.error(error); process.exitCode = 1 })
