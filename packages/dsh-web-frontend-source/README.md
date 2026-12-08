# Desktop frontend source

This is the Desktop-owned browser entry and boot shell. The initial files were
downloaded from Harness commit `687f282e8625c6b8d11ff58211a90524be2e4317`;
`upstream-source.json` records each original Git blob hash. Desktop changes are
maintained here after import. Builds do not download source or use a sibling
checkout.

- `src/main.ts`: entry and Desktop boot handshake.
- `shell/src/boot.ts`, `boot-client.ts`: existing Harness bootstrap sequence.
- `shell/src/seed.ts`: shared React, React DOM, slots and primitives instances.
- `shell/src/boot-page.ts`: initial loading/failure screen.
- `index.html`, `manifest.webmanifest`: document and application identity.

The primitives source lives in `../dsh-client-ui-source/ui-primitives/src`.
`scripts/prepare-owned-primitives.mjs` builds its ESM library and declarations;
`scripts/prepare-owned-frontend.mjs` bundles the shell with that same library.
The final workspace preparation records its generated HTML links in the
frontend packaging snapshot. Outputs are ignored under `.build/`; installed
frontend files are generated projections, not maintenance inputs.

The static Dockkit seed remains available as required by the pinned shell. It
does not activate the optional Dockkit UI plugin. Shared frontend libraries used
by syntax highlighting, Markdown and math are pinned build dependencies; their
code is bundled, not loaded from a CDN.

Verification must use a newly built real Desktop and isolated Profile. The
frontend build manifest, complete current asset bytes and packaged ASAR are
checked separately from visual acceptance.
