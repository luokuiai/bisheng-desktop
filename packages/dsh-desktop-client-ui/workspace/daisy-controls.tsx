import { forwardRef, type ButtonHTMLAttributes } from 'react'

export type SettingsSwitchProps = {
  label: string
  checked: boolean
  disabled?: boolean
  title?: string
  className?: string
  onChange: (checked: boolean) => void
}

export type SettingsSelectProps = {
  label: string
  value?: string | null
  placeholder?: string
  options: readonly { id: string; label: string }[]
  disabled?: boolean
  onChange: (id: string) => void
}

export function SettingsDaisySwitch({ label, checked, disabled, title, className, onChange }: SettingsSwitchProps) {
  return <div className="dshSettingsControl" data-dsh-daisyui title={title}>
    <input type="checkbox" role="switch" aria-label={label} className={`toggle toggle-sm toggle-primary ${className ?? ''}`}
      data-window-drag-recall disabled={disabled} checked={checked} onChange={event => onChange(event.currentTarget.checked)} />
  </div>
}

export function SettingsDaisySelect({ label, value, placeholder, options, disabled, onChange }: SettingsSelectProps) {
  const selected = options.some(option => option.id === value) ? value : ''
  return <div className="dshSettingsControl" data-dsh-daisyui>
    <select className="select select-sm" aria-label={label} data-window-drag-recall
      disabled={disabled} value={selected ?? ''} onKeyDown={event => {
        // Let Chromium dismiss the picker before Harness handles Escape on the document.
        if (event.key === 'Escape' && event.currentTarget.matches(':open')) event.stopPropagation()
      }} onChange={event => {
        const next = event.currentTarget.value
        if (next !== value && options.some(option => option.id === next)) onChange(next)
      }}>
      {selected === '' && <option value="" disabled>{placeholder}</option>}
      {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
  </div>
}

export function SettingsDaisySearch({ label, value, placeholder, onChange }: {
  label: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
}) {
  return <div className="dshSettingsControl" data-dsh-daisyui>
    <input className="input input-sm w-full" type="search" aria-label={label} value={value}
      placeholder={placeholder} onChange={event => onChange(event.currentTarget.value)} />
  </div>
}

export const SettingsDaisyButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(function SettingsDaisyButton({
  className, children, type = 'button', ...props
}, ref) {
  return <span className="dshSettingsControl" data-dsh-daisyui>
    <button {...props} ref={ref} type={type} className={`btn btn-sm ${className ?? ''}`}
      data-window-drag-recall>{children}</button>
  </span>
})
