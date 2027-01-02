// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { installedWorkspaceTooltip } from './helpers/workspace-tooltip-fixture.mjs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildDestinations, createWorkspaceChrome, sidebarShortcut, workspaceScene } from '../packages/dtt-desktop-ui/workspace/static/workspace-chrome.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, container
const disposers = []
const theme = { subscribe: () => () => {}, snapshot: () => 'light', set: vi.fn() }
const pluginEntry = { id: 'panel:plugins', kind: 'panel', route: '/plugins', panelId: 'plugins', icon: 'plugins', label: 'Plugins' }
const plugins = [
  { path: '/ai-image-generation', surface: 'image', selector: '.dig-project-nav', accountSelector: '.dig-page',
    surfaceSelector: '.dig-project-surface',
    html: '<div class="dig-page"><div class="dig-body"><aside class="dig-project-nav"><div class="dig-project-surface"></div></aside><main class="dig-studio"><div class="dig-center"></div></main></div></div>' },
  { path: '/ai-chat', surface: 'code', selector: '.cwl-embedded .cwl-projects',
    surfaceSelector: '.cwl-projects',
    html: '<div class="cwl-embedded"><div class="cwl-page"><div class="cwl-columns"><aside class="cwl-projects"></aside><main class="cwl-conversation"></main></div></div></div>' },
  { path: '/project-board', surface: 'board', legacyDensity: 'expanded', selector: '.sk-workspace-layout > [data-luokui-board-nav]',
    surfaceSelector: '[data-luokui-board-nav] > div',
    html: '<div class="sk-workspace-layout"><aside data-luokui-board-nav><div></div></aside><main class="sk-page"></main></div>' },
  { path: '/multi-agent-chat', surface: 'agents', legacyDensity: 'expanded', surfaceSelector: '.bt-side', selector: '> [data-luokui-team=sidebar-frame], > .bt-title-toggle' }
]
beforeEach(() => {
  vi.stubGlobal('localStorage', globalThis.jsdom.window.localStorage)
  window.localStorage.removeItem('dsh-desktop:workspace:compact')
  document.documentElement.dataset.platform = 'darwin'
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})
afterEach(async () => {
  if (root) await act(async () => root.unmount())
  container.remove()
  disposers.splice(0).reverse().forEach(dispose => dispose())
  delete document.documentElement.dataset.platform
  vi.unstubAllGlobals()
})

it('places the Windows workspace toggle before the caption menu and keeps the schedule heading sticky', async () => {
  const chromeCss = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(chromeCss).toContain('--dsh-frame-top-clearance: 0px;')
  expect(chromeCss).toContain('--dsh-toolbar-start: 15px;')
  expect(chromeCss).toMatch(/\[data-plugin-panel\] header\[data-window-drag\] > button:first-child\s*\{\s*margin-left:\s*20px !important;/u)
  expect(chromeCss).toContain('padding-block-start: 9px;')
  expect(chromeCss).toMatch(/body\[data-dsh-workspace-scene=chat\] \.dshWorkspaceToolbar\s*\{\s*--dsh-toolbar-start:\s*3px;/u)
  expect(chromeCss).toContain('--dsh-windows-menu-start: 0px;')
  expect(chromeCss).toContain('--dsh-workspace-bar: var(--dsh-windows-titlebar-height, 40px);')
  expect(chromeCss).toMatch(/html\[data-windows-titlebar\] body\[data-dsh-workspace-scene\] \[data-dsh-windows-menu\]\s*\{[^}]*--dsh-windows-menu-start:\s*0px;/u)
  expect(chromeCss).not.toMatch(/html\[data-windows-titlebar\] body\[data-dsh-workspace-scene=chat\]:has\(\.pI_x6G_frame\[data-sidebar-collapsed\]\) \[data-dsh-windows-menu\]\s*\{\s*--dsh-windows-menu-start:\s*40px;/u)
  expect(chromeCss).toMatch(/html:not\(\[data-platform=darwin\]\) body\[data-dsh-workspace-scene\]\[data-dsh-workspace-nav-density\] \.pI_x6G_frame:has\(> \[data-shell-overlay\]\)\s*\{\s*padding-top:\s*calc\(var\(--dsh-workspace-bar\) \+ 8px\) !important;/u)
  expect(chromeCss).not.toContain('margin: 8px 8px 3px 4px;')
  expect(chromeCss).toMatch(/html\[data-windows-titlebar\] body\[data-dsh-workspace-scene\]:not\(\[data-dsh-workspace-scene=chat\]\) \.hHd-Xa_toggle\s*\{\s*display:\s*none !important;/u)
  expect(chromeCss).toMatch(/body\[data-dsh-workspace-scene=chat\] \[data-dsh-sidebar-root\] > \.hHd-Xa_toggle\s*\{[^}]*display:\s*inline-flex !important;[^}]*position:\s*absolute;[^}]*inset:\s*8px auto auto 12px;/u)
  expect(chromeCss).not.toContain('.dshWorkspaceChatSidebarToggle')
  expect(chromeCss).toContain('.dshWorkspaceRail .dshWorkspaceNavBrand img { inline-size: 40px; block-size: 40px; }')
  const surfacesCss = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(surfacesCss).toMatch(/\[data-testid="task-manager-page"\] \.t-XoWW_pageHeading\s*\{[^}]*position:\s*sticky;[^}]*inset-block-start:\s*0;/u)
})

it('hides the chat sidebar utility footer inside the workspace shell', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(css).toMatch(/body\[data-dsh-workspace-scene\] \[data-dsh-sidebar-root\] \[data-dsh-sidebar-settings\] \{\s*display:\s*none !important;/u)
})

it('keeps workspace dialog masks full-screen and above the caption row', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(css).toMatch(/body\[data-dsh-workspace-scene\]\s*\{[^}]*--dsh-frame-chrome-top:\s*0px;/u)
  expect(css).toMatch(/body \[data-dsh-settings-overlay\]\s*\{[^}]*inset:\s*0 !important;[^}]*max-height:\s*none !important;/u)
  expect(css).toMatch(/body \[data-dsh-settings-overlay\] > \[data-dsh-settings-backdrop\]\s*\{\s*inset:\s*0 !important;/u)
  expect(css).not.toMatch(/body \[data-dsh-settings-overlay\]\s*\{[^}]*top:\s*var\(--dtt-overlay-content-top/u)
  const prepare = await readFile('scripts/prepare-desktop-workspace.mjs', 'utf8')
  expect(prepare).not.toContain('top: var(--dsh-workspace-bar, 0px) !important;')
})

it('centers the sidebar search icon with the collapse and compose icons', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(css).toMatch(/body\[data-dsh-workspace-scene=chat\] \[data-dsh-sidebar-root\] \.bhn1Oq_searchButton > svg \{\s*transform:\s*translateY\(1px\);\s*\}/u)
})

it('keeps the conversation title beside the larger mode switch on one row', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
  expect(css).toMatch(/\.dshModes > \.dshWorkspaceModePicker\s*\{[\s\S]*?top:\s*calc\(anchor\(top\) \+ 5px\);[\s\S]*?align-items:\s*center;[\s\S]*?justify-content:\s*center;[\s\S]*?padding-inline:\s*0;/u)
  expect(css).toMatch(/body\[data-dsh-workspace-scene=chat\] #dsh-panel-work \.wSkVaW_header\s*\{[\s\S]*?position:\s*absolute;[\s\S]*?inset:\s*calc\(-1 \* var\(--dsh-mode-header-height\) \+ 5px\) 0 auto;[\s\S]*?block-size:\s*var\(--dsh-mode-header-height\);/u)
  expect(css).toMatch(/\.dshWorkspaceModePicker \.dshChatSegment > \[role="radiogroup"\],[\s\S]*?min-height:\s*30px;[\s\S]*?padding:\s*4px;[\s\S]*?gap:\s*2px;[\s\S]*?border-radius:\s*10px;/u)
  expect(css).toMatch(/\.dshWorkspaceModePicker \.dshChatSegmentItem,[\s\S]*?\.dshWorkspaceModePicker \.dshModesTabs button\s*\{[\s\S]*?min-width:\s*0;[\s\S]*?min-height:\s*22px;[\s\S]*?height:\s*22px;[\s\S]*?padding:\s*2px 12px;[\s\S]*?gap:\s*6px;[\s\S]*?font-size:\s*13px;[\s\S]*?line-height:\s*18px;[\s\S]*?font-weight:\s*500;/u)
  expect(css).toMatch(/\.dshWorkspaceModePicker \.dshChatSegmentItem > svg\s*\{[\s\S]*?width:\s*14px;[\s\S]*?height:\s*14px;/u)
  expect(css).toMatch(/\.dshWorkspacePickerTitle\s*\{[\s\S]*?position:\s*absolute;[\s\S]*?inset-inline-start:\s*12px;[\s\S]*?padding:\s*4px 8px;/u)
  expect(css).toMatch(/\.dshModes:has\(> #dsh-panel-work:not\(\[hidden\]\) \.wSkVaW_headerBlank\) \.dshWorkspacePickerTitle\s*\{\s*display:\s*block;/u)
  expect(css).toMatch(/html\[data-platform=darwin\] body\[data-dsh-workspace-scene=chat\] #dsh-panel-work \.wSkVaW_header\s*\{[\s\S]*?inset-block-start:\s*calc\(-1 \* var\(--dsh-workspace-bar\) \+ 5px\);/u)
})

it('hides the workspace rail scrollbar so overflowing destinations keep their alignment', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(css).toMatch(/\.dshWorkspaceRail nav\s*\{[^}]*padding-inline:\s*8px;[^}]*overflow:\s*hidden auto;\s*scrollbar-width:\s*none !important;/u)
  expect(css).toMatch(/body\[data-dsh-desktop-ui="dsh"\] \.dshWorkspaceRail > nav\s*\{[^}]*overflow-x:\s*hidden;[^}]*overflow-y:\s*auto;[^}]*scrollbar-width:\s*none !important;[^}]*-ms-overflow-style:\s*none;/u)
  expect(css).toMatch(/body\[data-dsh-desktop-ui="dsh"\] \.dshWorkspaceRail > nav::-webkit-scrollbar\s*\{\s*width:\s*0 !important;\s*height:\s*0 !important;\s*display:\s*none;\s*\}/u)
})

it('keeps the Bot conversation beside its docked portal sidebar', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(css).toMatch(/html body\[data-dsh-desktop-ui=dsh\]\[data-dsh-workspace-scene\]\[data-dsh-workspace-native=agents\] \.dshModes \{\s*margin-inline-start:\s*var\(--dsh-plugin-rail-inset, 0px\);\s*width:\s*calc\(100% - var\(--dsh-plugin-rail-inset, 0px\)\);\s*\}/u)
  expect(css).not.toMatch(/html\[data-platform=darwin\] body\[data-dsh-desktop-ui=dsh\]\[data-dsh-workspace-scene\]:not\(\[data-dsh-workspace-scene=chat\]\):not\(\[data-dsh-workspace-native=agents\]\) \.dshModes \{\s*margin-inline-start:\s*4px;\s*\}/u)
})

it('lets the Bot plugin own its demo-style cards and composer', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(css).toMatch(/body\[data-dsh-workspace-scene\]\[data-dsh-workspace-native=agents\] \.dshModes \{[^}]*border: 0 !important;[^}]*border-radius: 0 !important;[^}]*background: var\(--color-background-full, var\(--dsh-workspace-main-surface\)\) !important;/u)
  expect(css).not.toMatch(/html body\[data-dsh-workspace-scene\]\[data-dsh-workspace-native=agents\] > \.bt-leftcol:is\(\[data-left=open\], \[data-left=rail\]\) > \.bt-side \{\s*min-width: 0;/u)
  expect(css).not.toMatch(/\[data-dsh-team-chat\] \[data-composer-card\]:has\(\.bt-plus\)/u)
})

it('separates the image studio navigation from the workspace card edge', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(css).toMatch(/body\[data-dsh-workspace-native=image\] \.dig-body > \.dig-project-nav:not\(\[data-dig-nav-collapsed=true\]\) \{\s*border-inline-start:\s*1px solid color-mix\(in srgb, var\(--dsw-alias-border-l2\) 70%, transparent\);\s*\}/u)
})

it('keeps the Bot inspector inside the workspace card and drops its titlebar button', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(css).toMatch(/html body\[data-dsh-workspace-scene\]\[data-dsh-workspace-native=agents\] > \.bt-panel \{\s*top:\s*20px !important;\s*bottom:\s*20px !important;\s*\}/u)
  expect(css).toMatch(/html body\[data-dsh-workspace-scene\]\[data-dsh-workspace-native=agents\] > \.bt-panel \.bt-quick-head \{\s*padding-block:\s*7\.5px 6\.5px !important;\s*\}/u)
  expect(css).toMatch(/body\[data-dsh-workspace-native=agents\] \[data-workspace-right-sidebar-slot\] \.bt-editor-toggle \{\s*display:\s*none !important;\s*\}/u)
})

it('floats the Bot conversation pill on the content card edge without a header band', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(css).toMatch(/html body\[data-dsh-workspace-scene\]\[data-dsh-workspace-native=agents\] \[data-dsh-team-chat\] header:has\(\.bt-head\) \{[^}]*height:\s*0 !important;[^}]*background:\s*transparent !important;/u)
  expect(css).toMatch(/html body\[data-dsh-workspace-scene\]\[data-dsh-workspace-native=agents\] \[data-dsh-team-chat\] \.bt-head \{[^}]*position:\s*absolute !important;[^}]*inset:\s*12px auto auto 12px !important;[^}]*background:\s*transparent !important;/u)
  expect(css).toMatch(/\[data-dsh-team-chat\] \.bt-head > \.bt-pill \{\s*max-width:\s*100% !important;\s*pointer-events:\s*auto !important;\s*\}/u)
  expect(css).toMatch(/\[data-dsh-team-chat\] \.bt-head > \.bt-pill > \.bt-pill-name \{\s*max-width:\s*20em;\s*\}/u)
  expect(css).toMatch(/html body\[data-dsh-workspace-native=agents\]:not\(:has\(> \.bt-panel:not\(\[data-leaving\]\)\)\) \[data-dsh-team-workspace\] \[data-dsh-team-chat\]:has\(\.bt-head\):not\(\[hidden\]\) \{\s*margin-right:\s*12px !important;\s*\}/u)
})

it('centers the image and code submenu titles with the breadcrumb in windowed and fullscreen layouts', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(css).toMatch(/\[data-platform=darwin\] body\[data-dsh-workspace-native=image\][\s\S]*?\.dig-project-nav \.dig-project-surface\s*\{[^}]*padding-block-start:\s*0;/u)
  expect(css).toMatch(/\[data-platform=darwin\] body\[data-dsh-workspace-native=image\][\s\S]*?\.dig-project-nav \.dig-project-surface > header\s*\{[^}]*height:\s*var\(--dsh-workspace-bar\);[^}]*min-block-size:\s*var\(--dsh-workspace-bar\);[^}]*padding-block:\s*0;[^}]*align-items:\s*center;/u)
  expect(css).toMatch(/\[data-platform=darwin\]\[data-fullscreen=true\] body\[data-dsh-workspace-native=code\][\s\S]*?\.cwl-embedded \.cwl-projects > \.cwl-projects-top\s*\{[^}]*height:\s*var\(--dsh-workspace-bar\);[^}]*min-height:\s*var\(--dsh-workspace-bar\);[^}]*margin-block-start:\s*0;/u)
})

it('does not add extra start padding to the image studio breadcrumb outside fullscreen', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  const rule = css.match(/html\[data-platform=darwin\]:not\(\[data-fullscreen=true\]\) body\[data-dsh-workspace-scene=workspace\]\[data-dsh-workspace-nav-density=compact\] \.dshWorkContent :is\([\s\S]*?\)\s*\{\s*padding-inline-start:[^}]*\}/u)?.[0] ?? ''
  expect(rule).not.toBe('')
  expect(rule).not.toContain('.dig-studio-crumb')
})

it('centers the collapsed board rail, pulls its title left, and equalizes project cards', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(css).toMatch(/\[data-luokui-board-nav\]\[data-sk-nav-rail="true"\] > div\s*\{[^}]*margin-inline-start:\s*4px;[^}]*margin-inline-end:\s*4px;/u)
  expect(css).toMatch(/\[data-luokui-board-nav\]\[data-sk-nav-rail="true"\] \+ \.sk-page\s*\{[^}]*padding-inline-start:\s*8px;/u)
  expect(css).toMatch(/\.sk-project-grid\s*\{[^}]*align-items:\s*stretch;[^}]*grid-auto-rows:\s*1fr;/u)
  expect(css).toMatch(/\.sk-project-card\s*\{[^}]*height:\s*100%;/u)
})

it('keeps each workspace sheet inset 8px through the shared frame with a 16px radius', async () => {
  const chromeCss = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(chromeCss).toContain(`html body[data-dsh-workspace-scene][data-dsh-workspace-nav-density] .pI_x6G_frame:has(> [data-shell-overlay]) {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 8px 8px 8px calc(var(--dsh-workspace-nav-width) + 8px) !important;`)
  expect(chromeCss).toContain(`html body[data-dsh-desktop-ui=dsh][data-dsh-workspace-scene] .dshModes {
  grid-column: main / extension;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  margin: 0;
  border: 0;
  border-radius: 16px;`)
  expect(chromeCss).not.toContain('margin: calc(8px - var(--dsh-workspace-bar)) 8px 8px 0;')
  const conversationCss = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
  expect(conversationCss).toContain(`html[data-platform=darwin][data-fullscreen=true] body[data-dsh-workspace-scene=chat] .dshModes > .dshWorkspaceModePicker {
  top: calc(anchor(top) - var(--dsh-workspace-bar) + 15px);
}`)
})

it('keeps macOS rail wider than traffic lights, outside the content sheet, and aligns the fullscreen header row', async () => {
  const chromeCss = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  const conversationCss = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
  const clientSource = await readFile('packages/dtt-desktop-ui/client.js', 'utf8')
  expect(chromeCss).toMatch(/html\[data-platform=darwin\]:not\(\[data-fullscreen=true\]\) body\[data-dsh-workspace-scene\] \{[\s\S]*?--dsh-workspace-compact-nav-width:\s*calc\(72px \* var\(--dsh-caption-scale, 1\)\);/u)
  expect(chromeCss).toMatch(/html\[data-platform=darwin\]\[data-fullscreen=true\] body\[data-dsh-workspace-scene\] \{[\s\S]*?--dsh-workspace-compact-nav-width:\s*calc\(72px \* var\(--dsh-caption-scale, 1\)\);/u)
  expect(chromeCss).not.toContain('margin-inline-start: 28px;')
  expect(chromeCss).not.toContain('margin-inline-start: 4px;')
  expect(chromeCss).toMatch(/\.dshWorkspaceRail \.dshWorkspaceRoute \{[\s\S]*?min-height:46px;[\s\S]*?font-size:10px;[\s\S]*?line-height:13px;/u)
  expect(chromeCss).toContain('.dshWorkspaceRail .dshWorkspaceRoute > :is(svg, img) { inline-size: 20px; block-size: 20px; }')
  expect(chromeCss).toContain('.dshWorkspaceRail .dshWorkspaceRouteLabel { max-width: 100%; font-size: 10px; line-height: 13px; }')
  expect(clientSource).toContain('const y = Math.max(rect.y, pickerBottom)')
  expect(clientSource).not.toContain('remotePage && macWindowed ? 0')
  expect(chromeCss).toContain(`html[data-platform=darwin] body[data-dsh-workspace-scene=chat] [data-dsh-sidebar-root] [class*="_topStrip"] {
  position: fixed;
  inset: 17px auto auto calc(var(--dsh-workspace-nav-width) + 14px) !important;
}`)
  expect(chromeCss).toContain(`html[data-platform=darwin] body[data-dsh-workspace-scene=chat] [data-dsh-sidebar-root] [data-sidebar-workspace-header] {
  top: 17px;
}`)
  expect(chromeCss).toContain(`html[data-platform=darwin][data-fullscreen=true] body[data-dsh-workspace-scene=chat] .pI_x6G_frame:not([data-sidebar-collapsed]) [data-dsh-sidebar-root] [class*="_topStrip"] {
  position: absolute !important;
  inset: 9px auto auto 14px !important;
}`)
  expect(chromeCss).toContain(`html[data-platform=darwin][data-fullscreen=true] body[data-dsh-workspace-scene=chat] .dshModes > .dshWorkspaceModePicker {
  top: 0 !important;
  height: 44px !important;
}`)
  expect(chromeCss).toMatch(/\.pI_x6G_frame\[data-sidebar-collapsed\] \[data-dsh-sidebar-root\] \[class\*="_topStrip"\],[\s\S]*?display:\s*none !important;/u)
  expect(conversationCss).toContain(`body[data-dsh-workspace-scene=chat] .wSkVaW_root[data-phase=active] .wSkVaW_composerSeat {
  --dsh-composer-card-max-width: var(--dsh-chat-content-width);
  padding-bottom: 8px;
  background: var(--dsh-work-paper);
}`)
  expect(conversationCss).toMatch(/body\[data-dsh-workspace-scene=chat\] \.dshWorkStatusTab \{[\s\S]*?height:\s*34px;[\s\S]*?padding:\s*0 12px;[\s\S]*?border-radius:\s*16px 16px 0 0;[\s\S]*?background:\s*color-mix\(in srgb, var\(--dsw-alias-label-primary\) 8%, var\(--dsh-work-paper\)\);/u)
  expect(conversationCss).toMatch(/body\[data-dsh-workspace-scene=chat\] \.dshWorkStatusTab::after \{[\s\S]*?inset:\s*100% 0 auto;[\s\S]*?height:\s*32px;[\s\S]*?background:\s*inherit;[\s\S]*?z-index:\s*-1;/u)
})

it('keeps the schedule page on the shared workspace main surface', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(css).toContain(`body[data-dsh-workspace-scene] [data-testid="task-manager-page"] .t-XoWW_pageHeading {`)
  expect(css).toContain('background: var(--dsh-workspace-main-surface);')
  expect(css).toContain('body[data-dsh-workspace-scene] .dshWorkContent :is(.t-XoWW_page, .t-XoWW_detail, .t-XoWW_saveFooter) {\n  background: var(--dsh-workspace-main-surface);\n}')
  expect(css).toContain('body[data-dsh-workspace-native=image] .dig-page {\n  background: var(--dsh-workspace-sidebar-surface);\n}')
  expect(css).toContain('body[data-dsh-workspace-native=image] .dig-studio > .dig-gallery-toggle-seat {\n  z-index: 21;\n}')
})

it('keeps the original plugin page sticky header without the scroll-linked bar wrapper', async () => {
  const surfaces = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(surfaces).toContain(`body[data-dsh-workspace-scene] [data-plugin-panel] > header[data-window-drag] {
  box-sizing: border-box;
  position: sticky;
  inset-block-start: 0;
  z-index: 2;
  padding-block-end: 12px;
  background: var(--dsw-alias-bg-layer-1);
}`)
  expect(surfaces).not.toContain('[data-plugin-panel] > div:first-child')
  const chrome = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(chrome).not.toContain('[data-plugin-bar]')
  expect(chrome).toContain(`html[data-platform=darwin] body[data-dsh-workspace-scene=workspace] .dshWorkContent [data-plugin-panel] > header[data-window-drag] {
  padding-block-start: 9px;
}`)
  const script = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.js', 'utf8')
  expect(script).not.toContain('data-plugin-bar')
})

it('bounds fixed navigation, account and sidebar fill above the shared bottom slot', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(css).toMatch(/\[data-shell-bottom\]\s*\{\s*anchor-name:\s*--dsh-workspace-bottom;/)
  const navigation = css.match(/\.dshWorkspaceRail,\.dshWorkspaceDirectory\s*\{([^}]+)\}/)?.[1]
  expect(navigation).toContain('inset-block-end: anchor(--dsh-workspace-bottom top, 0px)')
  const account = css.match(/\.dshWorkspaceAccount\[data-workspace-account-slot\]\s*\{([^}]+)\}/)?.[1]
  expect(account).toContain('inset-block-end: calc(anchor(--dsh-workspace-bottom top, 0px) + var(--dsh-workspace-account-bottom-inset))')
  expect(css).toContain('grid-area: 1 / content-start / 2 / main')
  expect(css).toContain('grid-area: 1 / main / 2 / end')
  expect(css).not.toContain('grid-area: 1 / navigation / -1 / content-start')
})

it('keeps the workspace navigation fixed compact without a collapse control', async () => {
  window.localStorage.setItem('dsh-desktop:workspace:compact', 'false')
  const snapshot = { mode: 'work', nativeWork: true, workspaceEntries: [pluginEntry] }
  const navigation = { navigate: vi.fn(), snapshot: () => snapshot }
  const Chrome = createWorkspaceChrome(React)
  const render = path => act(async () => root.render(React.createElement(Chrome, { path, navigation, theme, t: key => key })))
  await render('/')
  const toggle = container.querySelector('[data-workspace-sidebar-toggle]')
  const toolbar = container.querySelector('.dshWorkspaceToolbar')
  const rail = container.querySelector('.dshWorkspaceRail')
  const account = container.querySelector('[data-workspace-account-slot=compact]')
  const safeModeSeat = container.querySelector('#dsh-workspace-safe-mode-seat')
  const actions = toolbar.querySelector('[data-workspace-actions-slot]')
  const right = toolbar.querySelector('[data-workspace-right-sidebar-slot]')
  expect(toggle).toBeNull()
  expect(container.querySelector('.dshWorkspaceDirectory')).toBeNull()
  expect(account).not.toBeNull()
  expect(safeModeSeat?.parentElement).toBe(rail)
  expect(safeModeSeat?.dataset.compact).toBe('true')
  expect(actions).not.toBeNull()
  expect(right).not.toBeNull()
  const pluginAction = actions.appendChild(document.createElement('button'))
  const inspector = right.appendChild(document.createElement('button'))
  const runAction = vi.fn(), openInspector = vi.fn()
  pluginAction.addEventListener('click', runAction)
  inspector.addEventListener('click', openInspector)
  expect(rail.hasAttribute('inert')).toBe(false)
  const chat = rail.querySelector('[data-workspace-route="/chat"]')
  chat.focus()
  await act(async () => chat.click())
  expect(navigation.navigate).toHaveBeenLastCalledWith('/chat')
  await render('/chat')
  expect(toolbar.querySelector('[data-workspace-session-toolbar]')).toBeNull()
  expect(toolbar.querySelector('[data-workspace-actions-slot]')).toBe(actions)
  expect(toolbar.querySelector('[data-workspace-right-sidebar-slot]')).toBe(right)
  toolbar.querySelector('[data-workspace-actions-slot] button').click()
  toolbar.querySelector('[data-workspace-right-sidebar-slot] button').click()
  expect(runAction).toHaveBeenCalledOnce()
  expect(openInspector).toHaveBeenCalledOnce()
  expect(container.querySelector('[data-workspace-account-slot=compact]')).toBe(account)
  chat.focus()
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backslash', metaKey: true, cancelable: true })))
  expect(document.activeElement).toBe(chat)
  expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
  expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  rail.querySelector('[data-workspace-route="/plugins"]').click()
  expect(navigation.navigate).toHaveBeenLastCalledWith('/plugins')
  await render('/plugins')
  expect(rail.hasAttribute('inert')).toBe(false)
  expect(toolbar.querySelector('[data-workspace-session-toolbar]')).toBeNull()
  await act(async () => root.unmount())
  expect(document.body.hasAttribute('data-dsh-workspace-scene')).toBe(false)
  root = createRoot(container)
  await render('/')
  expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
})

it('keeps a single Safe Mode seat on the fixed compact rail', async () => {
  const Chrome = createWorkspaceChrome(React)
  const snapshot = { connected: true, workspaceEntries: [pluginEntry], navigation: { entries: [] } }
  const navigation = { navigate: vi.fn(), subscribe: () => () => {}, snapshot: () => snapshot }
  await act(async () => root.render(React.createElement(Chrome, { path: '/chat', navigation, t: key => key })))
  const seats = container.querySelectorAll('#dsh-workspace-safe-mode-seat')
  expect(seats).toHaveLength(1)
  expect(seats[0].dataset.compact).toBe('true')
  expect(seats[0].parentElement.matches('[inert], [aria-hidden=true]')).toBe(false)
  expect(seats[0].parentElement.classList.contains('dshWorkspaceRail')).toBe(true)
})

it('shows the brand without a home action and keeps native and enterprise destinations accessible', async () => {
  const Chrome = createWorkspaceChrome(React)
  const navigate = vi.fn()
  const entries = ['knowledge', 'channel', 'apps', 'capabilities', 'square']
    .map(id => ({ id, label: id, path: `/${id}`, active: false, primary: true }))
  const snapshot = { connected: true, navigation: { entries }, workspaceEntries: [pluginEntry] }
  await act(async () => root.render(React.createElement(Chrome, {
    path: '/', navigation: { navigate, snapshot: () => snapshot }, theme, t: key => key
  })))
  const visible = container.querySelector('.dshWorkspaceRail')
  expect(container.querySelector('.dshWorkspaceDirectory')).toBeNull()
  expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  expect([...visible.querySelectorAll('[data-workspace-route]')].map(button => button.dataset.workspaceRoute))
    .toEqual(['/chat', '/knowledge', '/channel', '/plugins', '/apps', '/capabilities'])
  const brand = visible.querySelector('.dshWorkspaceNavBrand')
  expect(brand.closest('button, a, [role=button], [tabindex]')).toBeNull()
  expect(brand.querySelector('img').getAttribute('src')).toBe('/desktop-workspace/luokui-ai-logo.png')
  expect(brand.textContent).toBe('')
  expect(visible.querySelector('[data-workspace-route="/"]')).toBeNull()
  brand.click()
  expect(navigate).not.toHaveBeenCalled()
  expect(container.querySelector('.dshWorkspaceToolbar [aria-label=home]')).toBeNull()
})

it('keeps the signed-in rail in the desktop language across late web navigation reports', async () => {
  const Chrome = createWorkspaceChrome(React, {
    Tooltip: ({ children, label }) => React.createElement('div', null, children, label)
  })
  const zh = { menuKnowledge: '知识', menuSubscriptions: '订阅', menuApps: '应用', menuSkills: '技能' }
  const en = { menuKnowledge: 'Knowledge', menuSubscriptions: 'Subscriptions', menuApps: 'Apps', menuSkills: 'Skills' }
  const report = (labels, skills = 'capabilities') => ({
    connected: true,
    navigation: { entries: ['knowledge', 'channel', 'apps', skills].map((id, index) => ({ id, label: labels[index] })) }
  })
  let snapshot = report(['知识', '订阅', '应用', '技能'])
  const navigation = { snapshot: () => snapshot, openRemoteModule: vi.fn() }
  const render = async (copy, expected) => {
    await act(async () => root.render(React.createElement(Chrome, {
      path: '/chat', navigation, t: key => copy[key] ?? key
    })))
    const buttons = [...container.querySelectorAll('[data-workspace-kind="remote"]')]
    expect.soft(buttons.map(button => button.getAttribute('aria-label'))).toEqual(expected)
    expect.soft(buttons.map(button => button.querySelector('.dshWorkspaceRouteLabel').textContent)).toEqual(expected)
    expect.soft(buttons.map(button => button.parentElement.querySelector('[data-workspace-rail-hint]').textContent)).toEqual(expected)
  }
  await render(zh, ['知识', '订阅', '应用', '技能'])
  await render(en, ['Knowledge', 'Subscriptions', 'Apps', 'Skills'])
  snapshot = report(['Knowledge', 'Channel', 'Apps', 'Skills'])
  await render(zh, ['知识', '订阅', '应用', '技能'])
  snapshot = report(['企业知识库', 'Subscriptions', 'Apps for teams', 'Skills'], 'skills')
  await render(zh, ['企业知识库', '订阅', 'Apps for teams', '技能'])
  container.querySelector('[data-workspace-route="/skills"]').click()
  expect(navigation.openRemoteModule).toHaveBeenCalledWith('skills')
})

it('keeps plugin labels on the compact rail and exposes them through native tooltips', async () => {
  vi.stubGlobal('matchMedia', query => ({ matches: query === '(any-hover: hover)' }))
  const Tooltip = await installedWorkspaceTooltip(disposers)
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  const Chrome = createWorkspaceChrome(React, { Tooltip })
  const plugin = { ...pluginEntry, label: '代码审查与团队协作工作台' }
  const snapshot = { connected: true, workspaceEntries: [plugin],
    navigation: { entries: [{ id: 'apps', label: '企业应用与项目管理中心' }] } }
  const navigation = { snapshot: () => snapshot, navigate: vi.fn() }
  await act(async () => root.render(React.createElement(Chrome, {
    path: '/chat', navigation, t: key => ({ menuChat: '对话', menuPlugins: '插件', menuApps: '应用' })[key] ?? key
  })))
  const rail = container.querySelector('.dshWorkspaceRail')
  expect(css).not.toContain('.dshWorkspaceRail .dshWorkspaceRoute:hover::after')
  expect(css).not.toContain('anchor-name: --dsh-rail-item')
  expect(css).toContain('body[data-dsh-rail-hint-native] [role=tooltip][data-portal]:has([data-workspace-rail-hint]) {\n  opacity: 0 !important;\n  animation: none !important;\n}')
  expect(css).toContain('[role=tooltip][data-portal]:has([data-workspace-rail-hint])::after')
  expect(css).toContain('transform: translateY(-50%) rotate(45deg);')
  expect(css).toContain('background: var(--dsw-alias-bg-layer-3);')
  expect(css).toContain('border: 1px solid var(--dsw-alias-border-l3);')
  expect(css).toContain('border-left: 1px solid var(--dsw-alias-border-l3);')
  expect(css).toContain('border-bottom: 1px solid var(--dsw-alias-border-l3);')
  for (const [path, label] of [['/chat', '对话'], ['/plugins', '代码审查与团队协作工作台'], ['/apps', '企业应用与项目管理中心']]) {
    const button = rail.querySelector(`[data-workspace-route="${path}"]`)
    expect(button.getAttribute('aria-label')).toBe(label)
    expect(button.querySelector('.dshWorkspaceRouteLabel')?.textContent).toBe(label)
    expect(button.hasAttribute('title')).toBe(false)
    await act(async () => button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })))
    await act(async () => button.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse' })))
  }
  const button = rail.querySelector('[data-workspace-route="/apps"]')
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    button.focus()
  })
  await act(async () => button.blur())
  await act(async () => button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })))
  expect(document.body.querySelector('[data-workspace-rail-hint]')).not.toBeNull()
  expect(container.querySelector('.dshWorkspaceDirectory')).toBeNull()
})

it('uses the demo plugin glyph and draws the chat sidebar seam without dividing the rail', async () => {
  const icons = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-icons.svg', 'utf8')
  expect(icons).toContain('M5.5 8H18.5V12C18.5 14.95 16.1 17.35 13.15 17.35H10.85C7.9 17.35 5.5 14.95 5.5 12V8Z')
  expect(icons).toContain('<circle cx="12" cy="12.2" r="1.55" fill="currentColor"/>')
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(css).toMatch(/html body\[data-dsh-workspace-scene=chat\]\[data-dsh-workspace-nav-density\] \.pI_x6G_sidebarCol \[data-dsh-sidebar-root\]\s*\{[^}]*border-inline-start:\s*1px solid color-mix\(in srgb, var\(--dsw-alias-border-l2\) 70%, transparent\);/u)
  const conversationCss = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
  expect(conversationCss).toContain('anchor-name: --dsh-workspace-mode-row;')
  expect(conversationCss).toMatch(/body\[data-dsh-workspace-scene=chat\] \.dshModes #dsh-panel-work \[data-sidebar-right-expand\]\s*\{\s*position:\s*static;\s*z-index:\s*auto;\s*-webkit-app-region:\s*no-drag;\s*\}/u)
})

it('uses the demo rail glyphs and paired Bot avatars', async () => {
  const icons = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-icons.svg', 'utf8')
  for (const path of [
    'M3.2 6.2C3.2 4.55 4.55 3.2 6.2 3.2H17.8C19.45 3.2 20.8 4.55 20.8 6.2V14.4',
    'M9 4.2V19.8M15 4.2V19.8',
    'M3.8 16.6L8.7 11.5C9.28 10.9 10.24 10.9 10.82 11.5L14.1 14.9',
    'M19.8 10A8.2 8.2 0 1 0 17.3 18.2',
    'M12 5.6C9.9 4.2 6.8 3.8 3.6 4.45C3.15 4.54 2.8 4.94 2.8 5.4V17.9',
    'M7.9 8.6C12.1 8.6 15.5 12 15.5 16.2',
    'M10.4 2.8L12.45 8.55L18.2 10.6L12.45 12.65L10.4 18.4',
  ]) expect(icons).toContain(path)
  const hero = await readFile('packages/dtt-desktop-ui/workspace/components/workspace/hero-agents.tsx', 'utf8')
  expect(hero).toContain('INITIAL_AGENTS[3]')
  expect(hero).toContain('INITIAL_AGENTS[2]')
  expect(hero).toContain('dshWorkspaceBotRailCompanion')
  const heroCss = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-hero-agents.css', 'utf8')
  expect(heroCss).toContain('.dshWorkspaceBotRailPrimary')
  expect(heroCss).toContain('.dshWorkspaceBotRailCompanion')
  expect(heroCss).toContain('.dshWorkspaceRoute[aria-current="page"] .dshWorkspaceBotRailCompanion')
})

it('marks native plugin headers as macOS drag regions and releases them while a modal is open', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  const dragRule = css.match(/html\[data-platform=darwin\]:not\(\[data-fullscreen=true\]\) body\[data-dsh-workspace-scene=workspace\] \.dshWorkContent :is\([\s\S]*?\)\s*\{\s*-webkit-app-region:\s*drag;\s*\}/u)?.[0] ?? ''
  expect(dragRule).toContain('.dig-studio-crumb,')
  expect(dragRule).toContain('.dig-wall-head:not(.dig-panel-actions),')
  expect(dragRule).toContain('.cwl-conversation-header,')
  expect(dragRule).toContain('.sk-demo-header,')
  const modalRule = css.match(/html\[data-platform=darwin\]\[data-dsh-modal-open\] body\[data-dsh-workspace-scene=workspace\] \.dshWorkContent :is\([\s\S]*?\)\s*\{\s*-webkit-app-region:\s*no-drag;\s*\}/u)?.[0] ?? ''
  expect(modalRule).toContain('.sk-demo-header,')
})

it('raises the workspace sheet above the rail while a plugin dialog or drawer mask is present', async () => {
  const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
  expect(css).toMatch(/html\[data-dsh-modal-open\] body\[data-dsh-workspace-scene=workspace\] \.dshModes,[\s\S]*?z-index:\s*40;/u)
})

it('toggles the rail theme with the circular view-transition reveal', async () => {
  let current = 'light'
  const themeStore = {
    subscribe: () => () => {},
    snapshot: () => current,
    set: vi.fn(mode => { current = mode })
  }
  let finish
  const finished = new Promise(resolve => { finish = resolve })
  const startViewTransition = vi.fn(update => {
    update()
    return { ready: Promise.resolve(), finished }
  })
  document.startViewTransition = startViewTransition
  try {
    const Chrome = createWorkspaceChrome(React)
    await act(async () => root.render(React.createElement(Chrome, {
      path: '/plugins',
      navigation: { navigate: vi.fn() },
      theme: themeStore,
      t: key => ({ dark: 'switchDark', light: 'switchLight' })[key] ?? key
    })))
    const toggle = container.querySelector('[data-workspace-theme-toggle]')
    expect(toggle?.getAttribute('aria-label')).toBe('switchDark')
    expect(toggle?.getAttribute('aria-pressed')).toBe('false')
    await act(async () => {
      toggle.click()
      await Promise.resolve()
    })
    expect(startViewTransition).toHaveBeenCalledOnce()
    expect(themeStore.set).toHaveBeenCalledWith('dark')
    expect(document.documentElement.classList.contains('theme-transitioning')).toBe(true)
    expect(document.getElementById('dsh-workspace-theme-transition-style')?.textContent)
      .toContain('dsh-workspace-theme-mask-reveal')
    finish()
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(document.documentElement.classList.contains('theme-transitioning')).toBe(false)
    expect(document.getElementById('dsh-workspace-theme-transition-style')).toBeNull()
  } finally {
    delete document.startViewTransition
    document.documentElement.classList.remove('theme-transitioning')
    document.getElementById('dsh-workspace-theme-transition-style')?.remove()
  }
})

it('restores the chat submenu collapse control and its expander without auto-expanding', async () => {
  const frame = document.body.appendChild(document.createElement('div'))
  frame.className = 'pI_x6G_frame'
  frame.setAttribute('data-sidebar-collapsed', '')
  const sidebar = frame.appendChild(document.createElement('div'))
  sidebar.setAttribute('data-dsh-sidebar-root', '')
  const hostToggle = sidebar.appendChild(document.createElement('button'))
  hostToggle.setAttribute('data-dsh-sidebar-toggle', '')
  const toggleSidebar = vi.fn()
  hostToggle.addEventListener('click', toggleSidebar)
  try {
    const Chrome = createWorkspaceChrome(React)
    await act(async () => root.render(React.createElement(Chrome, {
      path: '/chat', navigation: { navigate: vi.fn() }, theme, t: key => key
    })))
    expect(toggleSidebar).not.toHaveBeenCalled()
    const expander = container.querySelector('[data-workspace-chat-sidebar-expand]')
    expect(expander?.getAttribute('aria-label')).toBe('chatSidebarExpand')
    await act(async () => expander.click())
    expect(toggleSidebar).toHaveBeenCalledOnce()
    const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    expect(css).toContain('body[data-dsh-workspace-scene=chat] .pI_x6G_frame[data-sidebar-collapsed] .dshWorkspaceChatSidebarExpand { display: inline-grid; }')
  } finally {
    frame.remove()
  }
})

it('keeps the compact rail free of dividers and retains full labels', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const sessions = document.body.appendChild(document.createElement('aside'))
  sessions.className = 'pI_x6G_sidebarCol'
  sessions.innerHTML = '<div data-dsh-sidebar-root></div>'
  try {
    const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    sheet.textContent = css.replaceAll('::after', ' > [data-test-after]')
    const entries = [
      { id: 'apps', path: '/apps', label: '企业应用与团队项目管理工作空间' },
      { id: 'knowledge', path: '/knowledge', label: 'Enterprise knowledge and project management' }
    ]
    const snapshot = { connected: true, navigation: { entries } }
    const navigation = { navigate: vi.fn(), snapshot: () => snapshot }
    const Chrome = createWorkspaceChrome(React)
    await act(async () => root.render(React.createElement(Chrome, { path: '/chat', navigation, t: key => key })))
    const nav = container.querySelector('.dshWorkspaceRail')
    expect(container.querySelector('.dshWorkspaceDirectory')).toBeNull()
    const edge = getComputedStyle(nav)
    expect(edge.borderRightStyle).toBe('none')
    expect(edge.borderInlineEnd).not.toMatch(/\bsolid\b/u)
    const probe = nav.appendChild(document.createElement('i'))
    probe.dataset.testAfter = ''
    const line = getComputedStyle(probe)
    expect(line.content).toBe('none')
    expect(line.display).toBe('none')
    expect(getComputedStyle(nav.querySelector('nav')).overflow).toContain('hidden')
    for (const { path, label } of entries) {
      const button = nav.querySelector(`[data-workspace-route="${path}"]`)
      expect(button.getAttribute('aria-label')).toBe(label)
      expect(button.title).toBe(label)
      expect(button.querySelector('.dshWorkspaceRouteLabel')?.textContent).toBe(label)
    }
  } finally {
    sessions.remove()
    sheet.remove()
  }
})

it('keeps navigation seams free of dividers across chat and plugin surfaces', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const content = document.body.appendChild(document.createElement('main'))
  try {
    const css = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    sheet.textContent = css.replaceAll('::after', ' > [data-test-after]')
    const Chrome = createWorkspaceChrome(React)
    const navigate = path => act(async () => root.render(React.createElement(Chrome, {
      path, native: path === '/plugins' || plugins.some(plugin => plugin.path === path),
      navigation: { navigate: vi.fn() }, t: key => key
    })))
    await navigate('/')
    for (const nav of container.querySelectorAll('aside')) {
      nav.appendChild(document.createElement('i')).dataset.testAfter = ''
    }
    const divided = () => {
      const probe = container.querySelector('aside:not([inert]) > [data-test-after]')
      return /^['"]{2}$/u.test(getComputedStyle(probe).content)
    }
    expect(divided()).toBe(false)
    await navigate('/chat')
    content.innerHTML = '<aside class="pI_x6G_sidebarCol"><div data-dsh-sidebar-root></div></aside>'
    expect(divided()).toBe(false)
    for (const path of ['/plugins', '/', '/chat']) {
      await navigate(path)
      expect(divided()).toBe(false)
    }
    for (const plugin of plugins) {
      content.innerHTML = plugin.html ?? '<div class="bt-side"></div>'
      if (plugin.surface === 'agents') {
        content.className = 'bt-leftcol'
        content.dataset.left = 'open'
      }
      await navigate(plugin.path)
      expect(divided()).toBe(false)
    }
    const surfaces = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8')
    expect(surfaces).toContain('border-inline-start-color: transparent;')
    expect(surfaces).toMatch(/\.sk-workspace-layout \.sk-page[^}]*border-start-start-radius:\s*16px;/u)
    expect(surfaces).toContain('border-end-start-radius: 16px;')
  } finally {
    content.remove()
    sheet.remove()
  }
})

it('keeps the same navigation column and selected width on chat, panels and template pages', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    frame.className = 'pI_x6G_frame'
    frame.innerHTML = '<main></main><div data-shell-overlay></div>'
    const pluginArea = frame.querySelector('main')
    sheet.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    // Use the published plugin selectors, with CSS nesting expanded for jsdom.
    for (const plugin of plugins) {
      const owner = `body[data-dsh-workspace-scene=workspace][data-dsh-workspace-native=${plugin.surface}]:has(${plugin.selector})`
      const targets = plugin.surface === 'agents'
        ? '.dshWorkspaceDirectory, .dshWorkspaceRail, [data-workspace-account-slot]' : '.dshWorkspaceDirectory, .dshWorkspaceRail'
      sheet.append(`${owner} { --dsh-workspace-track: 0px; }
        ${owner} :is(${targets}) { display: none; }
        body[data-dsh-workspace-native=${plugin.surface}]:has(${plugin.accountSelector ?? plugin.selector}) [data-workspace-account-slot] { display: none; }`)
    }
    const Chrome = createWorkspaceChrome(React)
    const navigation = { navigate: vi.fn() }
    const render = (path, native = false) => act(async () => root.render(React.createElement(Chrome, {
      path, native, navigation, theme, t: key => key
    })))
    const track = () => {
      const style = getComputedStyle(document.body)
      const width = style.getPropertyValue('--dsh-workspace-nav-width').trim()
      return width.replace(/var\((--[\w-]+)\)/u, (_, property) => style.getPropertyValue(property).trim())
    }
    await render('/')
    const rail = container.querySelector('.dshWorkspaceRail')
    const account = container.querySelector('[data-workspace-account-slot]')
    const accountButton = account.appendChild(document.createElement('button'))
    accountButton.textContent = 'Account'
    const openAccount = vi.fn()
    accountButton.addEventListener('click', openAccount)
    const compactTrack = track()
    expect(compactTrack.replace(/\s/gu, '')).toBe('calc(72px*var(--dsh-caption-scale,1))')
    expect(container.querySelector('.dshWorkspaceDirectory')).toBeNull()
    expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()

    for (const path of ['/chat', '/plugins', ...plugins.map(plugin => plugin.path), '/templates/finance', '/']) {
      const plugin = plugins.find(entry => entry.path === path)
      pluginArea.innerHTML = plugin?.html ?? ''
      if (plugin?.surface === 'agents') frame.dataset.luokuiTeam = 'sidebar-frame'
      else delete frame.dataset.luokuiTeam
      await render(path, Boolean(plugin) || path === '/plugins')
      expect(container.querySelector('.dshWorkspaceDirectory')).toBeNull()
      expect(container.querySelector('.dshWorkspaceRail')).toBe(rail)
      expect(container.querySelector('[data-workspace-account-slot]')).toBe(account)
      expect(rail.hasAttribute('inert')).toBe(false)
      expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
      expect(document.body.dataset.dshWorkspaceDensity).toBe(plugin?.legacyDensity)
      expect(track()).toBe(compactTrack)
      expect(Boolean(container.querySelector('.dshModeDragHole'))).toBe(path === '/chat')
      expect(Boolean(container.querySelector('.dshHeaderDragHole'))).toBe(path === '/chat')
      expect(getComputedStyle(frame).gridTemplateColumns.match(/\[[\w-]+\]/gu))
        .toEqual(['[content-start]', '[main]', '[extension]', '[end]'])
      expect(rail.hasAttribute('aria-hidden')).toBe(false)
      expect(getComputedStyle(rail).visibility).toBe('visible')
      expect(getComputedStyle(rail).display).toBe('flex')
      expect(getComputedStyle(account).display).not.toBe('none')
      if (plugin) {
        expect(document.body.dataset.dshWorkspaceNative).toBe(plugin.surface)
        expect(document.body.matches(`:has(${plugin.selector})`)).toBe(true)
        accountButton.click()
        expect(openAccount).toHaveBeenCalledOnce()
        openAccount.mockClear()
      }
      const chatLink = rail.querySelector('[data-workspace-route="/chat"]')
      chatLink.focus()
      expect(document.activeElement).toBe(chatLink)
      chatLink.click()
      expect(navigation.navigate).toHaveBeenLastCalledWith('/chat')
    }
  } finally {
    sheet.remove()
    frame.remove()
  }
})

it.each(plugins.filter(plugin => plugin.surface !== 'agents'))('changes only the global navigation width on the published $surface plugin', async plugin => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const pane = document.body.appendChild(document.createElement('div'))
  const mutations = []
  const observer = new MutationObserver(records => mutations.push(...records.map(record => record.attributeName)))
  try {
    sheet.textContent = `
      .dig-project-nav, .cwl-projects, .sk-workspace-layout > [data-luokui-board-nav] { width: 240px; }
      body[data-dsh-workspace-native=image][data-dsh-workspace-density=compact] .dig-project-nav {
        width: 0; visibility: hidden; pointer-events: none;
      }
      .sk-workspace-layout > [data-luokui-board-nav] { visibility: hidden; pointer-events: none; }
      body[data-dsh-workspace-native=board][data-dsh-workspace-density=expanded] .sk-workspace-layout > [data-luokui-board-nav] {
        visibility: visible; pointer-events: auto;
      }`
    sheet.append(await readFile('packages/dtt-desktop-ui/workspace/static/workspace-plugin-surfaces.css', 'utf8'))
    pane.innerHTML = plugin.html
    const sidebar = pane.querySelector('aside') ?? pane
    const surface = pane.querySelector(plugin.surfaceSelector)
    const button = surface.appendChild(document.createElement('button'))
    button.textContent = 'Project action'
    const Chrome = createWorkspaceChrome(React)
    await act(async () => root.render(React.createElement(Chrome, {
      path: plugin.path, native: true, navigation: { navigate: vi.fn() }, theme, t: key => key
    })))
    expect(document.body.dataset.dshWorkspaceDensity).toBe(plugin.legacyDensity)
    expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
    observer.observe(document.body, {
      attributes: true, attributeFilter: ['data-dsh-workspace-scene', 'data-dsh-workspace-native', 'data-dsh-workspace-density']
    })
    button.focus()
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'Backslash', metaKey: true, cancelable: true
    })))
    expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
    expect(document.body.dataset.dshWorkspaceDensity).toBe(plugin.legacyDensity)
    expect(document.activeElement).toBe(button)
    const style = getComputedStyle(sidebar)
    const width = style.width.replace(/var\((--[\w-]+)\)/u, (_, property) => style.getPropertyValue(property).trim())
    expect(width).toBe(plugin.surface === 'code' ? '276px' : '240px')
    expect(style.getPropertyValue('anchor-name')).toBe('--dsh-workspace-list')
    const surfaceStyle = getComputedStyle(surface)
    expect(parseFloat(surfaceStyle.borderTopLeftRadius || surfaceStyle.borderRadius)).toBe(0)
    expect(surfaceStyle.boxShadow).toBe('none')
    expect(style.visibility).toBe('visible')
    expect(style.pointerEvents).not.toBe('none')
    expect(mutations).toEqual([])
    if (plugin.surface === 'code') {
      button.addEventListener('click', () => { sidebar.hidden = !sidebar.hidden })
      await act(async () => button.click())
      expect(sidebar.hidden).toBe(true)
    }
  } finally {
    observer.disconnect()
    pane.remove()
    sheet.remove()
  }
})

it('keeps the Team route on the compact rail without a caption navigation toggle', async () => {
  const Chrome = createWorkspaceChrome(React)
  const navigation = { navigate: vi.fn() }
  const render = (path, native = false) => act(async () => root.render(React.createElement(Chrome, {
    path, native, navigation, t: key => key
  })))
  await render('/multi-agent-chat', true)
  const toggle = container.querySelector('[data-workspace-sidebar-toggle]')
  const rail = container.querySelector('.dshWorkspaceRail')
  expect(toggle).toBeNull()
  expect(container.querySelector('.dshWorkspaceDirectory')).toBeNull()
  expect(document.body.dataset.dshWorkspaceDensity).toBe('expanded')
  expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
  expect(rail.hasAttribute('inert')).toBe(false)
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', {
    code: 'Backslash', metaKey: true, cancelable: true
  })))
  expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
  expect(document.body.dataset.dshWorkspaceDensity).toBe('expanded')
  expect(rail.hasAttribute('inert')).toBe(false)
})

it('keeps the Team conversation and window canvas on the current theme when the plugin overrides the base color', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const team = document.body.appendChild(document.createElement('aside'))
  const frame = document.body.appendChild(document.createElement('main'))
  try {
    const sheets = await Promise.all(['workspace-chrome', 'workspace-plugin-surfaces'].map(name =>
      readFile(`packages/dtt-desktop-ui/workspace/static/${name}.css`, 'utf8')))
    style.textContent = `
      :root { --dsw-alias-bg-layer-1: #ffffff; --color-background-full: #ffffff; --dsh-workspace-main-surface: #ffffff; }
      body[data-ds-dark-theme] { --dsw-alias-bg-layer-1: #232324; --color-background-full: #232324; --dsh-workspace-main-surface: #232324; }
      body[data-dsh-workspace-native=agents] { --dsw-alias-bg-base: #f7f7f7; }
      .bt-leftcol, .bt-side { border-radius: 16px; }` + sheets.join('\n')
    team.className = 'bt-leftcol'
    team.dataset.left = 'open'
    team.innerHTML = '<div class="bt-side"></div>'
    frame.className = 'pI_x6G_frame'
    frame.innerHTML = `
      <div class="dshModes"><section data-dsh-team-workspace>
        <main data-dsh-team-chat><header class="bt-head"></header></main>
      </section></div><div data-shell-overlay></div>`
    document.body.dataset.dshDesktopUi = 'dsh'
    const Chrome = createWorkspaceChrome(React)
    await act(async () => root.render(React.createElement(Chrome, {
      path: '/multi-agent-chat', native: true, navigation: { navigate: vi.fn() }, theme, t: key => key
    })))
    for (const docked of ['open', 'rail']) {
      team.dataset.left = docked
      for (const edge of [team, team.firstElementChild]) {
        expect(parseFloat(getComputedStyle(edge).borderRadius)).toBe(16)
      }
    }
    // jsdom cascades custom properties but keeps var() in the background shorthand.
    // Every referenced theme token is defined in this fixture, including the plugin override.
    const background = element => {
      const style = getComputedStyle(element)
      let fill = style.background
      for (let depth = 0; fill.startsWith('var(') && depth < 5; depth++) {
        const property = fill.match(/^var\((--[\w-]+)/u)[1]
        fill = style.getPropertyValue(property).trim()
      }
      return fill
    }
    for (const dark of [false, true]) {
      document.body.toggleAttribute('data-ds-dark-theme', dark)
      for (const surface of [frame, frame.querySelector('.dshModes')]) {
        expect(getComputedStyle(surface).getPropertyValue('--dsw-alias-bg-base').trim()).toBe('#f7f7f7')
        expect(background(surface)).toBe(surface === frame ? '#f7f7f7' : dark ? '#232324' : '#ffffff')
      }
      // The plugin owns the conversation card surface; the shell must not repaint it.
      expect(background(frame.querySelector('[data-dsh-team-chat]'))).toBe('')
    }
  } finally {
    style.remove()
    team.remove()
    frame.remove()
    delete document.body.dataset.dshDesktopUi
    document.body.removeAttribute('data-ds-dark-theme')
  }
})

it('gives the Windows workspace list fade the desktop sidebar surface', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const fixture = document.body.appendChild(document.createElement('div'))
  const root = document.documentElement
  try {
    style.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    document.body.dataset.dshWorkspaceScene = 'chat'
    fixture.innerHTML = `
      <div class="dshChatWorkspaceList"><span class="bhn1Oq_fade"></span></div>
      <span class="bhn1Oq_fade"></span>`
    const fill = element => getComputedStyle(element).getPropertyValue('--dsw-specific-sidebar-fill')
    const fade = fixture.querySelector('.dshChatWorkspaceList .bhn1Oq_fade')
    root.setAttribute('data-windows-titlebar', '')
    expect(fill(fade)).toBe('var(--dsh-workspace-sidebar-surface)')
    expect(fill(fixture.lastElementChild)).toBe('')
    root.removeAttribute('data-windows-titlebar')
    expect(fill(fade)).toBe('')
  } finally {
    root.removeAttribute('data-windows-titlebar')
    delete document.body.dataset.dshWorkspaceScene
    fixture.remove()
    style.remove()
  }
})

it('normalizes hosted outline icons only inside workspace routes', async () => {
  const style = document.head.appendChild(document.createElement('style'))
  const sprite = document.body.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
  try {
    style.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    expect(style.textContent).toMatch(/\.dshWorkspaceRail \.dshWorkspaceRoute > :not\(svg\) svg\s*\{\s*inline-size:\s*19px;\s*block-size:\s*19px;/u)
    expect(style.textContent).toMatch(/:is\(\.dshWorkspaceRail,\.dshWorkspaceDirectory\) \.dshWorkspaceRoute svg\[data-icon\]\s*\{\s*stroke-width:\s*1\.35;/u)
    sprite.innerHTML = `<symbol id="thin-icon" viewBox="0 0 16 16" fill="none" stroke-width="1">
      <path vector-effect="non-scaling-stroke" d="M0 0h10v10z" stroke="currentColor"></path>
    </symbol>`
    const Chrome = createWorkspaceChrome(React, vi.fn())
    const snapshot = {
      workspaceEntries: [{
        id: 'custom', kind: 'panel', route: '/plugins', panelId: 'plugins', label: 'Plugins',
        renderGlyph: () => React.createElement('svg', { 'data-icon': 'thin-icon' },
          React.createElement('use', { href: '#thin-icon' }))
      }]
    }
    const render = () => act(async () => root.render(React.createElement(Chrome, {
      path: '/', navigation: { navigate: vi.fn(), snapshot: () => snapshot }, theme, t: key => key
    })))
    await render()
    await render()
    const use = container.querySelector('.dshWorkspaceRail [data-workspace-route="/plugins"] use')
    expect(use.getAttribute('href')).toBe('#thin-icon-rail-normalized')
    expect(document.getElementById('thin-icon-rail-normalized-rail-normalized')).toBeNull()
    const normalized = document.getElementById('thin-icon-rail-normalized')
    expect(normalized?.getAttribute('stroke-width')).toBeNull()
    expect(normalized?.querySelector('[stroke-width]')).toBeNull()
    expect(normalized?.querySelector('[vector-effect]')).toBeNull()
    const original = document.getElementById('thin-icon')
    expect(original?.getAttribute('stroke-width')).toBe('1')
    expect(original?.querySelector('[vector-effect]')).not.toBeNull()
  } finally {
    sprite.remove()
    style.remove()
  }
})

it('removes redundant toolbar titles and keeps template parent navigation', async () => {
  const Chrome = createWorkspaceChrome(React, vi.fn())
  const navigate = vi.fn()
  const mount = path => act(async () => root.render(React.createElement(Chrome, { path,
    navigation: { navigate }, theme, t: key => key })))
  await mount('/templates/finance')
  expect(container.querySelector('.dshWorkspaceRail [data-workspace-route="/chat"]')).not.toBeNull()
  container.querySelector('.dshWorkspaceToolbar [aria-label="templates"]').click()
  expect(navigate).toHaveBeenCalledWith('/templates')
  expect(container.querySelector('.dshWorkspaceRail [aria-current]')).toBeNull()
  await mount('/admin/models')
  expect(container.querySelector('.dshWorkspaceRail [aria-current]')).toBeNull()
  expect(container.querySelector('.dshWorkspaceToolbar').textContent).not.toContain('admin')
  expect(workspaceScene('/chat')).toBe('chat')
})

it('accepts a remapped shortcut and rejects unrelated shortcuts and modifiers', () => {
  const event = { code: 'KeyB', ctrlKey: false, altKey: true, shiftKey: false, metaKey: true }
  const binding = { code: 'KeyB', modifiers: ['meta', 'alt'] }
  expect(sidebarShortcut(event, binding, true)).toBe(true)
  expect(sidebarShortcut({ ...event, shiftKey: true }, binding, true)).toBe(false)
  expect(sidebarShortcut({ ...event, isComposing: true }, binding, true)).toBe(false)
  expect(sidebarShortcut({ ...event, code: 'Backslash', altKey: false, ctrlKey: true, metaKey: false }, undefined, false)).toBe(true)
})

it('keeps the session column at its own width with a separated toolbar and rounded conversation surfaces', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  const frame = document.body.appendChild(document.createElement('div'))
  try {
    const sheets = await Promise.all(['workspace-chrome', 'work-conversation'].map(name =>
      readFile(`packages/dtt-desktop-ui/workspace/static/${name}.css`, 'utf8')))
    sheet.textContent = sheets.join('\n')
    frame.className = 'pI_x6G_frame'
    // Harness wraps slot components in a display:contents provider.
    frame.innerHTML = `
      <div class="pI_x6G_sidebarCol"><div data-slot="sidebar" style="display:contents">
        <div data-dsh-sidebar-root><button>New session</button></div>
      </div></div>
      <div class="dshModes">
        <section id="dsh-panel-chat"></section>
        <section id="dsh-panel-work"><div class="pI_x6G_centerCol"></div></section>
      </div><div data-shell-overlay></div>`
    const nativeColumn = frame.querySelector('[data-dsh-sidebar-root]')
    const Chrome = createWorkspaceChrome(React, vi.fn())
    const navigation = { navigate: vi.fn(), openDesktop: vi.fn() }
    await act(async () => root.render(React.createElement(Chrome, { path: '/', navigation, theme, t: key => key })))
    expect(getComputedStyle(nativeColumn).display).toBe('none')
    await act(async () => root.render(React.createElement(Chrome, { path: '/chat', navigation, theme, t: key => key })))
    const chatWidth = () => getComputedStyle(document.body).getPropertyValue('--dsh-workspace-context-width').trim()
    const sessionWidth = chatWidth()
    expect(parseFloat(sessionWidth)).toBeGreaterThan(0)
    const toolbar = getComputedStyle(container.querySelector('.dshWorkspaceToolbar'))
    expect(toolbar.borderBottomStyle).toBe('none')
    expect(['none', '']).toContain(toolbar.boxShadow)
    expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
    expect(getComputedStyle(nativeColumn).display).toBe('flex')
    expect(chatWidth()).toBe(sessionWidth)
    for (const surface of [nativeColumn, frame.querySelector('#dsh-panel-chat'), frame.querySelector('.pI_x6G_centerCol')]) {
      const style = getComputedStyle(surface)
      expect(parseFloat(style.marginTop)).toBe(0)
      expect(parseFloat(style.marginLeft)).toBe(0)
      expect(parseFloat(style.borderTopLeftRadius || style.borderRadius)).toBe(0)
      expect(style.borderTopStyle).toBe('none')
      expect(['none', '']).toContain(style.boxShadow)
    }
    expect(parseFloat(getComputedStyle(frame.querySelector('#dsh-panel-work')).paddingTop)).toBe(0)
    const contextColumn = frame.querySelector('.pI_x6G_sidebarCol')
    expect(getComputedStyle(contextColumn).display).not.toBe('none')
    expect(getComputedStyle(contextColumn).gridArea).toBe('1 / content-start / 2 / main')
    await act(async () => root.render(null))
    expect(getComputedStyle(nativeColumn).display).not.toBe('none')
  } finally {
    sheet.remove()
    frame.remove()
  }
})

it('hides the header identity on desktop workspace pages while leaving the footer and template previews available', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  try {
    sheet.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    const Chrome = createWorkspaceChrome(React)
    const navigation = { navigate: vi.fn() }
    const render = path => act(async () => root.render(React.createElement(React.Fragment, null,
      React.createElement(Chrome, { path, navigation, theme, t: key => key }),
      React.createElement('div', { 'data-desktop-workspace-path': path },
        React.createElement('aside', { 'data-dsh-workspace-sidebar': '' },
          React.createElement('div', { 'data-dsh-workspace-sidebar-top': '' },
            React.createElement('div', { 'data-dsh-workspace-sidebar-identity': '', 'data-account': 'top' })),
          React.createElement('button', { 'data-account': 'footer' }, 'Account'))))))
    await render('/')
    expect(getComputedStyle(container.querySelector('[data-account=top]')).display).toBe('none')
    expect(getComputedStyle(container.querySelector('[data-account=footer]')).display).not.toBe('none')
    await render('/templates/finance')
    expect(getComputedStyle(container.querySelector('[data-account=top]')).display).not.toBe('none')
  } finally {
    sheet.remove()
  }
})

it('uses the native right-panel glyph for marked plugin toggles in the titlebar', async () => {
  const sheet = document.head.appendChild(document.createElement('style'))
  try {
    sheet.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
    const Chrome = createWorkspaceChrome(React)
    await act(async () => root.render(React.createElement(Chrome, {
      path: '/ai-image-generation', native: true, navigation: { navigate: vi.fn() }, t: key => key
    })))
    const slot = container.querySelector('[data-workspace-right-sidebar-slot]')
    slot.innerHTML = `
      <button class="cwl-inspector-toggle" data-workspace-right-sidebar-toggle="true">
        <span><svg><path transform="translate(24 0) scale(-1 1)" /></svg></span>
      </button>
      <button class="dig-toolbar-toggle" data-workspace-right-sidebar-toggle aria-haspopup="dialog">
        <span><svg class="remixicon"><path /></svg></span>
      </button>
      <button class="bt-editor-toggle" data-workspace-right-sidebar-toggle><svg><path /></svg></button>
      <button data-workspace-right-sidebar-toggle><svg><use href="/desktop-workspace/workspace-icons.svg#sidebar-right" /></svg></button>
      <button aria-label="Settings"><svg><path /></svg></button>`
    const masked = icon => getComputedStyle(icon).mask.includes('sidebar-right.svg')
    for (const name of ['cwl-inspector-toggle', 'dig-toolbar-toggle', 'bt-editor-toggle']) {
      const button = slot.querySelector('.' + name)
      const icon = button.querySelector('svg')
      for (const expanded of ['false', 'true']) {
        button.setAttribute('aria-expanded', expanded)
        expect(masked(icon)).toBe(true)
        const style = getComputedStyle(icon)
        expect([style.width, style.height]).toEqual(['15px', '15px'])
        expect(style.scale).toBe('none')
        expect(style.transform).toBe('none')
      }
    }
    const canonical = slot.querySelector('use')
    expect(masked(canonical.ownerSVGElement)).toBe(false)
    expect(getComputedStyle(canonical).display).not.toBe('none')
    expect(masked(slot.querySelector('[aria-label="Settings"] svg'))).toBe(false)
    expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
    // An inline panel control carrying the same marker still belongs to the plugin.
    const fallback = container.appendChild(slot.firstElementChild.cloneNode(true))
    expect(masked(fallback.querySelector('svg'))).toBe(false)
  } finally {
    sheet.remove()
  }
})

it('keeps the toolbar and leaves navigation available to native panels', async () => {
  const Chrome = createWorkspaceChrome(React, vi.fn())
  const navigate = vi.fn()
  const render = (path, native) => act(async () => root.render(React.createElement(Chrome, { path, native,
    navigation: { navigate }, theme, t: key => key })))
  await render('/', false)
  const rail = container.querySelector('.dshWorkspaceRail')
  expect(rail).not.toBeNull()
  expect(container.querySelector('.dshWorkspaceDirectory')).toBeNull()
  const portal = container.querySelector('[data-workspace-right-sidebar-slot]')
  await render('/panel/extension.board', true)
  expect(document.body.hasAttribute('data-dsh-workspace-native')).toBe(false)
  expect(container.querySelector('.dshWorkspaceRail')).toBe(rail)
  await render('/multi-agent-chat', true)
  expect(document.body.dataset.dshWorkspaceNative).toBe('agents')
  expect(container.querySelector('.dshWorkspaceRail')).toBe(rail)
  expect(container.querySelectorAll('.dshWorkspaceToolbar')).toHaveLength(1)
  expect(container.querySelector('[data-workspace-right-sidebar-slot]')).toBe(portal)
  const botPanel = document.body.appendChild(document.createElement('aside'))
  botPanel.className = 'bt-leftcol'
  try {
    const botAction = botPanel.appendChild(document.createElement('button'))
    botAction.focus()
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backslash', metaKey: true, cancelable: true })))
    expect(document.activeElement).toBe(botAction)
    expect(document.body.dataset.dshWorkspaceNavDensity).toBe('compact')
    expect(container.querySelector('.dshWorkspaceRail').hasAttribute('inert')).toBe(false)
    expect(container.querySelector('[data-workspace-sidebar-toggle]')).toBeNull()
  } finally {
    botPanel.remove()
  }
  await render('/ai-image-generation', true)
  expect(document.body.dataset.dshWorkspaceNative).toBe('image')
  container.querySelector('.dshWorkspaceRail [data-workspace-route="/chat"]').click()
  expect(navigate).toHaveBeenCalledExactlyOnceWith('/chat')
  await render('/chat', false)
  expect(document.body.hasAttribute('data-dsh-workspace-native')).toBe(false)
  expect(container.querySelector('.dshWorkspaceRail').hasAttribute('inert')).toBe(false)
  expect(container.querySelector('[data-workspace-account-slot=compact]')).not.toBeNull()
})

it('orders registered plugin entries as the demo menu and hides uninstalled plugins', () => {
  const entries = ['square', 'apps', 'channel', 'knowledge', 'capabilities']
    .map(id => ({ id, label: `label:${id}`, path: `/${id}`, active: false, primary: true }))
  const pluginPanels = [
    { id: 'bot-return', kind: 'local', route: '/multi-agent-chat', label: 'Bot' },
    { id: 'panel:super-kanban', kind: 'panel', route: '/project-board', panelId: 'super-kanban', label: '任务看板' },
    { id: 'panel:copylee-image-gen.paintings', kind: 'panel', route: '/ai-image-generation', panelId: 'copylee-image-gen.paintings', label: '图像生成' },
    { id: 'panel:code-workbench-layout', kind: 'panel', route: '/ai-chat', panelId: 'code-workbench-layout', label: '代码工作台' }
  ]
  const order = ['/chat', '/multi-agent-chat', '/project-board', '/ai-image-generation', '/ai-chat', '/knowledge', '/channel', '/plugins', '/apps', '/capabilities']
  expect(buildDestinations({ entries, workspaceEntries: [pluginEntry, ...pluginPanels] }).map(item => item.route)).toEqual(order)
  expect(buildDestinations({ entries: [] }).map(item => item.route)).toEqual(['/chat', '/knowledge', '/channel', '/apps', '/capabilities'])
  const uninstalled = buildDestinations({ entries, workspaceEntries: [pluginEntry] }).map(item => item.route)
  expect(uninstalled).toEqual(['/chat', '/knowledge', '/channel', '/plugins', '/apps', '/capabilities'])
  expect(uninstalled).not.toContain('/multi-agent-chat')
  expect(uninstalled).not.toContain('/project-board')
  expect(uninstalled).not.toContain('/ai-image-generation')
  expect(uninstalled).not.toContain('/ai-chat')
  expect(buildDestinations({
    entries: entries.filter(entry => entry.id === 'knowledge'), workspaceEntries: [pluginEntry, ...pluginPanels]
  }).map(item => item.route)).toEqual(order)
  expect(buildDestinations({ entries }).map(item => item.route)).not.toContain('/plugins')
  expect(buildDestinations({ entries }).map(item => item.route)).not.toContain('/square')
  const destinations = buildDestinations({ entries, workspaceEntries: [
    { ...pluginEntry, label: '代码工作台' },
    { id: 'panel:super-kanban', kind: 'panel', route: '/project-board', panelId: 'super-kanban', label: '任务看板' }
  ] })
  expect(destinations.find(item => item.route === '/plugins').label).toBe('代码工作台')
  expect(destinations.find(item => item.route === '/project-board').label).toBe('任务看板')
  expect(destinations.find(item => item.moduleId === 'apps').label).toBe('label:apps')
  const labels = buildDestinations({
    entries,
    workspaceEntries: [
      pluginEntry,
      { id: 'panel:code-workbench-layout', kind: 'panel', route: '/ai-chat', panelId: 'code-workbench-layout', label: '代码工作台' },
      { id: 'panel:schedules', kind: 'panel', route: '/panel/schedules', panelId: 'schedules', label: '自动化任务' }
    ]
  })
  const codeDestination = labels.find(item => item.route === '/ai-chat')
  const scheduleDestination = labels.find(item => item.route === '/panel/schedules')
  expect(codeDestination.labelKey).toBe('menuCode')
  expect(codeDestination.label).toBeUndefined()
  expect(scheduleDestination.labelKey).toBe('menuSchedules')
  expect(scheduleDestination.label).toBeUndefined()
})

it('maps the capabilities entry to tools and skills without duplicating the legacy skills identity', async () => {
  const entries = [
    { id: 'skills', label: '旧技能入口', path: '/skills', active: false, primary: true },
    { id: 'capabilities', label: '工具与技能', path: '/capabilities', active: false, primary: true }
  ]
  const destinations = buildDestinations({ entries })
  expect(destinations.filter(item => item.kind === 'remote')).toHaveLength(4)
  expect(destinations.find(item => item.moduleId === 'capabilities')).toEqual(expect.objectContaining({
    route: '/capabilities', labelKey: 'menuSkills'
  }))
  expect(destinations.filter(item => item.moduleId === 'skills')).toHaveLength(0)

  const Chrome = createWorkspaceChrome(React, vi.fn())
  const snapshot = { connected: true, navigation: { entries } }
  await act(async () => root.render(React.createElement(Chrome, {
    path: '/', navigation: {
      navigate: vi.fn(), openRemoteModule: vi.fn(), hasPanel: () => true,
      subscribe: () => () => {}, snapshot: () => snapshot
    },
    theme, t: key => key === 'skills' ? '工具与技能' : key
  })))
  const route = container.querySelector('.dshWorkspaceRail [data-workspace-route="/capabilities"]')
  expect(route?.querySelector('.dshWorkspaceRouteLabel')?.textContent).toBe('工具与技能')
})

it('keeps the web page entries visible when logged out so sign-in can open them', async () => {
  const Chrome = createWorkspaceChrome(React, vi.fn())
  const entries = ['knowledge', 'channel', 'apps', 'capabilities', 'square']
    .map(id => ({ id, label: id, path: `/${id}`, active: false, primary: true }))
  const snapshot = { connected: false, navigation: { entries } }
  await act(async () => root.render(React.createElement(Chrome, {
    path: '/',
    navigation: { navigate: vi.fn(), subscribe: () => () => {}, snapshot: () => snapshot },
    theme, t: key => key
  })))
  expect([...container.querySelectorAll('.dshWorkspaceRail [data-workspace-kind="remote"]')]).toHaveLength(4)
})

it('dispatches remote entries without navigating the local workspace route', async () => {
  const snapshot = { connected: true, navigation: { entries: [
    { id: 'knowledge', label: '知识空间', path: '/knowledge', active: false, primary: true }
  ] } }
  const navigation = {
    navigate: vi.fn(), openRemoteModule: vi.fn(), hasPanel: () => true,
    subscribe: () => () => {},
    snapshot: () => snapshot
  }
  const Chrome = createWorkspaceChrome(React, vi.fn())
  await act(async () => root.render(React.createElement(Chrome, {
    path: '/', navigation, theme, t: key => key === 'menuKnowledge' ? '知识空间' : key
  })))
  const labels = [...container.querySelectorAll('.dshWorkspaceRail .dshWorkspaceRoute')]
    .filter(button => button.dataset.workspaceRoute === '/knowledge')
  expect(labels).toHaveLength(1)
  expect(labels[0].textContent).toContain('知识空间')
  labels[0].click()
  expect(navigation.openRemoteModule).toHaveBeenCalledWith('knowledge')
  expect(navigation.navigate).not.toHaveBeenCalledWith('/knowledge')
})

it('wraps the Work composer loader around the whole card and keeps the switch icons measurable', async () => {
  const conversationCss = await readFile('packages/dtt-desktop-ui/workspace/static/work-conversation.css', 'utf8')
  expect(conversationCss).toMatch(/body\[data-dsh-workspace-scene=chat\] \.dshWorkComposerLoader\s*\{[^}]*inset:\s*-1px;[^}]*width:\s*auto;[^}]*height:\s*auto;/u)
  expect(conversationCss).not.toMatch(/\.dshWorkComposerLoader\s*\{[^}]*position-anchor:\s*--dsh-work-prompt;/u)
  expect(conversationCss).toContain('anchor-scope: --dsh-work-prompt;')
  const chromeCss = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  expect(chromeCss).toMatch(/\.dshChatSegmentItem\s*\{[^}]*gap:\s*6px;[^}]*min-width:\s*104px;/u)
  const controls = await readFile('packages/dtt-desktop-ui/workspace/chat-controls.tsx', 'utf8')
  expect(controls).toContain('RiChat3Line')
  expect(controls).toContain('RiTerminalBoxLine')
})

it('keeps chat pagination, recovery and loading feedback visible in the desktop sidebar', async () => {
  const sheet = document.createElement('style')
  sheet.textContent = await readFile('packages/dtt-desktop-ui/workspace/static/workspace-chrome.css', 'utf8')
  const previous = document.body.dataset.dshWorkspaceScene
  document.body.dataset.dshWorkspaceScene = 'chat'
  document.head.append(sheet)
  disposers.push(() => {
    sheet.remove()
    if (previous === undefined) delete document.body.dataset.dshWorkspaceScene
    else document.body.dataset.dshWorkspaceScene = previous
  })
  container.innerHTML = `<aside data-dsh-sidebar-root>
    <div class="dshSharedCollection"><section class="dshRecentHistory">
      <button class="dshHistoryNotice">加载更多</button>
      <button class="dshHistoryNotice">重试</button>
      <div class="dshHistoryNotice" role="status">正在加载</div>
    </section></div>
  </aside>`
  for (const node of container.querySelectorAll('.dshHistoryNotice')) {
    expect(getComputedStyle(node).display, node.textContent).not.toBe('none')
  }
})
