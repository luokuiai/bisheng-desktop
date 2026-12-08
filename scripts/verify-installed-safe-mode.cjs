const { main } = require('./verify-permission-schedule-ui.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { join } = require('node:path')

main({
  reviewName: 'phase-five-installed-safe', bootOnly: true, applicationArguments: ['--safe-mode'],
  readySelector: '.pI_x6G_frame', skipResidentControls: true,
  reviewNote: 'Actual installed executable, fresh isolated Profile, --safe-mode. Verify Safe Mode profile, authenticated module graph, current renderer mounting and no shared Profile node_modules.',
  async verifyBoot({ page, profile, output }) {
    assert.ok(process.env.DSH_UI_REVIEW_EXECUTABLE, 'an installed executable is required')
    await fs.access(join(profile, 'harness/profiles/desktop-safe-mode/package.json'))
    await assert.rejects(fs.lstat(join(profile, 'harness/profiles/node_modules')), { code: 'ENOENT' })
    const graph = await page.evaluate(() => window.__DSH_BOOT__)
    assert.ok(graph.entries.some(entry => entry.id === '@deepseek-ai/dsh-client-ui-renderer'))
    assert.equal(await page.locator('.pI_x6G_frame').count(), 1)
    const log = await fs.readFile(join(profile, 'logs/harness.log'), 'utf8')
    assert.ok(log.includes('desktop-safe-mode'), 'runtime launched the independent recovery Profile')
    await fs.writeFile(join(output, 'final-installed-safe-checks.json'), JSON.stringify({
      verdict: 'PASS', executable: process.env.DSH_UI_REVIEW_EXECUTABLE, profile,
      revision: graph.rev, modules: graph.entries.length, sharedProfileModulesAbsent: true,
    }, null, 2))
    await page.screenshot({ path: join(output, 'shots/phase-five-installed-safe.png'), animations: 'disabled' })
  },
}).catch(error => { console.error(error); process.exitCode = 1 })
