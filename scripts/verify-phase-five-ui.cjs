const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs/promises')
const path = require('node:path')
const { Workbook } = require('exceljs')
const { main } = require('./verify-permission-schedule-ui.cjs')

const prefix = '@deepseek-ai/dsh-client-'
const renderer = `${prefix}ui-renderer`
const modules = '@deepseek-ai/dsh-client-modules'
const roster = require('../packages/dsh-client-ui-source/desktop-modules.json')
const inactive = ['ui-sidebar-browser', 'ui-settings-account', 'ui-settings-session-log',
  'ui-plugin-market', 'ui-directory-picker-browse', 'ui-brand-official']

function testPdf() {
  const stream = '0.17 0.5 0.72 rg\n20 20 150 110 re f\n'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 190 150] /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = []
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length)
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
  }
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
  return `${pdf}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
}

async function prepareProfile(profile) {
  const documents = path.join(profile, 'documents')
  const workspace = path.join(documents, 'luokuiai-eai', 'default-workspace')
  const web = path.join(profile, 'harness', 'profiles', 'web')
  await fs.mkdir(workspace, { recursive: true })
  await fs.mkdir(web, { recursive: true })
  await fs.writeFile(path.join(web, 'cordis.patch.yml'), `- id: workspace-controller\n  config:\n    documentsDirectory: ${JSON.stringify(documents)}\n`)
  const workbook = new Workbook()
  workbook.addWorksheet('Migration').addRows([['Module', 'Count'], ['Spreadsheet', { formula: '1+1', result: 2 }]])
  workbook.addWorksheet('Second sheet').addRow(['Cached values'])
  await Promise.all([
    fs.writeFile(path.join(workspace, 'phase-five.md'), '---\nvalidation: isolated Markdown metadata\n---\n\n# Preview verification\n'),
    fs.writeFile(path.join(workspace, 'phase-five.csv'), 'Module,Count\nSpreadsheet,1\n'),
    fs.writeFile(path.join(workspace, 'phase-five.pdf'), testPdf()),
    workbook.xlsx.writeFile(path.join(workspace, 'phase-five.xlsx')),
  ])
}

async function verifyBoot({ page, output }, label) {
  const graph = await page.evaluate(() => window.__DSH_BOOT__)
  const address = page.url()
  const htmlResponse = await page.request.get(address)
  assert.equal(htmlResponse.status(), 200)
  const html = await htmlResponse.text()
  assert.ok(graph.rev)
  const boot = graph.batches.find(row => row.phase === 'bootstrap' && row.entries.includes(modules))
  assert.ok(boot, 'the parser bootstrap batch includes the Harness module system')
  const bootstrap = html.match(/<script\b[^>]*\bsrc="[^"]*"[^>]*>/g).find(tag => tag.includes(boot.rev))
  assert.ok(bootstrap)
  assert.doesNotMatch(bootstrap, /\s(?:async|defer)(?:\s|=|>)/)
  assert.ok(html.indexOf('window.__ModuleLoader__') < html.indexOf(bootstrap))
  const registration = await page.request.get(new URL(boot.url, address).href)
  assert.equal(registration.status(), 200)
  assert.match(registration.headers()['content-type'], /javascript/)
  assert.match(await registration.text(), /createClientModuleSystem/)
  assert.equal(typeof graph.entries.find(row => row.id === renderer)?.rev, 'string')
  assert.equal(graph.entries.find(row => row.id === renderer).immediately, true)
  assert.equal(await page.evaluate(() => typeof window.__ModuleLoader__.create), 'function')
  assert.equal(await page.locator('.pI_x6G_frame').count(), 1)
  assert.equal(await page.locator('[data-dsh-account-launcher]').count(), 1)

  const ids = new Set(graph.entries.map(row => row.id))
  for (const name of [...inactive, 'ui-dockkit', 'ui-slots']) assert.ok(!ids.has(prefix + name), name)
  const expected = new Map(await Promise.all(roster.clients.map(async name => [prefix + name,
    (await fs.readFile(path.join('.build/owned-settings-ui', name, 'lib/client.js'), 'utf8')).trim(),
  ])))
  const served = []
  for (const batch of graph.batches) {
    const owned = batch.entries.filter(id => expected.has(id))
    if (!owned.length) continue
    const response = await page.request.get(new URL(batch.url, address).href)
    assert.equal(response.status(), 200)
    assert.match(response.headers()['content-type'], /javascript/)
    const bundled = await response.text()
    for (const id of owned) {
      assert.ok(bundled.includes(expected.get(id)), `${id} is served from the current source build`)
      served.push(id)
    }
  }
  for (const id of expected.keys()) assert.ok(served.includes(id), `${id} is in a served application batch`)
  await fs.writeFile(path.join(output, `${label}-module-graph.json`), JSON.stringify({ origin: new URL(address).origin, revision: graph.rev, served,
    entries: graph.entries.map(entry => ({ id: entry.id, revision: entry.rev })),
    bootstrap: boot.entries, batches: graph.batches.map(row => ({ phase: row.phase, revision: row.rev })), inactive,
  }, null, 2))
  return graph.rev
}

async function run() {
  const restart = process.argv.includes('--restart')
  const baseName = process.env.DSH_UI_REVIEW_LABEL ?? 'phase-five'
  assert.match(baseName, /^phase-five(?:-[a-z]+)*$/)
  const reviewName = restart ? `${baseName}-restart` : baseName
  const previous = restart ? JSON.parse(await fs.readFile(`.ui-verify/${baseName}-report.json`, 'utf8')) : undefined
  let stopped = false
  if (previous) {
    assert.equal(previous.verdict, 'PASS')
    assert.ok(Number.isSafeInteger(previous.pid))
    assert.equal(path.dirname(previous.profile), path.join(process.env.LOCALAPPDATA, 'Temp/opencode'))
    assert.ok(path.basename(previous.profile).startsWith('bisheng-phase-five-'))
    const argument = `--user-data-dir=${previous.profile}`.replaceAll("'", "''")
    const command = `$old = Get-CimInstance Win32_Process -Filter 'ProcessId = ${previous.pid}'
      if ($old -and $old.Name -in @('electron.exe', 'LUOKUI-AI.exe') -and $old.CommandLine.Contains('${argument}') -and $old.CommandLine.Contains('--remote-debugging-port=')) {
        taskkill.exe /PID ${previous.pid} /T /F | Out-Null
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        Write-Output 'stopped'
      }`
    stopped = execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim() === 'stopped'
  }
  await fs.appendFile(`.ui-verify/${reviewName}-browser-errors.log`, `\n${new Date().toISOString()}\n`)
  const result = await main({
    reviewName, profileDirectory: previous?.profile, prepareProfile: restart ? undefined : prepareProfile, bootOnly: restart,
    preferredRuntimeOffset: previous?.runtimeOffset,
    async verifyBoot(context) {
      const recordError = text => {
        fs.appendFile(path.join(context.output, `${reviewName}-browser-errors.log`), `${text.replace(/token=[^&\s]+/g, 'token=[redacted]')}\n`)
          .catch(failure => console.error('Could not record a renderer error', failure.code))
      }
      context.page.on('pageerror', error => recordError(error.stack ?? error.message))
      context.page.on('console', message => { if (message.type() === 'error') recordError(message.text()) })
      const revision = await verifyBoot(context, reviewName)
      if (restart) {
        const cold = JSON.parse(await fs.readFile(path.join(context.output, `${baseName}-module-graph.json`), 'utf8'))
        assert.equal(new URL(context.page.url()).origin, cold.origin)
        // An installed Profile may materialize SDK metadata on its first boot.
        // Each response above is verified against the actual owned client bytes;
        // keep graph identity stable without requiring metadata hashes to persist.
        const restarted = JSON.parse(await fs.readFile(path.join(context.output, `${reviewName}-module-graph.json`), 'utf8'))
        assert.deepEqual([...restarted.served].sort(), [...cold.served].sort())
        assert.deepEqual(restarted.bootstrap, cold.bootstrap)
        if (cold.entries) assert.deepEqual(restarted.entries.map(entry => entry.id).sort(), cold.entries.map(entry => entry.id).sort())
        await fs.writeFile(path.join(context.output, `${baseName}-restart-revisions.json`), JSON.stringify({
          previous: cold.revision, restarted: revision, changed: cold.revision !== revision,
          ownedClientBytesVerified: true, bootstrapIdsUnchanged: true, originUnchanged: true,
        }, null, 2))
        await context.page.reload()
        await context.page.locator('[data-dsh-account-launcher] button').first().waitFor({ timeout: 30000 })
        assert.equal(await verifyBoot(context, `${reviewName}-reload`), revision)
        await context.page.screenshot({ path: path.join(context.output, `shots/${reviewName}.png`) })
      }
    },
    async verifyAdditional({ page, settings, geometry, openSettings, theme, width, output, record }) {
      await settings.getByRole('button', { name: '关闭', exact: true }).click()
      await settings.waitFor({ state: 'hidden' })
      await page.locator('[data-workspace-route="/chat"]').first().click()
      const work = page.locator('#dsh-panel-work')
      await work.waitFor()
      assert.equal(await work.count(), 1)
      const expand = page.locator('[data-sidebar-right-expand]').first()
      await geometry(expand)
      await expand.focus()
      await page.keyboard.press('Enter')
      const dock = page.locator('[data-sidebar-right-panel][data-sidebar-right-open] [data-dockkit-surface]')
      await dock.waitFor()
      assert.equal(await dock.count(), 1)
      record.extraShots = []
      const shot = async (id, label) => {
        const name = `shots/${reviewName}-${id}-${theme}-${width}.png`
        await page.screenshot({ path: path.join(output, name), animations: 'disabled' })
        record.extraShots.push({ label, path: name })
      }
      const closeSelectedTab = async () => {
        const selected = dock.getByRole('tab', { selected: true })
        const id = await selected.getAttribute('data-dockkit-tab')
        const close = selected.locator('[data-dockkit-tab-close]')
        await close.focus()
        await page.keyboard.press('Enter')
        await dock.locator(`[data-dockkit-tab=${JSON.stringify(id)}]`).waitFor({ state: 'detached' })
      }
      const files = dock.locator('[data-sidebar-right-guide-entry="files"]')
      const tree = dock.locator('[data-files-state="tree"]')
      await files.or(tree).first().waitFor()
      if (await files.isVisible()) {
        await geometry(files)
        await files.focus()
        await page.keyboard.press('Enter')
      }
      await tree.waitFor()
      const root = await tree.getAttribute('data-files-root')
      assert.ok(root.includes('bisheng-phase-five-') && root.endsWith('default-workspace'), 'the file tree is inside the test Profile')
      const openFile = async name => {
        const file = tree.getByRole('button', { name, exact: true })
        await geometry(file)
        await file.focus()
        await page.keyboard.press('Enter')
      }
      const previewChecks = [
        ['phase-five.md', dock.locator('dl').getByText('isolated Markdown metadata', { exact: true }), 'markdown', 'Markdown frontmatter'],
        ['phase-five.pdf', dock.locator('[data-pdf-preview] canvas'), 'pdf', 'PDF preview'],
        ['phase-five.csv', dock.locator('[data-excel-preview] canvas').first(), 'csv', 'Spreadsheet preview'],
        ['phase-five.xlsx', dock.locator('[data-excel-preview]').getByText('Second sheet', { exact: true }), 'xlsx', 'Excel workbook'],
      ]
      for (const [file, visible, id, label] of previewChecks) {
        await openFile(file)
        await visible.waitFor()
        if (id === 'pdf') assert.ok(await visible.evaluate(canvas => canvas.width > 1 && canvas.height > 1))
        if (id === 'xlsx') {
          await visible.click()
          assert.equal(await dock.locator('[data-excel-preview] .fortune-sheet-toolbar').count(), 0)
        }
        await shot(id, label)
        await closeSelectedTab()
      }
      await shot('dock', 'Workspace files')
      const addTab = dock.locator('[data-dockkit-add-tab]')
      await geometry(addTab)
      await addTab.focus()
      await page.keyboard.press('Enter')
      const terminalCard = dock.locator('[data-sidebar-right-guide-entry="terminal"]')
      const terminal = terminalCard.getByRole('button', { name: /新建终端/ })
      await geometry(terminalCard)
      await terminal.click({ position: { x: 24, y: 20 }, trial: true })
      await terminal.focus()
      await page.keyboard.press('Enter')
      await dock.locator('[data-sidebar-terminal] .xterm').waitFor()
      await shot('terminal', 'Xterm')
      await closeSelectedTab()
      const collapse = dock.locator('[data-sidebar-right-toggle]')
      await geometry(collapse)
      await collapse.focus()
      await page.keyboard.press('Enter')
      await dock.waitFor({ state: 'detached' })
      await expand.waitFor()

      const editor = work.locator('[contenteditable="true"]').first()
      await editor.focus()
      await editor.pressSequentially('@phase-five.md')
      const reference = page.locator('[data-trigger-menu="@"] [role="option"]').filter({ hasText: 'phase-five.md' }).first()
      await geometry(reference)
      await shot('reference', 'Workspace file reference candidate')
      await page.keyboard.press('Escape')
      await page.locator('[data-trigger-menu="@"]').waitFor({ state: 'hidden' })
      await editor.press('Control+A')
      await editor.press('Backspace')

      await page.getByRole('button', { name: '插件', exact: true }).first().click()
      const plugins = page.locator('[data-plugin-panel]')
      await plugins.waitFor()
      record.configPages = []
      for (const item of ['agent-loop', 'shell', 'subagent', 'web-search']) {
        const card = plugins.locator(`[data-plugin-item="${item}"] button[aria-label^="查看 "]`)
        await geometry(card)
        await card.focus()
        await page.keyboard.press('Enter')
        const detail = plugins.locator(`[data-plugin-item-detail="${item}"] [data-plugin-config]`)
        await detail.waitFor()
        assert.ok((await detail.innerText()).trim(), `${item} settings render a form or availability state`)
        await shot(item, `${item} settings`)
        record.configPages.push(item)
        await plugins.locator('[data-plugin-detail-back]').focus()
        await page.keyboard.press('Enter')
        await card.waitFor()
      }
      await openSettings()
      await settings.waitFor()
    },
  })
  if (previous) {
    await fs.writeFile(`.ui-verify/${baseName}-restart-processes.json`, JSON.stringify({ previousPid: previous.pid, stopped,
      retainedPid: result.pid, profile: result.profile }, null, 2))
  }
}

run().catch(error => { console.error(error); process.exitCode = 1 })
