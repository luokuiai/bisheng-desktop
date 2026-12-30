import { useLayoutEffect, useState, type ReactNode } from 'react'
import { UNSAFE_PortalProvider } from 'react-aria'

/**
 * Supplies a body-level portal container for shared @luokui/ui overlays
 * rendered outside the workspace provider (for example the desktop settings
 * modal). The host carries the scoped stylesheet roots so Select/Dropdown
 * popovers keep their surface and z-index inside every surface.
 */
export function SharedPortalProvider({
  children,
  className = 'dshWorkspacePortal dshSettingsControl',
}: {
  children: ReactNode
  className?: string
}) {
  const [portal, setPortal] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const host = document.createElement('div')
    host.className = className
    document.body.appendChild(host)
    setPortal(host)
    return () => {
      host.remove()
      setPortal(null)
    }
  }, [className])
  return <UNSAFE_PortalProvider getContainer={() => portal}>{children}</UNSAFE_PortalProvider>
}
