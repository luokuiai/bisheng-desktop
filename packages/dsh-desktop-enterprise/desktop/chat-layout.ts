import appIcon from '../../../build/app-icon.svg?raw'
import { resolveEnterpriseUrl } from '../deep-link.js'

// The searchable Cascader puts the combobox role on its input; the compact one puts it on the shell.
export const CHAT_MODEL_TRIGGER = '.dsh-composer-trailing > [data-state]:is([role="combobox"], :has(input[role="combobox"]))'
const DESKTOP_CHAT = ':root[data-bisheng-surface="desktop"] .dsh-chat-surface'
const DESKTOP_COMPOSER = `${DESKTOP_CHAT} .dsh-chat-composer`
const DESKTOP_MODEL_TRIGGER = `${DESKTOP_CHAT} .dsh-composer-toolbar ${CHAT_MODEL_TRIGGER}`

/** Reader iframes share the dialog title's inline inset, including raw JSON error output. */
export const READER_FRAME_LAYOUT_CSS = `
dialog.reader .reader-frame {
  box-sizing: border-box !important;
  padding-inline: 20px !important;
}
`

/** macOS fullscreen has no traffic-light row; keep page titles on the 32px shell bar. */
export const FULLSCREEN_MODULE_CAPTION_CSS = `
html[data-bisheng-surface="desktop"] {
  --dsh-module-caption-height: 32px !important;
}
`

/** Shared content layout for the isolated enterprise document. */
export const CHAT_LAYOUT_CSS = `
${READER_FRAME_LAYOUT_CSS}
/* The embedded Chat landing should read as the same white page surface as the desktop shell. */
html[data-bisheng-surface="desktop"] .dsh-chat-surface .dsh-chat-landing {
  background-color: #fff !important;
  border: 0 !important;
}
html[data-bisheng-surface="desktop"][data-dsh-host-theme="dark"] .dsh-chat-surface .dsh-chat-landing {
  background-color: rgb(var(--bg-page, 20 20 22)) !important;
}

/* The cached Apps panel sits inside auto-height KeepAlive wrappers.
   Use the desktop seat height so a short list cannot expose the backing. */
html[data-dsh-chat-viewport][data-dsh-page="apps"] .dsh-web-chat [data-workbench-panel] {
  height: var(--dsh-chat-viewport-height);
  max-height: var(--dsh-chat-viewport-height);
}

/* The native shell owns navigation. The legacy web panel mask can fade in
   briefly when the embedded viewport crosses the mobile breakpoint. */
:root[data-bisheng-surface="desktop"] .dsh-web-chat button.nav-mask { display: none; }

/* The subscription reader adds a 24px desktop gutter to its detail pane. The
   collapse handle has no horizontal inset, so its absolute static position
   starts after that gutter. Pin the wrapper to the pane edge instead. */
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat :has(> #toggle-right-nav) {
  inset-inline-start: 0 !important;
}

.dsh-chat-surface .dsh-chat-header .dsh-chat-section-row { display: none !important; }
.dsh-chat-surface .dsh-chat-header {
  grid-template-rows: 30px !important;
  row-gap: 0 !important;
  height: 48px !important;
  padding-top: 9px !important;
  padding-bottom: 9px !important;
  user-select: none;
}
/* Interactive controls retain pointer input inside the native title bar. */
.dsh-chat-surface .dsh-chat-header :is(button, a[href], input, textarea, select, [role="button"], [role="link"], [tabindex], [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]) {
  -webkit-app-region: no-drag;
}

/* Reserve the native workspace row's 4px top margin in the centered Chat hero. */
${DESKTOP_CHAT} .dsh-chat-landing .dsh-chat-welcome-hero {
  gap: calc(16px + var(--dsh-hero-stack-gap, 8px) * 2 + var(--dsh-hero-controls-height, 32px));
}

/* Native Work InputBar uses a 14px text inset and a 14-line scrollport. */
${DESKTOP_COMPOSER} .dsh-composer-editor {
  padding-inline-start: 14px;
  max-height: 336px;
  font-size: 14px;
}

/* Match the Work InputBar row so the same card and shared controls line up at handoff. */
${DESKTOP_COMPOSER} .dsh-composer-toolbar {
  min-height: 44px;
  padding: 4px 8px 8px;
}
${DESKTOP_COMPOSER} :is(.dsh-composer-add, .dsh-composer-submit) {
  width: 32px;
  height: 32px;
  padding: 0;
}
${DESKTOP_COMPOSER} .dsh-composer-submit,
${DESKTOP_COMPOSER} button.dsh-composer-submit:active:enabled {
  transform: none;
}
/* The optional Chat microphone shares the row and its center. */
${DESKTOP_COMPOSER} .dsh-composer-voice {
  width: 32px !important;
  height: 32px !important;
  min-width: 32px;
  min-height: 32px;
  transform: none;
}

/* Match the native Work model trigger while retaining the web Cascader's search and focus handling. */
${DESKTOP_MODEL_TRIGGER} {
  box-sizing: border-box;
  height: 28px;
  min-height: 28px;
  max-width: min(360px, 45cqw);
  gap: 4px;
  padding: 0 4px 0 8px;
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
  color: var(--dsw-alias-label-secondary, rgb(var(--text-2)));
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
}
${DESKTOP_MODEL_TRIGGER} input[role="combobox"] { font: inherit; }
${DESKTOP_MODEL_TRIGGER} > :last-child {
  color: var(--dsw-alias-label-caption, rgb(var(--text-3)));
}
${DESKTOP_MODEL_TRIGGER} > :last-child > svg {
  width: 16px;
  height: 16px;
  transition-duration: 120ms;
}
${DESKTOP_MODEL_TRIGGER}:hover:not([aria-disabled="true"], :has(input:disabled)) {
  background: var(--dsw-alias-interactive-bg-hover, rgb(var(--fill-2)));
}
${DESKTOP_MODEL_TRIGGER}:is(:focus-visible, :has(input:focus-visible)) {
  box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, rgb(var(--brand-500))));
}
${DESKTOP_MODEL_TRIGGER}:is([aria-disabled="true"], :has(input:disabled)) {
  color: var(--dsw-alias-label-dimmed, rgb(var(--text-3)));
}

/* Keep the desktop App Center in its original three-column arrangement. The
   page writes its responsive column count as an inline style, so this scoped
   override must be important to take effect inside the embedded view. */
html[data-bisheng-surface="desktop"][data-dsh-page="apps"] .luokui-app-catalog-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
}`

const CHANNEL_TITLE_CLASSES = '[class~="text-[32px]"][class~="leading-[40px]"]'
const CHANNEL_SWITCHER = '.h-10.gap-6'

const MACOS_CHAT_LAYOUT_CSS = `
html[data-bisheng-surface="desktop"] {
  --dsh-module-caption-height: 50px;
}
.dsh-chat-surface .dsh-chat-header { -webkit-app-region: drag; }
/* The channel title shares the caption row with the sidebar toggle. The page
   header keeps its Back button in the first track, and both centre on the
   50px row that matches the macOS traffic lights and shell toggle. */
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat .space-y-4:has(
  > :first-child > .relative > ${CHANNEL_SWITCHER} > .shrink-0.gap-3:last-child
) { grid-template-rows: var(--dsh-module-caption-height, 50px) auto; }
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat .space-y-4:has(
  > :first-child > .relative > ${CHANNEL_SWITCHER} > div > span${CHANNEL_TITLE_CLASSES},
  > :first-child > .relative > h1${CHANNEL_TITLE_CLASSES}
) > :first-child > .relative { min-block-size: var(--dsh-module-caption-height, 50px); align-items: center; }
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat [class~="text-[32px]"][class~="leading-[40px]"] {
  font-size: 20px !important;
  line-height: 28px !important;
  font-weight: 600 !important;
}
/* Every embedded page back control uses the same borderless chevron-left
   glyph as the desktop shell, including article readers and sheets portaled
   outside #root. */
html[data-bisheng-surface="desktop"] :is(.dsh-web-chat, [data-slot="sheet-content"], [data-slot="sheet-overlay"], dialog) button:is([aria-label^="返回"], [aria-label="back"], [aria-label="Back"]) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0 !important;
  box-shadow: none !important;
}
html[data-bisheng-surface="desktop"] :is(.dsh-web-chat, [data-slot="sheet-content"], [data-slot="sheet-overlay"], dialog) button:is([aria-label^="返回"], [aria-label="back"], [aria-label="Back"]) > svg {
  display: none !important;
}
html[data-bisheng-surface="desktop"] :is(.dsh-web-chat, [data-slot="sheet-content"], [data-slot="sheet-overlay"], dialog) button:is([aria-label^="返回"], [aria-label="back"], [aria-label="Back"])::before {
  content: "";
  display: block;
  flex: none;
  inline-size: 16px;
  block-size: 16px;
  background-color: currentColor;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='1 1 14 14' fill='none' stroke='black' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M10 4L6.70711 7.29289C6.31658 7.68342 6.31658 8.31658 6.70711 8.70711L10 12'/%3E%3C/svg%3E") center / contain no-repeat;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='1 1 14 14' fill='none' stroke='black' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M10 4L6.70711 7.29289C6.31658 7.68342 6.31658 8.31658 6.70711 8.70711L10 12'/%3E%3C/svg%3E") center / contain no-repeat;
}
/* Create/edit forms place their back control and title in the caption row
   and keep the title close to the collapsed rail toggle. */
html[data-bisheng-surface="desktop"] .dsh-web-chat header[class*="_header_"]:has(> button[aria-label="back"], > button[aria-label^="返回"]) {
  box-sizing: border-box;
  height: var(--dsh-module-caption-height, 50px) !important;
  min-height: var(--dsh-module-caption-height, 50px);
  align-items: center;
  gap: 2px !important;
  padding-inline: 0;
}
html[data-bisheng-surface="desktop"] .dsh-web-chat header[class*="_header_"]:has(> button[aria-label="back"], > button[aria-label^="返回"]) > button:first-child {
  flex: none;
  inline-size: 20px;
  block-size: 20px;
  padding: 2px;
  margin: 0;
}
html[data-bisheng-surface="desktop"] .dsh-web-chat header[class*="_header_"]:has(> button[aria-label="back"], > button[aria-label^="返回"]) > span[class~="w-px"] {
  display: none !important;
}
/* Module detail headers and article toolbars place their first row in the
   same caption band, leaving their filter/action rows below it. */
html[data-bisheng-surface="desktop"] .dsh-web-chat [class*="_header_"]:has(button[aria-label="返回"]) {
  padding-block-start: 0 !important;
}
html[data-bisheng-surface="desktop"] .dsh-web-chat [class*="_header_"]:has(button[aria-label="返回"]) > :first-child {
  box-sizing: border-box;
  min-block-size: var(--dsh-module-caption-height, 50px);
  align-items: center;
}
html[data-bisheng-surface="desktop"] [class*="_articleToolbar_"] {
  padding-block-start: 9px !important;
  padding-block-end: 16px !important;
}
html[data-bisheng-surface="desktop"] [class*="_articleToolbar_"] > :nth-child(2) {
  margin-block-start: 9px;
}
/* Channel detail keeps the back control and title next to the collapsed rail
   toggle instead of centring the title in the content seat. */
html[data-bisheng-surface="desktop"] .dsh-web-chat [class*="_header_"]:has(button[aria-label="返回"]) button[aria-label="返回"] {
  margin-inline-start: 0 !important;
}
html[data-bisheng-surface="desktop"] .dsh-web-chat [class*="_header_"]:has(button[aria-label="返回"]) .relative > .h-10 > .absolute {
  position: static !important;
  transform: none !important;
  translate: none !important;
  flex: 0 1 auto !important;
  min-width: 0;
  max-width: min(60%, 600px) !important;
  margin-inline-start: 12px;
}
/* Square -> Subscriptions opens a full-height sheet. Its first row shares the
   caption band with the traffic lights and rail toggle. */
html[data-bisheng-surface="desktop"] [data-slot="sheet-content"] {
  padding-block-start: 0 !important;
}
html[data-bisheng-surface="desktop"] [data-slot="sheet-content"] > div > div:has(> div > h2) {
  padding-block-start: 0 !important;
}
html[data-bisheng-surface="desktop"] [data-slot="sheet-content"] > div > div:has(> div > h2) > div:has(> h2) {
  box-sizing: border-box;
  min-block-size: var(--dsh-module-caption-height, 50px);
  align-items: center;
}
html[data-bisheng-surface="desktop"] [data-slot="sheet-content"] [class*="_article_"] {
  padding-block-start: 0 !important;
}
/* Embedded modules paint the caption themselves. The strip has no pointer
   overlay, while their own controls carve out native click regions. */
#dsh-module-caption-drag { display: none; }
html[data-bisheng-surface="desktop"][data-dsh-page]:not([data-dsh-page="settings"]):not(:has(dialog[open], [aria-modal="true"], [data-slot="sheet-content"][data-state="open"], [role="dialog"][data-state="open"])) #dsh-module-caption-drag {
  display: block;
  position: fixed;
  inset: 0 0 auto;
  block-size: 50px;
  pointer-events: none;
  -webkit-app-region: drag;
}
html[data-bisheng-surface="desktop"][data-dsh-page] #root :is(
  button, a[href], input, textarea, select, [role="button"], [role="link"], [role="tab"], [role="menuitem"],
  [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex="-1"])
) { -webkit-app-region: no-drag; }
html[data-bisheng-surface="desktop"][data-dsh-page] :is([data-slot="sheet-content"], [data-slot="sheet-overlay"]) {
  -webkit-app-region: no-drag;
}
html[data-bisheng-surface="desktop"][data-dsh-page] [data-slot="sheet-content"] :is(
  button, a[href], input, textarea, select, [role="button"], [role="link"], [role="tab"], [role="menuitem"],
  [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex="-1"])
) { -webkit-app-region: no-drag; }
#dsh-module-navigation-toggle { display: none; }
html[data-bisheng-surface="desktop"][data-dsh-page]:not([data-dsh-page="settings"]):not(:has(dialog[open], [aria-modal="true"])) #dsh-module-navigation-toggle:not([hidden]) {
  position: fixed;
  inset: calc((var(--dsh-module-caption-height, 50px) - 29px) / 2) auto auto 10px;
  z-index: 10;
  display: grid;
  place-items: center;
  inline-size: 30px;
  block-size: 29px;
  border: 0;
  border-radius: 7px;
  padding: 0;
  background: transparent;
  color: rgb(var(--text-2));
  cursor: pointer;
  -webkit-app-region: no-drag;
}
#dsh-module-navigation-toggle:hover { background: rgb(var(--fill-2)); }
html:has(> body > #dsh-module-navigation-toggle:not([hidden])) .dsh-web-chat :is(
  header:has(> [data-module-home-title]), .luokui-app-catalog-heading
) { padding-inline-start: max(var(--dsh-module-gutter), 48px); }
/* Module frames start at the window top; the shell caption row replaces the
   web app's 56px desktop top offset so their title rows align with the rail. */
html[data-bisheng-surface="desktop"] .dsh-web-chat :has(> header > [data-module-home-title]),
html[data-bisheng-surface="desktop"][data-dsh-page]:not([data-dsh-page="settings"]) .dsh-web-chat [class*="_frame_"] {
  padding-block-start: 0 !important;
}
html[data-bisheng-surface="desktop"] .dsh-web-chat :is(header:has(> [data-module-home-title]), .luokui-app-catalog-heading) {
  box-sizing: border-box;
  min-block-size: var(--dsh-module-caption-height, 50px) !important;
  align-items: center !important;
  padding-block: 0 !important;
}
html[data-bisheng-surface="desktop"] .luokui-app-catalog-heading-copy { padding-block-start: 0; }
/* The App Center and tools pages use a one-step smaller title than the other
   module homes. */
html[data-bisheng-surface="desktop"][data-dsh-page="apps"] .dsh-web-chat header:has(> [data-module-home-title]) > h1,
html[data-bisheng-surface="desktop"][data-dsh-page="capabilities"] .dsh-web-chat header:has(> [data-module-home-title]) > h1,
html[data-bisheng-surface="desktop"][data-dsh-page="skills"] .dsh-web-chat header:has(> [data-module-home-title]) > h1 {
  font-size: 18px;
  line-height: 26px;
  font-weight: 500;
}
/* The embedded desktop pane can be narrower than the mobile breakpoint. */
html[data-bisheng-surface="desktop"][data-dsh-page="apps"] .luokui-app-catalog[data-catalog="mine"] .luokui-app-catalog-heading {
  flex-direction: row;
  gap: 12px;
}
html[data-bisheng-surface="desktop"][data-dsh-page="apps"] .luokui-app-catalog[data-catalog="mine"] .luokui-app-catalog-heading-copy {
  flex: 1;
  min-inline-size: 0;
}
html[data-bisheng-surface="desktop"][data-dsh-page="apps"] .luokui-app-catalog[data-catalog="mine"] .luokui-app-search {
  max-inline-size: min(220px, 60%);
}
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .dsh-web-chat [class~="pt-[18px]"]:has(> div [role="radiogroup"]),
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .dsh-web-chat [class~="pt-[18px]"]:has(> div [role="tablist"]) {
  box-sizing: border-box;
  min-block-size: var(--dsh-module-caption-height, 50px) !important;
  padding-block: 0 !important;
  align-items: center;
}
`

/** Windows owns dragging in its separate caption row; macOS uses the Chat header. */
export function chatLayoutCss(platform: NodeJS.Platform, base?: string): string {
  const layout = platform === 'darwin'
    ? `${CHAT_LAYOUT_CSS}\n${MACOS_CHAT_LAYOUT_CSS}`
    : CHAT_LAYOUT_CSS
  if (!base) return layout
  // workbenchBranding returns an absolute URL. Match only the built-in welcome
  // mark for this deployment, never a configured avatar with the same filename.
  const mark = resolveEnterpriseUrl('/workspace/assets/bisheng/logo-mark.svg', base)
  return `${layout}
${DESKTOP_CHAT} .dsh-chat-landing .dsh-chat-headline img.dsh-chat-hero-mark[src=${JSON.stringify(mark.href)}] {
  content: url("data:image/svg+xml,${encodeURIComponent(appIcon)}");
}`
}
