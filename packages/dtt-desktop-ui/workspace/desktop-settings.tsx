import { SettingsModal, type SettingsPage } from "@/components/application/desktop-settings/settings-modal"

const KNOWN_PAGES = new Set<SettingsPage>(["general", "profile", "appearance", "tools", "storage"])

export function DesktopSettingsDialog({
  open,
  page = "general",
  onClose,
}: {
  open: boolean
  page?: string
  onClose: () => void
}) {
  const defaultPage: SettingsPage = KNOWN_PAGES.has(page as SettingsPage) ? (page as SettingsPage) : "general"
  return (
    <SettingsModal
      isOpen={open}
      onClose={onClose}
      defaultPage={defaultPage}
      planArtSrc="/desktop-workspace/templates/settings-plan-art.png"
    />
  )
}
