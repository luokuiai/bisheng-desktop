function replaceOnce(source: string, line: string, replacement: string): string {
  const anchor = '\n' + line + '\n'
  const position = source.indexOf(anchor)
  if (position === -1 || position !== source.lastIndexOf(anchor)) {
    throw new Error('Recheck the desktop update UI anchor: ' + line)
  }
  return source.replace(anchor, () => '\n' + replacement + '\n')
}

export function adaptUpdateUi(text: string): string {
  const bridge = "import { replaceAboutCard, takeUpdateEscape } from '../../packages/dtt-desktop-enterprise/desktop/preload/update-interactions'\n"
  let source = text.replace(/\r\n?/gu, '\n')
  for (const method of ['addEventListener', 'removeEventListener']) {
    source = replaceOnce(source, `  window.${method}('keydown', onKeydown)`, `  window.${method}('keydown', onKeydown, true)`)
  }
  source = replaceOnce(source, "  if (event.key !== 'Escape') return",
    "  if (!takeUpdateEscape(event, aboutOpen || (detailOpen && host?.style.display === 'block'))) return")
  source = replaceOnce(source, '  overlay.replaceChildren(card)', '  replaceAboutCard(overlay, card)')
  // The manager reports installer failures by event even when invoke resolves.
  // Keep accepting set until applyStatus has identified a failed active update.
  return bridge + replaceOnce(source, "  if (status.phase === 'idle') detailOpen = false",
    "  if (status.phase === 'error') accepting = false\n  if (status.phase === 'idle') detailOpen = false")
}
