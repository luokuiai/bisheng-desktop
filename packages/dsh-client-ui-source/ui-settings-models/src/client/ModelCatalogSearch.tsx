import { useContext } from 'react'
import type { ModelsKey } from './locales.ts'
import { ModelControls } from './model-controls.tsx'
import styles from './ModelsSection.module.css'

export { searchableModelEntries } from './model-catalog-search.ts'

export function ModelCatalogSearch(props: { value: string; onChange: (value: string) => void; t: (key: ModelsKey) => string }) {
  const Input = useContext(ModelControls)?.Input
  return <div className={styles.catalogSearch}>
    {Input ? <Input type="search" value={props.value} placeholder={props.t('modelSearch')} aria-label={props.t('modelSearch')}
      autoComplete="off" onChange={props.onChange} />
      : <input className={styles.input} type="search" value={props.value} placeholder={props.t('modelSearch')}
        aria-label={props.t('modelSearch')} autoComplete="off" spellCheck={false} onChange={event => props.onChange(event.currentTarget.value)} />}
  </div>
}
