import { useState } from 'react'
import type { ModelsKey } from './locales.ts'
import styles from './ModelsSection.module.css'

import { reasoningEffortIds, nextReasoningEfforts, parseEffortList } from './model-capabilities.ts'

export function ModelReasoningEffortsField(props: {
  model: Record<string, unknown>; index: number; disabled: boolean
  t: (key: ModelsKey) => string; onChange: (next: Record<string, unknown> | undefined) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return <label className={styles.reasoningField}>
    <span className={styles.modelFieldLabel}>{props.t('modelReasoningLevels')}</span>
    <input className={styles.input} type="text" value={draft ?? reasoningEffortIds(props.model).join(', ')}
      placeholder={props.t('modelReasoningLevelsPlaceholder')} aria-label={`${props.t('modelReasoningLevels')} ${props.index + 1}`}
      disabled={props.disabled} onChange={event => {
        setDraft(event.currentTarget.value)
        props.onChange(nextReasoningEfforts(props.model, parseEffortList(event.currentTarget.value)))
      }} onBlur={() => setDraft(null)} />
    <span className={styles.reasoningHint}>{props.t('modelReasoningLevelsHint')}</span>
  </label>
}
