import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { expect, it } from 'vitest'

const source = await readFile(new URL('../node_modules/@deepseek-ai/dsh-client-ui-plugin-manager/lib/client.js', import.meta.url), 'utf8')

function localeDictionary(name, endMarker) {
  const start = source.indexOf(`const ${name} = `)
  const end = source.indexOf(endMarker, start)
  return vm.runInNewContext(`(${source.slice(start + `const ${name} = `.length, end).trim().replace(/;$/, '')})`)
}

const zh = localeDictionary('zh', '/** English dictionary')
const en = localeDictionary('en', '//#endregion')

const brandedKeys = [
  'restartNotice',
  'restartReasonPackageMoved',
  'restartReasonHostModule',
  'restartReasonModuleComparison',
  'installGuideSafety',
  'installUpgradeNotice',
  'installProblemShipped',
  'sourceTargetSpec',
  'sourceTargetVersion',
  'installDoneRestart',
  'reasonIncompatibleVersion',
  'reasonIncompatibleVersionUnnamed',
  'reasonIncompatibleInstall',
  'reasonIncompatibleInstalled'
]

it('uses the LUOKUI-AI brand throughout the add-plugin flow', () => {
  for (const copy of [zh, en]) {
    for (const key of brandedKeys) {
      expect(copy[key], key).toContain('LUOKUI-AI')
      expect(copy[key], key).not.toMatch(/DeepSeek Harness|\bDSH\b/)
    }
    expect(copy.installSpecPlaceholder).toContain('luokui-ai-plugin-whale-pet')
    expect(copy.installGuideIdExample).toBe('luokui-ai-plugin-whale-pet')
    expect(copy.installGuideIdHint).toContain('luokui-ai plugin add')
    expect(copy.installGuideIdHint).not.toMatch(/\bdsh-|dsh plugin/)
    expect(copy.reasonStopProfile).toContain('luokui-ai plugin')
    expect(copy.reasonStopProfile).not.toContain('dsh plugin')
  }
})
