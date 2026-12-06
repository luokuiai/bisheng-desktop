/** Desktop-owned navigation surface. State, authorization and actions come from the shell owner. */
export function createDesktopNavigation(React, { Tooltip, Icon }) {
  const h = React.createElement

  function RouteButton({ destination, active, t, navigate, openRemote, compact, inactive }) {
    const pageKey = path => path.startsWith('/admin/') ? 'admin' : path.slice(1)
    const label = destination.label || t(destination.labelKey || pageKey(destination.route))
    const dest = destination.route
    const open = destination.open ?? (() => destination.kind === 'remote'
      ? (openRemote ? openRemote(destination.moduleId) : navigate(dest))
      : navigate(dest))
    const withHint = compact && Tooltip
    const button = h('button', {
      type: 'button', className: 'dshWorkspaceRoute', 'data-workspace-route': dest,
      'data-workspace-kind': destination.kind,
      title: withHint ? undefined : label, 'aria-label': label, 'aria-current': active ? 'page' : undefined,
      onClick: open
    }, destination.renderGlyph ? destination.renderGlyph(!inactive) : destination.glyph ?? h(Icon, { name: destination.icon }),
      !compact && h('span', null, label))
    return withHint ? h(Tooltip, {
      label: h('span', { 'data-workspace-rail-hint': '', 'data-workspace-rail-hint-kind': destination.kind }, label),
      side: 'right', portal: true, disabled: inactive
    }, button) : button
  }

  // React majors differ between the host and template builds. Set inert as a
  // native boolean attribute so the hidden navigation never enters tab order.
  const navigationRef = (ref, inactive) => node => {
    if (ref) ref.current = node
    node?.toggleAttribute('inert', inactive)
  }

  function NavigationColumn({ id, compact, destinations, activeId, t, navigate, openRemote, navRef, inactive }) {
    return h('aside', {
      id, ref: navigationRef(navRef, inactive), className: compact ? 'dshWorkspaceRail' : 'dshWorkspaceDirectory',
      'data-desktop-shell-navigation': compact ? 'compact' : 'expanded', 'aria-hidden': inactive || undefined
    },
      h('nav', { 'aria-label': compact ? t('quickNavigation') : t('navigation') },
        h('div', { className: 'dshWorkspaceNavBrand' },
          // Keep the current product's separate light/dark artwork instead of tinting its mark.
          h('img', { className: 'dshWorkspaceNavMarkLight', src: '/desktop-workspace/luokui-ai-logo.png', alt: compact ? 'TanTan-AI' : '' }),
          h('img', { className: 'dshWorkspaceNavMarkDark', src: '/desktop-workspace/luokui-ai-logo-dark.png', alt: compact ? 'TanTan-AI' : '' }),
          !compact && h('strong', null, 'TanTan-AI')),
        destinations.map(destination => h(RouteButton, {
          key: destination.id, destination, active: destination.id === activeId, t, navigate, openRemote, compact, inactive
        }))),
      !inactive && h('div', { id: 'dsh-workspace-safe-mode-seat', 'data-compact': String(Boolean(compact)) }))
  }

  return function DesktopNavigation({ compact, directoryId, destinations, activeId, t, navigate, openRemote, railRef, navRef }) {
    const shared = { destinations, activeId, t, navigate, openRemote }
    return h(React.Fragment, null,
      h(NavigationColumn, { ...shared, compact: true, navRef: railRef, inactive: !compact }),
      h(NavigationColumn, { ...shared, id: directoryId, navRef, inactive: compact }),
      h('div', { className: 'dshWorkspaceAccount', 'data-workspace-account-slot': compact ? 'compact' : 'expanded' }))
  }
}
