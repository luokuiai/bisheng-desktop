import { useContext, type ReactNode } from 'react'
import { ModelControls } from './model-controls.tsx'
import styles from './ModelsSection.module.css'

/** Preserve the page's lazy panels and their drafts while adapting its tab chrome. */
export function ModelAddPanels(props: {
  enabled: boolean; mode: 'catalog' | 'custom'; label: string; hint: string
  labels: readonly [string, string]; disabled: readonly [boolean, boolean]
  mounted: (mode: 'catalog' | 'custom') => boolean
  onChange: (mode: 'catalog' | 'custom') => void
  children: ReactNode[]
}) {
  const Tabs = useContext(ModelControls)?.Tabs
  return <div className={styles.addCard}>
    {Tabs && props.enabled ? <Tabs label={props.label} value={props.mode}
      onChange={value => { if (value === 'catalog' || value === 'custom') props.onChange(value) }}
      items={(['catalog', 'custom'] as const).map((mode, index) => ({
        id: mode, label: props.labels[index] ?? '', disabled: props.disabled[index], keepMounted: props.mounted(mode),
        render: () => props.children[index + 1],
      }))}><p className={styles.advancedHint}>{props.hint}</p></Tabs> : props.children}
  </div>
}
