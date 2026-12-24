import type { ModelProviderGroup } from '@deepseek-ai/dsh-api-session-controller/types'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'

/** Keep internal route identifiers in requests; captions use advertised names. */
export function modelGroupsForDisplay(groups: readonly ModelProviderGroup[], t: PropsLocale<'model'>['t']): readonly ModelProviderGroup[] {
  return groups.map(group => group.id === 'bisheng-enterprise' ? {
    ...group,
    models: group.models.map((model, index) => {
      const name = model.name?.trim()
      const internal = name === model.id || name?.startsWith('bisheng-enterprise/') || /^bisheng:\d+$/i.test(name ?? '')
      return { ...model, name: name && !internal ? name : t('model.unnamed', { index: index + 1 }) }
    }),
  } : group)
}
