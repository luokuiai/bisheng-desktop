import { createContext, useContext, type ButtonHTMLAttributes } from 'react'
import type { SettingsControls } from '@deepseek-ai/dsh-client-ui-settings/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'

/** Page-owned controls also reach model rows nested inside provider cards. */
export const ModelControls = createContext<SettingsControls | undefined>(undefined)

export function ModelButton({ className, boardClassName, variant = 'secondary', size, fallbackVariant, fallbackSize, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & {
    boardClassName?: string
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
    size?: 'medium' | 'small' | 'xs'
    fallbackVariant?: 'primary' | 'ghost' | 'outline' | 'toolbar'
    fallbackSize?: 'md' | 'sm'
  }) {
  const Control = useContext(ModelControls)?.Button
  if (Control) return <Control {...props} className={boardClassName} variant={variant} size={size} />
  if (fallbackVariant) return <Button {...props} variant={fallbackVariant} size={fallbackSize} className={className} />
  return <button {...props} className={className} />
}
