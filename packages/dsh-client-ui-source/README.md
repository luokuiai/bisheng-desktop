# Desktop-owned UI source

The modules in `desktop-modules.json` are maintained as TypeScript/TSX source.
`scripts/prepare-owned-settings-ui.mjs` builds the dynamic clients and the
static slots and docking libraries. `scripts/prepare-owned-primitives.mjs` builds
the separate primitives library. The build publishes the original Harness module
IDs and uses the host React instance.

Imported from `dsh-client-ui` commit `04c01a2dd7a5c5b56099aff73165be1ff1cb226a`
on branch `component-migration`, based on
DeepSeek Harness `dsh-v0.2.1-rc.2`, upstream commit
`687f282e8625c6b8d11ff58211a90524be2e4317`. Source imported here is now maintained
in this repository; the sibling checkout is not a build dependency.

`ui-theme/desktop-build.json` selects the owned host entry for the durable accent
schema and initial HTML palette. The build projects its ESM `lib/index.js`
alongside the browser client and verifies both files in the packaged application.
The locked SDK supplies the other unchanged server and protocol adapters. Generated
client code, declarations and build manifests live under `.build/owned-settings-ui`.
The installation projection and packaging file sets consume that output.

Source changes include Desktop settings controls and the existing Chat file-open,
error presentation, model labels and conversation extension contracts previously
maintained in the corresponding patches. Agent preset source also preserves search,
import/export, help controls and picker integration from its deleted patch.
Other, unrelated Harness patches remain
outside this migration.

Items 15–23 also build sidebar, workspace, input triggers, model selection,
attachments, commands, conversation, trajectory and deliverables here. Their
Desktop behavior and extension contracts live in source; the corresponding UI
patches have been removed. Tracked validation scope and remaining release gates
are recorded in `../../docs/ui-migration-acceptance.md`. Per-item screenshots and
diagnostics remain local under the ignored `.ui-verify/` directory.

Conversation bundles its existing Lexical 0.49.0 editor from pinned development
dependencies, keeping React/React DOM shared with the host. Attachment opening
retains the separate file-upload runtime compatibility patch: staged-file lookup
uses the pinned runtime's ordinary-agent guard and exact-session identity map.
Trajectory retains platform error localization; deliverables retain produced-path
resolution and system-folder/document-preview routing. These source builds keep
the locked server/runtime adapters.

Models settings is also source-built. Its catalog search preserves original row
indexes, model capabilities retain the adapter-owned field names, and provider
cards use the existing controls contract. Desktop retains first-run ownership.
Credential drafts use native password masking with explicit reveal. Endpoint
validation rejects embedded URL credentials before a configuration write.

Plugin inventory is source-built as well. It keeps the `settings.plugins.tab`
registration (`all`), read-only Host inventory, per-page client synchronization,
localized preset names, search and expandable status cards. Existing Desktop
retry and preset-jump buttons use the same optional controls contract.

The plugins settings shell is source-built too. Its layout slot, optional
Desktop tabs and lazy contribution panels preserve the original tab ledger,
localized navigation, keyboard behavior and mounted page state.

Plugin manager now builds from source in Desktop, including control adapters,
package/detail navigation, install guidance, localized Host diagnostics and
LUOKUI-AI copy. Its existing Host, Remote and protocol exports remain supplied
by the pinned SDK; client installation and packaging consume the owned build.

Permission presets and schedule are also source-built. Permission choices keep
the existing default/session separation and explicit full-access risk gate.
Schedule preserves its catalog, task details, timing edits, deletion and delivery
history, with the optional Desktop controls slot and native-control fallback.

The source-built frontend in `../dsh-web-frontend-source` consumes the owned
primitives as its shared module, including reference icons, menus and Modal.
Theme source owns its client registry, styles and font files; the frontend font
entry also consumes this owned build. Server adapters remain SDK-provided.

Layout source owns the frame, panel selection and Desktop content slot. The
explicit build registry is `desktop-modules.json`; shared title/version values
are defined at build time from Desktop metadata or the public build environment.

Sidebar source preserves the Desktop content owner, native navigation fallback,
workspace/settings/footer slots, caption controls and collapsed-rail behavior.
Its build metadata is resolved at compile time. `sidebar-source.test.mjs` checks
callbacks, expansion requests and single mounting when Desktop owns content;
`verify-sidebar-ui.cjs` checks the actual Host response and desktop navigation.

`desktop-build.json` records the existing Harness-provided module dependencies
and CSS class compatibility names, plus the entry points for lazy clients.
`@tanstack/react-virtual` is pinned as a development dependency for type checking;
the browser continues to use the version supplied by Harness.

The renderer keeps the SDK's immediate-loading flag. Slots and Dockkit are static
modules shared by the frontend and its clients, including the right sidebar.
The browser sidebar, browse directory picker, official branding, account and
session log settings, and stock market are outside the default Desktop graph.

The document preview build emits separate PDF, spreadsheet and Markdown metadata
chunks. Each worker and its assets are embedded in the corresponding chunk.
The terminal keeps Xterm and its styles in its own lazy chunk. PDF.js, spreadsheet
libraries and Xterm are pinned build-time dependencies. The applicable Harness
dependency patches for FortuneSheet and ExcelJS are replayed by `postinstall`.
They preserve read-only spreadsheet rendering, safe cell copying, and the OOXML
parsing used by Harness 0.2.1-rc.2. Remove each patch after the dependency ships
equivalent behavior and the Windows preview regression passes.

Upstream dependency patch sources are pinned to the same Harness commit.
[FortuneSheet core](https://github.com/deepseek-ai/deepseek-harness/blob/687f282e8625c6b8d11ff58211a90524be2e4317/patches/@fortune-sheet__core@1.0.4.patch)
[FortuneSheet React](https://github.com/deepseek-ai/deepseek-harness/blob/687f282e8625c6b8d11ff58211a90524be2e4317/patches/@fortune-sheet__react@1.0.4.patch)
[ExcelJS](https://github.com/deepseek-ai/deepseek-harness/blob/687f282e8625c6b8d11ff58211a90524be2e4317/patches/exceljs@4.4.0.patch)
