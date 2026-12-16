const { main } = require('./verify-permission-schedule-ui.cjs')
const fs = require('node:fs/promises')
const { join } = require('node:path')
const assert = require('node:assert/strict')

main({
  reviewName: 'layout',
  async verifyBoot({ page }) {
    const html = await (await page.request.get(page.url())).text()
    const preload = [...html.matchAll(/<link[^>]+>/g)].map(match => match[0]).find(tag => tag.includes('@deepseek-ai/dsh-client-ui-layout/client.js'))
    assert.ok(preload)
    const href = preload.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&')
    const response = await page.request.get(new URL(href, page.url()).href)
    assert.equal(response.status(), 200)
    assert.ok((await response.text()).includes((await fs.readFile('.build/owned-settings-ui/ui-layout/lib/client.js', 'utf8')).trim()))
  },
  async verifyAdditional({ page, settings, geometry, openSettings, theme, width, output, record }) {
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'hidden' })
    const chat = page.locator('[data-workspace-route="/chat"]').first()
    await chat.click()
    const work = page.locator('#dsh-panel-work')
    await work.waitFor()
    assert.equal(await work.count(), 1)
    assert.equal(await page.locator('.pI_x6G_frame').count(), 1)
    await page.evaluate(() => { window.__dshLayoutReviewNode = document.querySelector('#dsh-panel-work') })
    const rail = page.locator('.dshWorkspaceRail')
    assert.equal(await rail.count(), 1)
    assert.equal(await page.locator('[data-workspace-sidebar-toggle]').count(), 0)
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Backslash' : 'Control+Backslash')
    assert.equal(await rail.evaluate(element => getComputedStyle(element).inlineSize), '60px')
    record.navigation = await geometry(rail)
    record.frame = await geometry(page.locator('.pI_x6G_frame'))
    const path = `shots/layout-fixed-rail-${theme}-${width}.png`
    await page.screenshot({ path: join(output, path), animations: 'disabled' })
    record.extraShots = [{ label: 'Fixed workspace navigation', path }]
    await page.getByRole('button', { name: '插件', exact: true }).first().click()
    await page.locator('[data-plugin-panel]').waitFor()
    await chat.click()
    await work.waitFor()
    assert.equal(await page.evaluate(() => document.querySelector('#dsh-panel-work') === window.__dshLayoutReviewNode), true)
    assert.equal(await work.count(), 1)
    assert.ok(await page.locator('[data-side="rightbar"]').count() <= 1)
    await openSettings()
    await settings.waitFor()
  },
}).catch(error => { console.error(error); process.exitCode = 1 })
