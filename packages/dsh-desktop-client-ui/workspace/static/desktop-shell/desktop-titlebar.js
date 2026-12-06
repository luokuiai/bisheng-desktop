/** Desktop caption DOM. The owner supplies geometry refs and native/feature actions. */
export function createDesktopTitlebar(React, { Icon }) {
  const h = React.createElement
  const tool = (icon, label, activate, extra = {}) => h('button', {
    type: 'button', className: 'dshWorkspaceTool', 'aria-label': label, title: label, onClick: activate, ...extra
  }, h(Icon, { name: icon }))

  return function DesktopTitlebar({ headerRef, scene, compact, toggle, toggleRef, directoryId, path, navigate, sessionToolbar, t }) {
    return h('header', {
      ref: headerRef, className: 'dshWorkspaceToolbar', 'data-desktop-shell-titlebar': '', 'aria-label': t('toolbar')
    },
      scene === 'chat' && h('span', { className: 'dshModeDragHole', 'aria-hidden': 'true' }),
      h('div', { className: 'dshWorkspaceToolbarStart' },
        tool('sidebar', t(compact ? 'expand' : 'collapse'), toggle, {
          ref: toggleRef, 'aria-expanded': !compact, 'aria-controls': directoryId, 'data-workspace-sidebar-toggle': '',
          onMouseDown: event => {
            if (event.button === 0 && document.activeElement?.matches('textarea,input,[contenteditable="true"]')) event.preventDefault()
          }
        }),
        path.startsWith('/templates/') && tool('templates', t('templates'), () => navigate('/templates'))),
      h('div', { className: 'dshWorkspaceToolbarEnd' },
        sessionToolbar && h('div', { 'data-workspace-session-toolbar': '' }),
        h('div', { className: 'dshWorkspaceTools' },
          h('span', { 'data-workspace-actions-slot': '', className: 'dshWorkspacePortal dshWorkspaceActions' }),
          h('span', { 'data-workspace-right-sidebar-slot': '' }))))
  }
}
