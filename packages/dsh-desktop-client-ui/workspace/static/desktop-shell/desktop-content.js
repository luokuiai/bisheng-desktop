/** Right content surface. No navigation store, IPC or second runtime is owned here. */
export function createDesktopContent(React) {
  const h = React.createElement
  return function DesktopContent({
    workspaceDockOpen, nativeWorkDock, leading, overlay, header, workSeat, workLabel,
    workVisible, animateWork, onWorkTransitionEnd, rightbarWidth, work, resizeHandle,
    workspace, remote, chat, modePicker
  }) {
    return h('div', {
      className: 'dshModes', 'data-desktop-shell-content': '',
      'data-dsh-workspace-dock': workspaceDockOpen ? '' : undefined,
      'data-workspace-native-dock': nativeWorkDock ? '' : undefined
    },
      leading, overlay, header,
      h('section', {
        ref: workSeat, id: 'dsh-panel-work', role: 'tabpanel', 'aria-label': workLabel,
        hidden: !workVisible, className: 'dshModeBody dshWorkContent', 'data-reveal-controls': animateWork,
        onTransitionEnd: onWorkTransitionEnd, style: { '--dsh-work-rightbar-width': `${rightbarWidth ?? 0}px` }
      }, h('span', { className: 'dshWorkspacePageDrag', 'aria-hidden': true }), work, resizeHandle),
      workspace,
      remote && h('section', {
        ref: remote.seat, id: 'dsh-panel-remote', role: 'tabpanel', 'aria-label': remote.label,
        className: 'dshModeBody dshRemoteContent', 'data-dsh-remote-module': remote.id,
        'data-dsh-guest-navigation-toggle': remote.showNavigationToggle ? '' : undefined
      }, remote.children),
      h('section', {
        ref: chat.seat, id: 'dsh-panel-chat', role: 'tabpanel', 'aria-label': chat.label,
        hidden: !chat.visible, className: 'dshModeBody'
      }, chat.children),
      modePicker && h('div', { ref: modePicker.seat, className: 'dshWorkspaceModePicker' }, modePicker.children))
  }
}
