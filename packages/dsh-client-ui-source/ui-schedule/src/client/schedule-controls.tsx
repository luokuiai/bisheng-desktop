import { createContext, useContext, type ComponentProps, type ComponentType, type ReactNode } from 'react'
import { Button as NativeButton } from '@deepseek-ai/dsh-client-ui-primitives/client'

export interface ScheduleControls {
  readonly PluginButton: ComponentType<ComponentProps<typeof NativeButton> & { iconOnly?: boolean; danger?: boolean }>
  readonly StatusFilter?: ComponentType<{ label: string; value: string; options: readonly { id: string; label: string }[]; onChange: (id: string) => void }>
}
export const ScheduleControlsContext = createContext<ScheduleControls | undefined>(undefined)
export function ScheduleButton({ iconOnly, danger, fallbackClassName, ...props }: ComponentProps<typeof NativeButton> & {
  iconOnly?: boolean; danger?: boolean; fallbackClassName?: string
}) {
  const Control = useContext(ScheduleControlsContext)?.PluginButton
  return Control ? <Control {...props} iconOnly={iconOnly} danger={danger} />
    : <NativeButton {...props} className={fallbackClassName ?? props.className} />
}
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    'schedule.controls': { kind: 'single'; scope: 'root'; owner: { render: (controls?: ScheduleControls) => ReactNode } }
  }
}
