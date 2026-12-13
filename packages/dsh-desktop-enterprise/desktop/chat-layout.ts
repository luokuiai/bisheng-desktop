import appIcon from '../../../build/app-icon.svg?raw'
import { resolveEnterpriseUrl } from '../deep-link.js'

// The searchable Cascader puts the combobox role on its input; the compact one puts it on the shell.
export const CHAT_MODEL_TRIGGER = '.dsh-composer-trailing > [data-state]:is([role="combobox"], :has(input[role="combobox"]))'
const DESKTOP_CHAT = ':root[data-bisheng-surface="desktop"] .dsh-chat-surface'
const DESKTOP_COMPOSER = `${DESKTOP_CHAT} .dsh-chat-composer`
const DESKTOP_MODEL_TRIGGER = `${DESKTOP_CHAT} .dsh-composer-toolbar ${CHAT_MODEL_TRIGGER}`

/** Shared content layout for the isolated enterprise document. */
export const CHAT_LAYOUT_CSS = `
/* The cached Apps panel sits inside auto-height KeepAlive wrappers.
   Use the desktop seat height so a short list cannot expose the backing. */
html[data-dsh-chat-viewport][data-dsh-page="apps"] .dsh-web-chat [data-workbench-panel] {
  height: var(--dsh-chat-viewport-height);
  max-height: var(--dsh-chat-viewport-height);
}

/* The native shell owns navigation. The legacy web panel mask can fade in
   briefly when the embedded viewport crosses the mobile breakpoint. */
:root[data-bisheng-surface="desktop"] .dsh-web-chat button.nav-mask { display: none; }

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
`

const CHANNEL_TITLE_CLASSES = '[class~="text-[32px]"][class~="leading-[40px]"]'
const CHANNEL_SWITCHER = '.h-10.gap-6'

const MACOS_CHAT_LAYOUT_CSS = `
html[data-bisheng-surface="desktop"] {
  --dsh-module-caption-height: 40px;
}
.dsh-chat-surface .dsh-chat-header { -webkit-app-region: drag; }
/* The channel title shares the caption row with the sidebar toggle. The page
   header keeps its Back button in the first track, and both centre on the
   compact 40px row. */
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat .space-y-4:has(
  > :first-child > .relative > ${CHANNEL_SWITCHER} > .shrink-0.gap-3:last-child
) { grid-template-rows: var(--dsh-module-caption-height, 40px) auto; }
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat .space-y-4:has(
  > :first-child > .relative > ${CHANNEL_SWITCHER} > div > span${CHANNEL_TITLE_CLASSES},
  > :first-child > .relative > h1${CHANNEL_TITLE_CLASSES}
) > :first-child > .relative { min-block-size: var(--dsh-module-caption-height, 40px); align-items: center; }
/* Embedded modules paint the caption themselves. The strip has no pointer
   overlay, while their own controls carve out native click regions. */
#dsh-module-caption-drag { display: none; }
/* The in-page Back control follows the collapsed rail toggle, then the title.
   This carries one more attribute than the content-edge rule above, so it wins
   without changing the expanded layout. */
html[data-dsh-module-navigation-toggle][data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat .space-y-4.pt-5:has(
  > :first-child > .relative > ${CHANNEL_SWITCHER} > div > span${CHANNEL_TITLE_CLASSES},
  > :first-child > .relative > h1${CHANNEL_TITLE_CLASSES}
) > :first-child > .relative > button.size-8 { margin-inline-start: 48px; }
html[data-bisheng-surface="desktop"][data-dsh-page]:not([data-dsh-page="settings"]):not(:has(dialog[open], [aria-modal="true"])) #dsh-module-caption-drag {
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
#dsh-module-navigation-toggle { display: none; }
html[data-bisheng-surface="desktop"][data-dsh-page]:not([data-dsh-page="settings"]):not(:has(dialog[open], [aria-modal="true"])) #dsh-module-navigation-toggle:not([hidden]) {
  position: fixed;
  inset: 5px auto auto 10px;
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
html[data-bisheng-surface="desktop"] .dsh-web-chat :has(> header > [data-module-home-title]) {
  padding-block-start: 0;
}
html[data-bisheng-surface="desktop"] .dsh-web-chat :is(header:has(> [data-module-home-title]), .luokui-app-catalog-heading) {
  box-sizing: border-box;
  min-block-size: var(--dsh-module-caption-height, 40px);
  align-items: center;
  padding-block: 0;
}
html[data-bisheng-surface="desktop"] .luokui-app-catalog-heading-copy { padding-block-start: 0; }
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
  min-block-size: var(--dsh-module-caption-height, 40px);
  padding-block: 0;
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
