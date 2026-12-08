import { expect, it } from 'vitest'
import { zh, en } from '../packages/dsh-client-ui-source/ui-plugin-manager/src/client/locales'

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
