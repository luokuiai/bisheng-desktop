import { shouldStartInSafeMode } from '../../../src/main/safe-mode'
import { dispatchAppDocument as dispatchShellDocument } from '../../../src/main/shell/window/web-document'

export { removeLegacyHostCookies } from '../../../src/main/shell/window/web-document'

const WORKSPACE_CHROME_PRELOAD = '<link rel="modulepreload" href="/desktop-workspace/workspace-chrome.js">'

// Recovery has neither the enterprise session nor workspace navigation. Use the
// shell's native sidebar instead of opting into the full workspace via its CSS.
export function productDocument(html: string, recovery: boolean): string {
  const branded = html.replace(/<title>[^<]*<\/title>/u, '<title>TanTan-AI</title>')
    .replace('name="apple-mobile-web-app-title" content="DSH"', 'name="apple-mobile-web-app-title" content="TanTan-AI"')
  // Omit the two promotional installs, but retain controls for an existing installation.
  const page = branded.replace('</head>', `<style id="tantan-desktop-catalog">
    /* Keep the localized title, help button and switch. Only the subtitle advertises DSH. */
    [data-slot="settings.general.group.display.item"] [data-plugin="@deepseek-ai/dsh-client-ui-action-cards"]
      > div > div > div > span:first-child:has(+ button),
    [data-dsh-enterprise-entry],
    [data-plugin-status="disabled"][data-plugin-package="@deepseek-ai/dsh-experimental-voice-input-bundle"],
    [data-plugin-status="disabled"][data-plugin-package="@deepseek-ai/dsh-read-aloud-bundle"] { display:none !important; }
  </style></head>`)
  if (!recovery) return page
  return page.replace(/<link rel="stylesheet" href="\/desktop-workspace\/[^"]+\.css">/gu, '')
    .replaceAll(WORKSPACE_CHROME_PRELOAD, '')
    .replace('</head>', `<style id="tantan-recovery-chrome">
      /* Keep the native new-session action available without hover in recovery. */
      [data-dsh-sidebar-root] [data-row-key^="workspace:"] > span:has(> button[aria-keyshortcuts$="+N"]) {
        display:flex;align-items:center;
      }
      [data-dsh-sidebar-root] [data-sidebar-scrollport] {
        display:flex;flex-direction:column;align-items:stretch;gap:6px;
      }
      [data-dsh-sidebar-root] [data-sidebar-scrollport] > * { flex-shrink:0; }
      [data-dsh-sidebar-root] [data-sidebar-scrollport] > :has([data-slot="sidebar.quickSwitcher"]) { margin-bottom:4px; }
    </style></head>`)
}

export const dispatchAppDocument: typeof dispatchShellDocument = async (request, target) => {
  const result = await dispatchShellDocument(request, target)
  if (!result.ok || request.method !== 'GET' || !['/', '/index.html'].includes(new URL(request.url).pathname)) return result
  const recovery = process.env.DSH_DESKTOP_SAFE_MODE === '1' || shouldStartInSafeMode(process.argv)
  let page = productDocument(await result.text(), recovery)
  // Match the workspace client's opt-in. Fetch the rail while the Host is idle,
  // leaving module execution and failure recovery to WorkspaceChromeMount.
  if (!recovery && target.hostUrl && target.cookie &&
    page.includes('<link rel="stylesheet" href="/desktop-workspace/workspace.css">') &&
    !page.includes(WORKSPACE_CHROME_PRELOAD)) {
    page = page.replace('</head>', `${WORKSPACE_CHROME_PRELOAD}</head>`)
  }
  return new Response(page, { headers: result.headers })
}
