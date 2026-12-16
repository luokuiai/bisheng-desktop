# DSH Desktop architecture

DSH Desktop is an Electron host for the existing DeepSeek Harness runtime and Web UI. It does not maintain a second agent runtime or reimplement the Harness frontend.

## Runtime topology

```mermaid
flowchart TD
  MAIN["Electron Main"] --> RUNTIME["Isolated Node-capable Harness process"]
  RUNTIME --> WEB["Harness Web UI on 127.0.0.1 random port"]
  MAIN --> WINDOW["Sandboxed BrowserWindow"]
  WINDOW --> WEB
  PRELOAD["Preload IPC seams"] --> MAIN
  WINDOW --> PRELOAD
  MAIN --> PROFILE["Electron userData / harness"]
  MAIN --> MOBILE["Paired mobile bridge"]
  MOBILE --> WEB
  MOBILE -. optional .-> TUNNEL["Temporary Cloudflare tunnel"]
  MAIN --> UPDATE["Installed-build update manager"]
```

On macOS, Harness runs in an Electron UtilityProcess with Node capabilities. On Windows, it is launched from the packaged Electron executable in Node mode (`ELECTRON_RUN_AS_NODE=1`); Package commands outside Harness (Profile repair, market baseline, generation installs and the `.desktop-bin` `node`/`pnpm` shims) use the same Electron runtime with `ELECTRON_RUN_AS_NODE=1` — the app's Helper on macOS, the main executable on Windows — and neither platform carries a standalone Node. Both paths reach Node internals through Harness's `node-addon-require-builtin`, which accepts only the Electron builds it was compiled for, so `scripts/verify-target.mjs` runs the same loader calls under the packaging Electron before every package build. Cordis HMR's `--expose-internals` permission is granted to that isolated process and never to the web renderer. On Windows the hidden title bar reserves a caption row. The Desktop application and edit menus open native popups from that row.

In the Desktop workspace, `WorkspaceChrome` mounts one 60 px icon rail in the Harness `shell.overlay` slot. The rail uses registered panels and account-authorized enterprise destinations. The Harness frame still hosts the chat session list, workspace tree, right panel and bottom slot. `sidebar.left.toggle` belongs to the Harness session layout. On windowed macOS the remote enterprise view starts below the caption to clear the traffic lights.

## Startup flow

1. Configure a stable production or development application identity and user-data directory.
2. Acquire the single-instance lock.
3. Create the application-owned `launch-root` directory.
4. Open the startup surface and inspect the normal web profile.
5. Pin the profile's pnpm store and repair incomplete package state when needed.
6. Start Harness on an available `127.0.0.1` port with the tracked desktop patch layer.
7. Poll the endpoint until it remains healthy, then load it into the main window.
8. Start the paired mobile bridge and, in installed builds, the update manager.

Harness restarts reuse the same application-owned data. Safe Mode starts a separate profile containing official core bundles while leaving normal-profile plugins blocked.

## Persistent data

```text
Electron userData/
├── launch-root/                 Neutral Harness process working directory
├── harness/                     DSH_HOME
│   ├── profiles/                Normal and Safe Mode profiles
│   │   └── web/cordis.patch.yml  Normal Profile settings and user overrides
│   ├── sessions/                Conversation state
│   └── plugins and package data
├── bin/                         Cached desktop helper binaries
└── update-skip.json             Remembered update choice, when present

Electron logs/
└── harness.log                  Desktop and Harness startup diagnostics
```

Production and development builds use separate user-data roots. Application upgrades do not replace profile, plugin, workspace, session, or model configuration data.

Harness 0.2.0-rc.2 migrates legacy `settings.yaml` sections into the active Profile's configuration. The native shell consumes the Client's resolved language through the upstream `__DSH_LOCALE__` bridge after activation; it does not treat the retired settings file as the live language source. The bridge supplies OS languages at initialization and leaves the durable preference to Harness configForms.

## Window and IPC security

The main Harness window uses:

- `contextIsolation: true`
- `nodeIntegration: false`
- Electron renderer sandboxing
- web security enabled
- blocked webviews
- navigation and new-window restrictions
- a narrow permission allowlist

Only local Harness, packaged file, and desktop recovery URLs are trusted inside the app. Ordinary HTTP and HTTPS links are opened externally. IPC handlers validate the sending window and main frame before performing privileged actions such as opening the native directory picker, restarting Harness, managing Safe Mode, or installing an update.

## Profiles and plugin recovery

The normal web profile may contain community plugins and their transitive packages. Startup performs bounded consistency checks and can repair incomplete package operations before launching Harness.

When a plugin prevents startup or frontend rendering, the recovery path collects log and renderer evidence, resolves ownership through the profile manifest, lockfile, bundles, loader entry IDs, slot conflicts, dependencies, and Cordis patch rows, then offers a targeted action. Destructive profile changes require an explicit user action.

Safe Mode is non-destructive: it starts an isolated official-core profile, keeps the Agent and user data available, and allows the user to remove selected third-party plugins before returning to the normal profile.

Whether a profile plugin loads has one authority: the package switch in `profiles/web/.dsh-market/state.json#disabled`, read and written through `dsh-desktop-market-installer/plugin-state`. Harness boot skips a switched-off package before resolving it, and dsh-market, the official Plugin Manager (through the `profileBundlePackageBackend` `switched`/`removed` hooks), the workbench page, Recovery and Safe Mode all record their toggles there. `dsh.profile.bundles` is derived composability: launch projection and bundle healing may re-list an installed bundle without re-enabling it, except that a plugin with a pending removal is never re-listed and stays switched off until its removal commits. Every uninstall path forgets the switch so a reinstall starts enabled. Package ownership is separate: the generation registry owns plugins installed as generations; pnpm owns the shared-tree market and Profile-owned packages, so the generation backend declines those and Plugin Manager falls back to pnpm. Installing a generation over a Profile-owned directory completes at the next launch projection, because a loaded directory cannot be replaced in place.

After interrupted migration/restore gates, startup establishes the enabled market's compatible shared-tree baseline before migrating ordinary plugins. A deferred migration therefore cannot skip this baseline. Market installation keeps `.desktop-market-install-pending.json` until pnpm succeeds and the active package is verified; a partial install forces a retry even when its package version already looks current. The marker preserves the first pre-install manifest for diagnosis. Restoring that manifest on failure is not a rollback of the entire dependency tree.

For reused or deferred legacy trees, startup reads bundle manifests and YAML layers through Harness's own profile loader before launching. A bundle that is declared but no longer installed has its declaration removed once and the check retried, since disabling a plugin writes a patch row and cannot clear a manifest-level fault; this removes third-party declarations only, never core bundles, package files, user patch rows or plugin data. Inputs that are still invalid enter Safe Mode with plugin repair controls enabled, and the failing bundle is listed there. An incomplete migration/restore transaction still locks those controls; a newly rebuilt tree retains the existing real-launch/rollback verification. This preflight does not execute plugin code or prove successful activation. The native recovery manager is also opened if the recovery Harness fails, since shared settings can still affect both profiles.

A baseline market that cannot be installed — an offline or restricted network reports this as a pnpm fetch, 404 or EPERM failure — only blocks startup when the market already in the profile is absent, unreadable or still owned by a generation. Otherwise the boot continues on the installed market and the pending marker retries the repair on the next launch.

Safe Mode uses the installation anchor for both host plugin imports and client bundle discovery, without requiring `profiles/node_modules`. The paired `dsh-app-boot` / `dsh-client-modules` patches target Harness `0.1.7-rc.1`: `mountRootInclude` publishes the explicit host anchor on the loader using `Symbol.for("dsh.desktop.host-module-base-url")`, and client discovery consumes it for bare package names only. Configuration-relative paths and ordinary profiles keep their existing resolution. This loader handoff is needed because client discovery otherwise re-resolves from the Profile tree; remove both hunks when upstream propagates an equivalent resolution anchor. Regression coverage includes the actual recovery subprocess's authenticated HTML and executable bootstrap, plus path-resolution behavior tests.

Normal-profile Desktop patch insertions resolve from the actual bundled Harness entry, then use the same absolute source URLs for backend loading and client discovery. The patch file's directory is not a package anchor: installed patches live directly in `resources`, while runtime packages live in `resources/app.asar.unpacked/node_modules`. Missing host sources retain the package name, anchor and original resolution cause, and leave the previous generated patch intact.

## Mobile access boundary

Harness itself stays on a random loopback port. Phone access is provided by a separate bridge:

- The bridge listens on a dedicated LAN port.
- Pairing uses a short-lived random token. Wi-Fi scanning creates a session immediately. An internet tunnel also requires a 6-digit pairing password shown only on the desktop pairing window.
- The password is temporary (5 minutes, in memory) unless the user opts into a durable password stored in `mobile-pairing-pin.json`.
- Mobile API access requires an authorized session. Tunnel sessions are cookie-only; LAN sessions may also match a private remote address.
- Requests are restricted by origin, address, and connection state.
- Cloudflare Quick Tunnel is the usual remote path. Free Pinggy is the fallback when Cloudflare is unavailable and is expected to expire after about 60 minutes.

The public tunnel is optional and forwards only the paired mobile surface; it does not rebind the Harness service to a public interface.

## Updates

Installed production builds on macOS and Windows with a configured update source check the stable update feed on startup, periodically, after a sufficiently long sleep, and on manual request. Unpackaged and development builds keep online updates disabled. Downloads require user consent; prereleases and downgrades are not offered.

Production packaging reads `BISHENG_UPDATE_URL`, validates the public HTTP(S) update directory, and embeds it in `resources/app-update.yml`. Missing, empty, or whitespace-only values produce a package with online updates disabled. The builder embeds this enablement in application metadata, and the update manager checks it before initializing an updater or scheduling checks, including manual requests. Invalid nonempty URLs fail packaging. Release manifests remain available even for builds without an update source. No upstream feed is used when the value is missing. The packaged URL remains independent of the user's launch environment. Formal builds export verified ZIP, DMG, and YAML files as Actions artifacts; publishing these outputs to the enterprise update directory is a separate deployment step. The inherited test and prerelease publication channels retain their ModelScope flow.

Both platforms download updates inside the app from an HTTPS feed. After an explicit Update click, macOS downloads the matching ZIP from `latest-mac.yml` and selects ARM64 under Rosetta. It verifies the archive against the manifest's SHA-512 and waits for the native updater to verify the new app and stage it. Quit and install hands off to the native updater to replace and relaunch the app. The DMG remains available for manual installation.

On Windows, the trusted main-window Update action asks the main process to download the full NSIS installer from `latest.yml` over HTTPS and verify its SHA-512. `NsisUpdater` launches the installer in silent mode on normal app exit after runtime cleanup. The installer stages the new files, promotes them into the existing installation directory, and rolls back on replacement failure. The renderer supplies neither a URL nor a path.

## Workspace navigation and embedded modules

The desktop workspace chrome renders one flat destination list from `packages/dsh-desktop-client-ui/workspace/static/workspace-chrome.js`. It does not group or replace the new workbench entries with the original platform menu. Each destination declares one of three kinds:

| Kind | Route source | Content owner |
| --- | --- | --- |
| `local` | `/`, `/chat`, `/multi-agent-chat`, `/ai-chat`, `/ai-image-generation`, `/project-board` | `WorkspaceView` React page or the mapped Harness panel |
| `panel` | `/plugins` | Existing Harness `main` panel `plugins` |
| `remote` | `knowledge`, `channel`, `apps`, `skills`, `square` | `EnterpriseChatView` `WebContentsView` |

Remote entries stay in the flat list from first paint so the menu never collapses to only the local items. Labels come from the enterprise navigation entry once it arrives; until that report exists the client uses its local fallback labels. After the report is received, entries the current account does not publish are removed. The enterprise document is loaded in the background even while its native view is hidden, because the workspace menu is built from its navigation report. Signing out or switching accounts clears `remotePageId` and returns the workspace to `/`.

`DesktopModes` renders a dedicated content seat (`#dsh-panel-remote`) for embedded modules. The native view bounds are calculated from that seat and never from the window, because `WebContentsView` paints above DOM chrome regardless of `z-index`. The workspace toolbar and flat menu stay mounted during local, panel, and remote scenes, and the remote view is hidden whenever a host overlay, settings surface, or hosted app owns the content area.

Hosted applications run in an isolated `WebContentsView` whose navigation is limited to the application's own proxy route. `window.open` to another http(s) origin is handed to the system browser — archived articles use this for their source links — while platform-origin popups stay denied.

## Desktop customization boundary

Most of the product UI remains upstream Harness. DSH Desktop adds native host surfaces through Electron Main and preload code, uses Harness extension slots where available, and tracks unavoidable upstream package changes as reproducible `patch-package` files. This keeps the desktop layer reviewable while making upstream upgrades an explicit compatibility exercise.

Harness 0.1.7 replaces directory based `dsh-agent-presets` with Profile composition entries. Before launching the normal web Profile, Desktop converts valid user directories into those entries, backs up the original tree and Profile patch, and leaves the original directories untouched. Safe Mode continues to resolve its bundled preset and client packages from the installation anchor; the recovery subprocess regression creates a default-preset session through the authenticated RPC with `profiles/node_modules` absent.
