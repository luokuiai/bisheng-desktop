import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

export const downstreamPatchProvenance = Object.freeze({
  baselineRef: 'upstream/V0.14.1',
  entries: Object.freeze({
    '@deepseek-ai+cordis-plugin-loader+1.2.0-alpha.2.patch': { source: 'baseline' },
    '@deepseek-ai+dsh+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-agent-loop+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-api-remotes+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-api-session-controller+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-app-boot+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-file-upload+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-modules+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-shortcuts+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-agent-preset+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-attachment+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-chat+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-conversation+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-deliverables+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-input-trigger+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-layout+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-model-selection+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-primitives+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-settings+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-settings-general+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-sidebar+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-sidebar-browser+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-skill+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-trajectory+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-client-ui-workspace+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-config-editor+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-http-proxy+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-llm-deepseek+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-llm-pi-ai+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-mcp-client+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-office-kit+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-plugin-manager+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-session-persistence+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-session-persistence-jsonl+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-settings+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-skill+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-subprocess-local+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-system-prompt+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-web-frontend+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+dsh-workspace+0.2.3-alpha.3.patch': { source: 'baseline' },
    '@deepseek-ai+libreoffice-kit+0.2.3.patch': { source: 'baseline' },
    '@deepseek-ai+node-addon-system+0.1.2.patch': { source: 'baseline' },
    '@earendil-works+pi-ai+1.3.0.patch': { source: 'baseline' },
    'node-pty+1.2.0-beta.15.patch': { source: 'baseline' },
    'pnpm+10.34.5.patch': { source: 'baseline' },
    'sherpa-onnx-node+1.13.8.patch': { source: 'baseline' },
    'undici+8.12.4.patch': { source: 'baseline' }
  }),
  dttEntries: Object.freeze({
    '@deepseek-ai+dsh-api-session-controller+0.2.3-alpha.3.patch': { source: 'dtt', sha256: '289fda632a9e04497e600dc0b3c0929c1ce6a66e1825278dbe85559ea1a02086' },
    '@deepseek-ai+dsh-client-ui-agent-preset+0.2.3-alpha.3.patch': { source: 'dtt', sha256: 'be132b1b52a7f0823f8875d52b5ba3094782f789518d1156dec919507cc70306' },
    '@deepseek-ai+dsh-client-ui-commands+0.2.3-alpha.3.patch': { source: 'dtt', sha256: 'da8d6b10aed9836ef3edc7621663e26f6b131c68d97b725c380b5fd583c32ad1' },
    '@deepseek-ai+dsh-client-ui-conversation+0.2.3-alpha.3.patch': { source: 'dtt', sha256: 'dbb7b15be6ea84cb28d224c5210d637378dc40365ac053f78acfc2947f897902' },
    '@deepseek-ai+dsh-client-ui-input-trigger+0.2.3-alpha.3.patch': { source: 'dtt', sha256: 'd5ac4d4f917d9ffa5c26f3d714f0c697dc557aa9f5dd1739fb70e7422dcfb40f' },
    '@deepseek-ai+dsh-client-ui-model-selection+0.2.3-alpha.3.patch': { source: 'dtt', sha256: '19c3467804b2ab371521c31202e599587735a90510d838dd2a954172e4ca284a' },
    '@deepseek-ai+dsh-client-ui-plugin-manager+0.2.3-alpha.3.patch': { source: 'dtt', sha256: '8a3cd72e44ebbe1a9b496c73c7662930e0f76d5f206cf95400abeaaee923950e' },
    '@deepseek-ai+dsh-client-ui-primitives+0.2.3-alpha.3.patch': { source: 'dtt', sha256: 'a083ed0e3795489db4c2abc7291d787a5c72befaf56e99f69af8c75b149d16ee' },
    '@deepseek-ai+dsh-client-ui-schedule+0.2.3-alpha.3.patch': { source: 'dtt', sha256: '9e7d959b2372bae21f152aec279686486de02abbcf0713c819b8ba311a19e7ce' },
    '@deepseek-ai+dsh-client-ui-settings-general+0.2.3-alpha.3.patch': { source: 'dtt', sha256: 'a4740ae7dc904874275ec63c54b6101e3040e920c0a38aedf5dc23b6cb73857e' },
    '@deepseek-ai+dsh-client-ui-workspace+0.2.3-alpha.3.patch': { source: 'dtt', sha256: '04de15b90245b979df549249c3588046adee95e531439d44c69afedbf443b3d1' },
    '@deepseek-ai+dsh-llm+0.2.3-alpha.3.patch': { source: 'dtt', sha256: '46a8dc3e049d764daa8260a42b9f63e4a2a4397a175b4346d4b20f05a4b63b9b' },
    '@deepseek-ai+dsh-web-frontend+0.2.3-alpha.3.patch': { source: 'dtt', sha256: 'fe92e937461fb65db8abb965c78121a4f8c65e424c4b9ee6802642167aa7fcc7' },
    'pnpm+10.34.5.patch': { source: 'dtt', sha256: '63111a03d41db79d51f7638928d904825a756196f9295aff3d89ae90b0e7759e' }
  })
})

function git(root, ...args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'buffer',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024
  })
}

function listPatches(root, directory) {
  const full = path.join(root, directory)
  if (!existsSync(full)) return []
  return readdirSync(full)
    .filter(name => name.endsWith('.patch'))
    .sort()
}

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function readBaselinePatch(root, baselineRef, name) {
  execFileSync('git', ['cat-file', '-e', `${baselineRef}:patches/${name}`], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'pipe']
  })
  return git(root, 'show', `${baselineRef}:patches/${name}`)
}

export function validatePatchProvenance({
  root,
  contract = downstreamPatchProvenance,
  reportPath = path.join(root, 'docs/downstream-patch-provenance.md')
}) {
  const current = listPatches(root, 'patches')
  const expected = Object.keys(contract.entries).sort()
  if (JSON.stringify(current) !== JSON.stringify(expected)) {
    throw new Error(`Patch provenance contract mismatch. Current=${current.join(',')} Expected=${expected.join(',')}`)
  }

  for (const name of current) {
    const entry = contract.entries[name]
    const currentBytes = readFileSync(path.join(root, 'patches', name))
    if (entry.source === 'baseline') {
      const baselineBytes = readBaselinePatch(root, contract.baselineRef, name)
      if (!currentBytes.equals(baselineBytes)) {
        throw new Error(`Patch ${name} drifted from ${contract.baselineRef}`)
      }
    } else if (entry.source === 'integration') {
      if (hash(currentBytes) !== entry.sha256) {
        throw new Error(`Patch ${name} drifted from its integration provenance hash`)
      }
    } else {
      throw new Error(`Patch ${name} has an unsupported provenance source ${entry.source}`)
    }
  }

  const dttCurrent = listPatches(root, 'patches-dtt')
  const dttExpected = Object.keys(contract.dttEntries ?? {}).sort()
  if (JSON.stringify(dttCurrent) !== JSON.stringify(dttExpected)) {
    throw new Error(`DTT patch provenance contract mismatch. Current=${dttCurrent.join(',')} Expected=${dttExpected.join(',')}`)
  }

  for (const name of dttCurrent) {
    const entry = contract.dttEntries[name]
    const currentBytes = readFileSync(path.join(root, 'patches-dtt', name))
    if (entry.source !== 'dtt') {
      throw new Error(`DTT patch ${name} has an unsupported provenance source ${entry.source}`)
    }
    if (hash(currentBytes) !== entry.sha256) {
      throw new Error(`DTT patch ${name} drifted from its DTT provenance hash`)
    }
  }

  const manifestPath = path.join(root, 'patches-dtt', 'manifest.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const manifestEntries = new Map((manifest.patches ?? []).map(item => [item.file, item]))
  if (manifestEntries.size !== dttCurrent.length) {
    throw new Error(`DTT patch manifest count mismatch: expected ${dttCurrent.length}, got ${manifestEntries.size}`)
  }
  for (const name of dttCurrent) {
    const record = manifestEntries.get(name)
    if (!record || record.sha256 !== contract.dttEntries[name].sha256) {
      throw new Error(`DTT patch manifest omits or drifts on ${name}`)
    }
  }

  const report = readFileSync(reportPath, 'utf8')
  for (const name of current) {
    if (!report.includes('`' + name + '`')) {
      throw new Error(`Patch provenance report omits ${name}`)
    }
  }
  for (const name of dttCurrent) {
    if (!report.includes('`patches-dtt/' + name + '`')) {
      throw new Error(`Patch provenance report omits patches-dtt/${name}`)
    }
  }
  return { current, dttCurrent, baselineRef: contract.baselineRef }
}
