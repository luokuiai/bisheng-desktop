import { forwardRef, useCallback, useState, type ButtonHTMLAttributes, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button as SharedButton, Input as SharedInput, NativeSelect, Switch as SharedSwitch } from '@luokui/ui'
import { Button } from '@/components/base/buttons/button'
import { CloseButton } from '@/components/base/buttons/close-button'
import { Input } from '@/components/base/input/input'
import { SegmentedControl, SegmentedControlItem } from '@/components/base/segmented-control/segmented-control'
import { Select, SelectItem } from '@/components/base/select/select'
import { Tab, TabList, TabPanel, Tabs } from '@/components/base/tabs/tabs'

type SettingsSwitchProps = {
  label: string
  checked: boolean
  disabled?: boolean
  title?: string
  className?: string
  onChange: (checked: boolean) => void
}

type SettingsSelectProps = {
  label: string
  value?: string | null
  placeholder?: string
  options: readonly { id: string; label: string }[]
  disabled?: boolean
  onChange: (id: string) => void
}

function WorkStepsSelect({ label, value, placeholder, options, disabled, onChange }: SettingsSelectProps) {
  const selected = options.some(option => option.id === value) ? value ?? '' : ''
  return <div className="dshSharedWorkspaceUi">
    <NativeSelect size="sm" aria-label={label} data-window-drag-recall disabled={disabled} value={selected}
      onKeyDown={event => {
        // Let Chromium dismiss its picker before Harness handles Escape.
        if (event.key === 'Escape' && event.currentTarget.matches(':open')) event.stopPropagation()
      }} onChange={event => {
        const next = event.currentTarget.value
        if (next !== value && options.some(option => option.id === next)) onChange(next)
      }}>
      {selected === '' && <option value="" disabled>{placeholder}</option>}
      {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
    </NativeSelect>
  </div>
}

const ShortcutButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(function ShortcutButton(props, ref) {
  return <span className="dshSharedWorkspaceUi">
    <SharedButton {...props} ref={ref} size="small" variant="secondary" data-window-drag-recall />
  </span>
})

function SettingsSelect({ label, value, placeholder, options, disabled, onChange }: SettingsSelectProps) {
  const [dialog, setDialog] = useState<Element | null>(null)
  const [portal, setPortal] = useState<HTMLDivElement | null>(null)
  const mount = useCallback((node: HTMLDivElement | null) => setDialog(node?.closest('[role="dialog"]') ?? null), [])
  return <div ref={mount} className="dshSettingsControl">
    {dialog && createPortal(<div ref={setPortal} className="dshSettingsControl" />, dialog)}
    <Select aria-label={label} selectedKey={value || null}
      placeholder={placeholder} isDisabled={disabled || !portal} portalContainer={portal ?? undefined}
      onSelectionChange={key => {
        if (typeof key === 'string' && key !== value && options.some(option => option.id === key)) onChange(key)
      }}>
      {options.map(option => <SelectItem key={option.id} id={option.id}>{option.label}</SelectItem>)}
    </Select>
  </div>
}

function SettingsInput(props: ComponentPropsWithoutRef<typeof Input>) {
  return <div className="dshSettingsControl">
    <Input {...props} />
  </div>
}

const SettingsButton = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<typeof Button>>(function SettingsButton({
  variant = 'secondary', size = 'small', ...props
}, ref) {
  return <span className="dshSettingsControl">
    <Button {...props} ref={ref} variant={variant} size={size} />
  </span>
})

function SettingsSwitch({ label, checked, disabled, title, className, onChange }: SettingsSwitchProps) {
  return <div className="dshSharedWorkspaceUi" title={title}>
    <SharedSwitch aria-label={label} data-window-drag-recall isSelected={checked} isDisabled={disabled} className={className} onChange={onChange} />
  </div>
}

type PluginButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'outline' | 'toolbar'
  size?: 'sm' | 'md'
  icon?: ReactNode
  iconOnly?: boolean
  danger?: boolean
}

const PluginButton = forwardRef<HTMLButtonElement, PluginButtonProps>(function PluginButton({
  variant = 'ghost', size = 'md', icon, iconOnly, danger, className, children, ...props
}, ref) {
  const boardSize = size === 'sm' ? 'small' : 'medium'
  const boardVariant = danger ? 'danger' : variant === 'outline' ? 'secondary' : variant === 'toolbar' ? 'ghost' : variant
  return <span className="dshSettingsControl" style={{ display: 'contents' }}>
    <Button {...props} ref={ref} variant={boardVariant} size={boardSize}
      className={`${iconOnly ? (size === 'sm' ? 'size-8 p-0 ' : 'size-9 p-0 ') : ''}${danger ? '' : className ?? ''}`}>
      <span className="inline-flex items-center gap-1">
        {icon && <span aria-hidden="true" className="inline-flex shrink-0">{icon}</span>}
        {children}
      </span>
    </Button>
  </span>
})

function SettingsCloseButton(props: Omit<ComponentPropsWithoutRef<typeof CloseButton>, 'aria-label' | 'size'> & {
  'aria-label'?: string
}) {
  return <span className="dshSettingsControl dshSettingsCloseControl">
    <CloseButton {...props} aria-label={props['aria-label'] ?? ''} size="sm" />
  </span>
}

function SettingsInputWithSearch(props: ComponentPropsWithoutRef<typeof Input>) {
  const { type, value, placeholder, onChange, 'aria-label': label, ...otherProps } = props
  if (type === 'search' && typeof value === 'string' && label && onChange && Object.values(otherProps).every(prop => prop === undefined)) {
    return <div className="dshSharedWorkspaceUi min-w-0">
      <SharedInput type="search" size="small" inputClassName="min-h-6" value={value}
        aria-label={label} placeholder={placeholder} onChange={onChange} />
    </div>
  }
  return <SettingsInput {...props} />
}

type StatusFilterProps = {
  label: string
  value: string
  options: readonly { id: string; label: string }[]
  onChange: (id: string) => void
}

function StatusFilter({ label, value, options, onChange }: StatusFilterProps) {
  return <div className="dshSettingsControl min-w-0 max-w-full overflow-x-auto p-0.5 -m-0.5">
    <SegmentedControl aria-label={label} selectedKeys={[value]} className="dshScheduleStatusFilter"
      onSelectionChange={keys => {
        const selected = keys.values().next().value
        if (typeof selected === 'string') onChange(selected)
      }}>
      {options.map(({ id, label }) => <SegmentedControlItem key={id} id={id}>{label}</SegmentedControlItem>)}
    </SegmentedControl>
  </div>
}

type SettingsTabsProps = {
  label: string
  value: string
  onChange: (id: string) => void
  fill?: boolean
  tabListClassName?: string
  items: readonly {
    id: string
    label: string
    title?: string
    disabled?: boolean
    keepMounted?: boolean
    panelClassName?: string
    render: () => ReactNode
  }[]
  children?: ReactNode
}

function SettingsTabs({ label, value, onChange, items, children, fill, tabListClassName }: SettingsTabsProps) {
  return <div className={`dshSettingsControl min-w-0${fill ? ' flex min-h-0 flex-1' : ''}`}>
    <Tabs className={fill ? 'min-w-0 min-h-0 flex-1' : 'min-w-0'} selectedKey={value} disabledKeys={items.filter(item => item.disabled).map(item => item.id)}
      onSelectionChange={key => { if (typeof key === 'string') onChange(key) }}>
      <div className={`min-w-0 shrink-0 overflow-x-auto${tabListClassName ? ` ${tabListClassName}` : ''}`}>
        <TabList aria-label={label} className="min-w-max">
          {items.map(item => <Tab key={item.id} id={item.id}><span title={item.title}>{item.label}</span></Tab>)}
        </TabList>
      </div>
      {children}
      {items.filter(item => item.id === value || item.keepMounted).map(item =>
        <TabPanel key={item.id} id={item.id} shouldForceMount={item.keepMounted}
          className={item.panelClassName} style={item.id !== value ? { display: 'none' } : undefined}>
          {item.render()}
        </TabPanel>)}
    </Tabs>
  </div>
}

export const settingsControls = {
  Select: SettingsSelect,
  Switch: SettingsSwitch,
  Input: SettingsInputWithSearch,
  Button: SettingsButton,
  PluginButton,
  StatusFilter,
  CloseButton: SettingsCloseButton,
  Tabs: SettingsTabs,
  WorkStepsSelect,
  ShortcutButton
}
