import { useContext } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ModelsKey } from './locales.ts'
import { ModelControls } from './model-controls.tsx'
import styles from './ModelsSection.module.css'

import { imageInputEnabled } from './model-capabilities.ts'
export { imageInputModalities } from './model-capabilities.ts'

export function ModelImageInputToggle(props: {
  model: Record<string, unknown>; field: 'input' | 'inputModalities'; index: number
  disabled: boolean; t: (key: ModelsKey) => string; onChange: (value: boolean) => void
}) {
  const Switch = useContext(ModelControls)?.Switch
  const label = `${props.t('modelImageInput')} ${String(props.index + 1)}`
  const checked = imageInputEnabled(props.model, props.field)
  return <Tooltip label={`${props.t('modelImageInput')}: ${props.t('modelImageInputHint')}`} portal>
    <label className={styles.modalityToggle} aria-disabled={props.disabled}>
      {Switch ? <Switch label={label} checked={checked} disabled={props.disabled} onChange={props.onChange} />
        : <input type="checkbox" checked={checked} aria-label={label} disabled={props.disabled}
          onChange={event => props.onChange(event.currentTarget.checked)} />}
      <span>{props.t('modelImageInputShort')}</span>
    </label>
  </Tooltip>
}
