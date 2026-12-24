import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { expect, it } from 'vitest'

const source = await readFile(new URL('../node_modules/@deepseek-ai/dsh-client-ui-plugin-manager/lib/client.js', import.meta.url), 'utf8')

function localeDictionary(name) {
  const match = source.match(new RegExp(String.raw`(?:const|let|var)\s+${name}\s*=\s*(\{[\s\S]*?\n\});`))
  if (!match) throw new Error(`Missing locale dictionary: ${name}`)
  return vm.runInNewContext(`(${match[1]})`)
}

const zh = localeDictionary('zh')
const en = localeDictionary('en')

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

it('uses the TanTan-AI brand throughout the add-plugin flow', () => {
  for (const copy of [zh, en]) {
    for (const key of brandedKeys) {
      expect(copy[key], key).toContain('TanTan-AI')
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
