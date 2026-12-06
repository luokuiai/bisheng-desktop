/** Shared content layout for the isolated enterprise document. */
export const CHAT_LAYOUT_CSS = `
html[data-bisheng-surface="desktop"] {
  --dsh-module-gutter: 18px;
  --dsh-module-top: 12px;
  --dsh-module-title-size: 0.875rem;
  --dsh-module-title-line-height: 1.428571;
}
html[data-bisheng-surface="desktop"] .dsh-web-chat :has(> header > [data-module-home-title]) {
  padding: var(--dsh-module-top) var(--dsh-module-gutter) 0;
}
html[data-bisheng-surface="desktop"] .dsh-web-chat :has(> header > [data-module-home-title]) :is(
  header:has(> [data-module-home-title]), [class*="max-w-[1000px]"]
),
html[data-bisheng-surface="desktop"] .dsh-web-chat .luokui-app-catalog-width {
  max-inline-size: none;
}
html[data-bisheng-surface="desktop"][data-dsh-page="knowledge"] .dsh-web-chat :has(> header > [data-module-home-title]) :is(
  [class*="100%+24px"], [class*="min(1000px,"]
) { inline-size: 100%; }
html[data-bisheng-surface="desktop"][data-dsh-page="knowledge"] .dsh-web-chat :has(> [class*="min(1000px,"]) {
  scrollbar-gutter: auto !important;
}
html[data-bisheng-surface="desktop"] .luokui-app-catalog-width {
  --luokui-catalog-gutter: var(--dsh-module-gutter);
  padding-inline: var(--dsh-module-gutter);
}
html[data-bisheng-surface="desktop"] .luokui-app-catalog-heading { padding-block-start: var(--dsh-module-top); }
html[data-bisheng-surface="desktop"] .luokui-app-catalog-heading-copy { padding-block-start: 6px; }
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .dsh-web-chat :is([class*="max-w-[1032px]"], [class*="max-w-[1000px]"]) {
  max-inline-size: none;
  padding-inline: var(--dsh-module-gutter);
}
html[data-bisheng-surface="desktop"] .dsh-web-chat :is([data-module-home-title], .luokui-app-catalog-heading h1),
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .dsh-web-chat h1:not([role="dialog"] h1) {
  font-size: var(--dsh-module-title-size);
  line-height: var(--dsh-module-title-line-height);
  font-weight: 600;
}
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-catalog-grid {
  grid-template-columns: minmax(0, 1fr);
}
@media (min-width: 768px) {
  html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-catalog-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (min-width: 1024px) {
  html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-catalog-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-catalog .luokui-app-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto 1fr;
  align-items: start;
  gap: 4px;
  min-block-size: calc(7.125rem + 1px);
  padding: 12px;
}
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-catalog .luokui-app-card-icon {
  inline-size: 24px;
  block-size: 24px;
}
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-card > :is(
  :has(> .luokui-app-card-icon), :has(> .luokui-app-card-title)
) { grid-area: 1 / 1; }
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-card > :has(> .luokui-app-card-title) {
  align-self: center;
  margin-block-start: 0;
  padding-inline: 32px 54px;
}
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-card-title {
  font-size: 0.875rem;
  line-height: 1.4;
}
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-catalog .luokui-app-card-arrow {
  inset-block-start: 16px;
  inset-inline-end: 12px;
}
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-card .luokui-app-card-description {
  grid-row: 2;
  margin-block-start: 0;
  line-height: 1.15;
}
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-catalog .luokui-app-card-action-overlay {
  grid-row: 3;
  align-self: end;
  padding-block-start: 0;
}
html[data-bisheng-surface="desktop"][data-dsh-page="square"] .luokui-app-card-action-overlay .luokui-app-action {
  min-block-size: 24px;
  padding-block: 0;
}
html[data-bisheng-surface="desktop"] .dsh-chat-surface .dsh-chat-column {
  margin-inline-end: 0;
}
html[data-bisheng-surface="desktop"] .dsh-chat-surface .dsh-chat-landing[data-ui-library="boardui"] {
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}
html[data-bisheng-surface="desktop"] .dsh-chat-landing[data-ui-library="boardui"] > .dsh-chat-hero {
  max-inline-size: calc(clamp(680px, 64cqw, 920px) + 64px);
  margin: auto;
  padding: 24px 16px 32px;
  gap: clamp(32px, 6vh, 56px);
}
html[data-bisheng-surface="desktop"] .dsh-chat-landing .dsh-chat-headline-title {
  font-size: 1.625rem;
  line-height: 1.230769;
  font-weight: 500;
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
`

/** Windows owns dragging in its separate caption row; macOS uses the Chat header. */
export function chatLayoutCss(platform: NodeJS.Platform): string {
  // Channel readers and module homes share one compact layout on every platform.
  const moduleLayout = `${CHAT_LAYOUT_CSS}\n${MODULE_DETAIL_CSS}`
  return platform === 'darwin' ? `${moduleLayout}\n${MACOS_CHAT_LAYOUT_CSS}` : moduleLayout
}

const CHANNEL_TITLE_CLASSES = '[class~="text-[32px]"][class~="leading-[40px]"]'
const CHANNEL_TITLE_BOX = `div:has(> span${CHANNEL_TITLE_CLASSES})`
const CHANNEL_SWITCHER = '.h-10.gap-6'
const MODULE_DETAIL_CSS = `
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat :is(h1, span)[class~="text-[32px]"][class~="leading-[40px]"] {
  font-family: inherit !important;
  font-size: var(--dsh-module-title-size);
  line-height: var(--dsh-module-title-line-height);
  font-weight: 600;
  text-align: start;
}
/* Both the full-width and split reader place the channel name after Back. */
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat :is(
  h1[class~="text-[32px]"][class~="leading-[40px]"],
  div:has(> span[class~="text-[32px]"][class~="leading-[40px]"])
) {
  position: static;
  translate: none;
  transform: none;
  flex: 1;
  min-inline-size: 0;
  max-inline-size: none;
  justify-content: flex-start;
  margin-inline-start: 8px;
}
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat div:has(> span[class~="text-[32px]"][class~="leading-[40px]"]) + [aria-hidden].min-w-0.flex-1 {
  display: none;
}
/* The 32px Back row starts at the content edge, like the module toolbar. The
   collapsed rail's own toggle already owns the leading edge, so that state
   reserves space for it instead (see the macOS block below). */
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat .space-y-4.pt-5:has(
  > :first-child > .relative > ${CHANNEL_SWITCHER} > div > span${CHANNEL_TITLE_CLASSES},
  > :first-child > .relative > h1${CHANNEL_TITLE_CLASSES}
) {
  padding-block-start: 0;
  /* Align the centered glyph to the article edge by moving the whole button. */
  & > :first-child > .relative > button.size-8 { margin-inline-start: -11px; }
  & > :first-child > .relative > h1${CHANNEL_TITLE_CLASSES},
  & ${CHANNEL_SWITCHER} > ${CHANNEL_TITLE_BOX} { margin-inline-start: 0; }
}
/* Lay out the existing action buttons with the filter row without moving React's nodes. */
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat
  .space-y-4:has(> :first-child > .relative > ${CHANNEL_SWITCHER} > .shrink-0.gap-3:last-child) {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  reading-flow: grid-rows;
  align-items: center;
  row-gap: 12px;
  & > :first-child,
  & > :first-child > .relative,
  & > :first-child > .relative > ${CHANNEL_SWITCHER} { display: contents; }
  & > :first-child > .relative > button { grid-area: 1 / 1; }
  & ${CHANNEL_SWITCHER} > ${CHANNEL_TITLE_BOX} { grid-area: 1 / 2 / 2 / 4; }
  & ${CHANNEL_SWITCHER} > .shrink-0.gap-3:last-child {
    grid-area: 2 / 3;
    margin-inline-start: 8px;
    gap: 8px;
  }
  & > :nth-child(2) {
    grid-area: 2 / 1 / 3 / 3;
    min-inline-size: 0;
    margin-block: 0;
  }
  & > :nth-child(2) > .ml-auto {
    min-inline-size: 0;
    flex-shrink: 1;
    gap: clamp(4px, 1vw, 12px);
  }
  & > :nth-child(2) > .ml-auto > [class~="min-w-[140px]"] {
    min-inline-size: min(140px, 34%);
    flex-shrink: 1;
  }
}
/* Replace the article toolbar's double rule with one muted divider. */
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat div[class~="border-b-2"][class~="border-text-2"]:has(+ [aria-hidden][class~="border-b"][class~="border-text-2"]) {
  border-block-end: 1px solid rgb(var(--border-base));
}
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat div[class~="border-b-2"][class~="border-text-2"] + [aria-hidden][class~="border-b"][class~="border-text-2"] {
  display: none;
}
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat iframe[srcdoc]:not([data-document-canvas] *) {
  display: block;
  border: 0;
  background: rgb(var(--bg-page));
}
html[data-bisheng-surface="desktop"][data-dsh-page="channel"] .dsh-web-chat .cursor-col-resize > .pointer-events-none {
  background-color: rgb(var(--border-base));
}
/* The channel header can unmount before the sheet's exit animation finishes. */
html[data-bisheng-surface="desktop"]:is([data-dsh-page="square"], [data-dsh-page="channel"])
  [data-slot="sheet-content"][class~="right-0"][class~="sm:max-w-[1000px]"] {
  border-left-width: 0;
  background-color: rgb(var(--bg-page));
}
`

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
