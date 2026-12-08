const { main } = require('./verify-permission-schedule-ui.cjs')
const fs = require('node:fs/promises')
const { join } = require('node:path')
const assert = require('node:assert/strict')

main({
  reviewName: 'sidebar',
  async verifyBoot({ page }) {
    const html = await (await page.request.get(page.url())).text()
    const preload = [...html.matchAll(/<link[^>]+>/g)].map(match => match[0]).find(tag => tag.includes('@deepseek-ai/dsh-client-ui-sidebar/client.js'))
    assert.ok(preload, 'owned sidebar is in the actual Host preload graph')
    const href = preload.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&')
    const response = await page.request.get(new URL(href, page.url()).href)
    assert.equal(response.status(), 200)
    assert.ok((await response.text()).includes((await fs.readFile('.build/owned-settings-ui/ui-sidebar/lib/client.js', 'utf8')).trim()))
  },
  async verifyAdditional({ page, settings, geometry, openSettings, theme, width, output, record }) {
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'hidden' })
    const root = page.locator('[data-dsh-sidebar-root]')
    await root.waitFor({ state: 'attached' })
    assert.equal(await root.count(), 1)
    const chat = page.locator('[data-workspace-route="/chat"]').first()
    await chat.click()
    const work = page.locator('#dsh-panel-work')
    await work.waitFor()
    await page.evaluate(() => { window.__dshSidebarReviewWork = document.querySelector('#dsh-panel-work') })
    const toggle = page.locator('[data-workspace-sidebar-toggle]').first()
    record.extraShots = []
    record.sidebarStates = []
    for (let index = 0; index < 2; index++) {
      const before = await toggle.getAttribute('aria-expanded')
      await toggle.focus()
      await page.keyboard.press('Enter')
      await page.waitForFunction(value => document.querySelector('[data-workspace-sidebar-toggle]')?.getAttribute('aria-expanded') !== value, before)
      record.sidebarStates.push(await toggle.getAttribute('aria-expanded'))
      await geometry(toggle)
      // Desktop owns the visible navigation; the native fallback remains
      // mounted and hidden by the existing content-slot integration.
      record.nativeFallbackVisible = await root.isVisible()
      record.sidebar = await geometry(record.nativeFallbackVisible ? root : toggle)
      assert.equal(await root.count(), 1)
      const shot = `shots/sidebar-navigation-${index}-${theme}-${width}.png`
      await page.screenshot({ path: join(output, shot), animations: 'disabled' })
      record.extraShots.push({ label: `Sidebar expanded=${record.sidebarStates.at(-1)}`, path: shot })
    }
    await page.getByRole('button', { name: '插件', exact: true }).first().click()
    await page.locator('[data-plugin-panel]').waitFor()
    await chat.click()
    await work.waitFor()
    assert.equal(await page.evaluate(() => document.querySelector('#dsh-panel-work') === window.__dshSidebarReviewWork), true)
    assert.equal(await page.locator('[data-dsh-account-launcher]').count(), 1)
    await openSettings()
    await settings.waitFor()
  },
}).catch(error => { console.error(error); process.exitCode = 1 })
