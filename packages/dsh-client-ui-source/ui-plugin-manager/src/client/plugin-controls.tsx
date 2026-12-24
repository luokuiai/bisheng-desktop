/** Host controls are scoped to one manager tree; the native primitives remain the fallback. */
import { createContext, forwardRef, useContext, type ComponentProps } from 'react'
import { Button as NativeButton, Switch as NativeSwitch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PluginControls } from './slot-contract.ts'

export const PluginControlsContext = createContext<PluginControls | undefined>(undefined)

export const Button = forwardRef<HTMLButtonElement, ComponentProps<typeof NativeButton> & { iconOnly?: boolean; danger?: boolean }>(
  function PluginButton({ iconOnly, danger, ...props }, ref) {
    const Control = useContext(PluginControlsContext)?.PluginButton
    return Control ? <Control {...props} ref={ref} iconOnly={iconOnly} danger={danger} /> : <NativeButton {...props} ref={ref} />
  },
)

export const PluginIconButton = forwardRef<HTMLButtonElement, ComponentProps<'button'>>(
  function PluginIconButton(props, ref) {
    const Control = useContext(PluginControlsContext)?.PluginButton
    return Control ? <Control {...props} ref={ref} variant="ghost" size="sm" iconOnly /> : <button {...props} ref={ref} />
  },
)

export function Switch(props: ComponentProps<typeof NativeSwitch>) {
  const Control = useContext(PluginControlsContext)?.Switch ?? NativeSwitch
  return <Control {...props} />
}
