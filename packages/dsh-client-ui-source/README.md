# Desktop-owned UI source

The modules in `desktop-modules.json` are maintained as TypeScript/TSX source.
`scripts/prepare-owned-settings-ui.mjs` builds the dynamic client bundles and
their declarations; `scripts/prepare-owned-frontend.mjs` builds the browser
entry and boot shell from `../dsh-web-frontend-source`. The build publishes the
original Harness module IDs and shares the host React instance through the
module table.

Imported from DeepSeek Harness tag `dsh-v0.2.3-alpha.3`, upstream commit
`841f76d3c51966375ebed9b25512ebce4ac02079`. Desktop customizations from the
previous owned-source migration are maintained directly in this tree. The
locked SDK supplies the unchanged server/protocol adapters, while all client
bundles, stylesheets, lazily loaded chunks, declarations and packaging
manifests are generated under `.build/owned-settings-ui`.

`ui-theme/desktop-build.json` selects the owned host entry for the durable accent
schema and initial HTML palette. The build projects its ESM `lib/index.js`
alongside the browser client. The installation projection and packaging file
sets consume the generated output. Local source changes include Desktop
settings controls, host file-open and uploaded-file actions, model labels and
conversation extension contracts that previously lived in UI patches.
