import type { WebContents } from 'electron'

/** Runs in the authorized enterprise document with no host-side references. */
export async function workspaceDocumentArrival(pathname: string): Promise<void> {
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  if (document.hidden || location.pathname !== pathname || !document.body) return
  const root = document.documentElement
  const marker = 'data-dsh-workspace-arriving'
  const arrival = String(performance.now())
  root.removeAttribute(marker)
  document.body.getAnimations()
  root.setAttribute(marker, arrival)
  try {
    const animation = document.body.getAnimations().find(item =>
      'animationName' in item && item.animationName === 'dsh-workspace-content-arrival')
    await animation?.finished.catch(() => { /* Changing the route can cancel the animation. */ })
  } finally {
    if (root.getAttribute(marker) === arrival) root.removeAttribute(marker)
  }
}

export async function animateEnterpriseContent(contents: WebContents, stylesheet: string, pathname: string, isCurrent: () => boolean): Promise<void> {
  const css = await contents.insertCSS(stylesheet)
  try {
    if (isCurrent()) await contents.executeJavaScript(`(${workspaceDocumentArrival.toString()})(${JSON.stringify(pathname)})`)
  } finally {
    // A full navigation discards the document and its inserted stylesheet.
    if (!contents.isDestroyed()) await contents.removeInsertedCSS(css).catch(error => {
      if (isCurrent()) throw error
    })
  }
}
