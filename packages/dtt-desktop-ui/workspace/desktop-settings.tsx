import type { ReactNode } from "react"
import { SettingsModal, type SettingsModalProps, type SettingsPage } from "@/components/application/desktop-settings/settings-modal"

export { SettingsTools } from "@/components/application/desktop-settings/settings-tools"

const KNOWN_PAGES = new Set<SettingsPage>(["general", "profile", "appearance", "tools", "storage"])

export function DesktopSettingsDialog({
  open,
  page = "general",
  theme,
  general,
  tools,
  onClose,
}: {
  open: boolean
  theme: SettingsModalProps['theme']
  general: ReactNode
  tools: ReactNode
  page?: string
  onClose: () => void
}) {
  const defaultPage: SettingsPage = KNOWN_PAGES.has(page as SettingsPage) ? (page as SettingsPage) : "general"
  return (
    <SettingsModal
      isOpen={open}
      onClose={onClose}
      defaultPage={defaultPage}
      theme={theme}
      general={general}
      tools={tools}
    />
  )
}
