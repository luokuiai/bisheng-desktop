import { expect, it } from 'vitest'
import { imageInputEnabled, imageInputModalities } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/model-capabilities'
import { en, zh } from '../packages/dsh-client-ui-source/ui-settings-models/src/client/locales'
import { hasPatch } from './patch-path'

it.each(['input', 'inputModalities'])('keeps the binary image capability contract for %s', field => {
  expect(imageInputEnabled({ [field]: ['text', 'image'] }, field)).toBe(true)
  expect(imageInputEnabled({ [field]: ['text'] }, field)).toBe(false)
  expect(imageInputEnabled({}, field)).toBe(false)
  expect(imageInputModalities(true)).toEqual(['text', 'image'])
  expect(imageInputModalities(false)).toEqual(['text'])
})
it('keeps bilingual model selection, image warning and reasoning copy', () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
  expect(en.fetchSelectAll).toBe('Select all')
  expect(en.fetchDeselectAll).toBe('Deselect all')
  expect(zh.fetchSelectAll).toBe('全选')
  expect(zh.fetchDeselectAll).toBe('取消全选')
  expect(en.modelImageInputHint).toContain('the endpoint must support them')
  expect(zh.modelImageInputHint).toContain('请确认接口实际支持')
  expect(hasPatch('@deepseek-ai/dsh-client-ui-settings-models')).toBe(false)
})
