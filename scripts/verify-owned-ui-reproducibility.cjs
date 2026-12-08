const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const path = require('node:path')
const assert = require('node:assert/strict')
const roster = require('../packages/dsh-client-ui-source/desktop-modules.json')

function compile() {
  execFileSync(process.execPath, ['scripts/prepare-owned-settings-ui.mjs'], { stdio: 'pipe' })
  return Object.fromEntries(roster.clients.flatMap(name => {
    const folder = path.join('.build/owned-settings-ui', name, 'lib')
    return fs.readdirSync(folder).filter(file => file.endsWith('.js')).map(file => [
      `${name}/${file}`, createHash('sha256').update(fs.readFileSync(path.join(folder, file))).digest('hex'),
    ])
  }))
}

const first = compile()
const second = compile()
const differences = Object.keys(first).filter(name => first[name] !== second[name])
fs.writeFileSync('.ui-verify/final-reproducibility.json', JSON.stringify({
  verdict: differences.length ? 'FAIL' : 'PASS', clients: roster.clients.length,
  files: Object.keys(first).length, differences, first, second,
}, null, 2))
assert.deepEqual(differences, [], 'fresh processes must generate identical client bytes')
console.log(`Reproducibility PASS: ${roster.clients.length} clients, ${Object.keys(first).length} JavaScript outputs`)
