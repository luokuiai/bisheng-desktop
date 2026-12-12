import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

export const downstreamPatchProvenance = Object.freeze({
  baselineRef: 'upstream/V0.14.1',
  entries: Object.freeze({
  '@deepseek-ai+cordis-plugin-loader+1.2.0-alpha.2.patch': { source: 'baseline' },
  '@deepseek-ai+dsh+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-agent-loop+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-api-remotes+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-api-session-controller+0.2.3-alpha.3.patch': { source: 'integration', sha256: '29376ead91ce570d9a5bdf93cff171e03bf5941d4db4fb07044f261d76f82263' },
  '@deepseek-ai+dsh-app-boot+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-file-upload+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-modules+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-shortcuts+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-ui-agent-preset+0.2.3-alpha.3.patch': { source: 'integration', sha256: '7df20b88783aafccd1b4c51688ed03d2404bb38d1b98d2a00b52f8689eadce0f' },
  '@deepseek-ai+dsh-client-ui-attachment+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-ui-chat+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-ui-commands+0.2.3-alpha.3.patch': { source: 'integration', sha256: 'da8d6b10aed9836ef3edc7621663e26f6b131c68d97b725c380b5fd583c32ad1' },
  '@deepseek-ai+dsh-client-ui-conversation+0.2.3-alpha.3.patch': { source: 'integration', sha256: '705dbb2a06e003a4aca5b76b1ba536bf949c40ccf7333a46a62b81e830549462' },
  '@deepseek-ai+dsh-client-ui-deliverables+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-ui-input-trigger+0.2.3-alpha.3.patch': { source: 'integration', sha256: 'bc6ba1eab4a3549596e3acd8b7e971845d4af1dd5f5ca0b612f9ca5634be96e1' },
  '@deepseek-ai+dsh-client-ui-layout+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-ui-model-selection+0.2.3-alpha.3.patch': { source: 'integration', sha256: '737d64ed525e4ba115c014f195d11c624395a555b028594c780908a944b2002b' },
  '@deepseek-ai+dsh-client-ui-plugin-manager+0.2.3-alpha.3.patch': { source: 'integration', sha256: '8a3cd72e44ebbe1a9b496c73c7662930e0f76d5f206cf95400abeaaee923950e' },
  '@deepseek-ai+dsh-client-ui-primitives+0.2.3-alpha.3.patch': { source: 'integration', sha256: '600c18867fdb1a7508ebe80aab86d8af61d2bb7a112504833a23389665015325' },
  '@deepseek-ai+dsh-client-ui-schedule+0.2.3-alpha.3.patch': { source: 'integration', sha256: '9e7d959b2372bae21f152aec279686486de02abbcf0713c819b8ba311a19e7ce' },
  '@deepseek-ai+dsh-client-ui-settings+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-ui-settings-general+0.2.3-alpha.3.patch': { source: 'integration', sha256: '8c3139e13284c6d4eb31037f02d86f1b18f2e92e2d53b7e8a71701009c019019' },
  '@deepseek-ai+dsh-client-ui-sidebar+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-ui-sidebar-browser+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-ui-skill+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-ui-trajectory+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-client-ui-workspace+0.2.3-alpha.3.patch': { source: 'integration', sha256: '289becce8e8b4591edb6f2dfb5bfaa5618c4df8f356b16ef33b53415a5e58b72' },
  '@deepseek-ai+dsh-config-editor+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-http-proxy+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+dsh-llm+0.2.3-alpha.3.patch': { source: 'integration', sha256: '46a8dc3e049d764daa8260a42b9f63e4a2a4397a175b4346d4b20f05a4b63b9b' },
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
  '@deepseek-ai+dsh-web-frontend+0.2.3-alpha.3.patch': { source: 'integration', sha256: '1b143c23b77a628d0520fd38b683ecbdf848331799809cabad78efeda866f8b3' },
  '@deepseek-ai+dsh-workspace+0.2.3-alpha.3.patch': { source: 'baseline' },
  '@deepseek-ai+libreoffice-kit+0.2.3.patch': { source: 'baseline' },
  '@deepseek-ai+node-addon-system+0.1.2.patch': { source: 'baseline' },
  '@earendil-works+pi-ai+1.3.0.patch': { source: 'baseline' },
  'node-pty+1.2.0-beta.15.patch': { source: 'baseline' },
  'pnpm+10.34.5.patch': { source: 'integration', sha256: '3bbd5dc880c85478ac6710603fb7f7b87e9efcbc02a7db82f585bfab03d0dacc' },
  'sherpa-onnx-node+1.13.8.patch': { source: 'baseline' },
  'undici+8.12.4.patch': { source: 'baseline' },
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

function listCurrentPatches(root) {
  return readdirSync(path.join(root, 'patches'))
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
  const current = listCurrentPatches(root)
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

  const report = readFileSync(reportPath, 'utf8')
  for (const name of current) {
    if (!report.includes('`' + name + '`')) {
      throw new Error(`Patch provenance report omits ${name}`)
    }
  }
  return { current, baselineRef: contract.baselineRef }
}
