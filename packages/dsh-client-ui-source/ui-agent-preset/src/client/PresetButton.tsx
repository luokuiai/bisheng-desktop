import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { SettingsControls } from '@deepseek-ai/dsh-client-ui-settings/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'

/** Adapt the two existing button prop contracts without changing business actions. */
export function PresetButton({ controls, variant = 'secondary', icon, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  controls?: SettingsControls
  variant?: 'primary' | 'secondary' | 'ghost'
  icon?: ReactNode
}) {
  return controls?.Button
    ? <controls.Button {...props} variant={variant} size="small"><span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{icon}{children}</span></controls.Button>
    : <Button {...props} variant={variant === 'secondary' ? 'outline' : variant} icon={icon}>{children}</Button>
}
