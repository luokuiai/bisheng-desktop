/** The General section: one column rendering feature-owned item contributions. */
import type { HostObservable, InjectFace, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import css from './GeneralSection.module.css'

/** Full component props: section owner share plus item render share. */
export type GeneralSectionComponentProps =
  PropsRuntime<'settings.section'> & PropsRenderSlots<'settings.general.item' | 'settings.general.layout'>
  & InjectFace<{ hooks: { items: HostObservable<readonly string[]> } }>

/**
 * Render the General section content column.
 * @param props - composed slot props (contract/slots.ts).
 * @returns the section element tree.
 */
export function GeneralSection({ renderSlot, useItems, controls }: GeneralSectionComponentProps) {
  const items = useItems(value => value)
  return (
    <div className={css.section}>
      {renderSlot('settings.general.layout', {
        items: items.map(id => ({ id, render: () => renderSlot('settings.general.item', { controls }, { only: id }) })),
      }, { fallback: renderSlot('settings.general.item', { controls }) })}
    </div>
  )
}
