# DSH Desktop development guide

This guide covers local development, validation, patch maintenance, and target-native packaging. For the runtime design, see [Architecture](architecture.md). For formal releases, see the [release runbook](release-runbook.md).

## Prerequisites

- Node.js 22 or later
- npm
- macOS on Apple Silicon or Intel, or Windows x64

This baseline pins `@deepseek-ai/dsh@0.2.1-rc.2`. Windows packages run Harness in Electron Node mode, while macOS uses an Electron UtilityProcess. Both are independent of the Node.js version used to run development commands.

## Local setup

```bash
git clone https://github.com/dataelement/dsh-desktop.git
cd dsh-desktop
npm ci
npm run dev
```

`npm ci` runs the repository's `postinstall` hook. It reapplies the tracked `patch-package` patches, installs DSH brand assets into the pinned Harness frontend, and installs Electron.

The application icon sources are `build/app-icon.svg` (light/default) and `build/app-icon-dark.svg` (dark). After changing either, run `npm run icons:generate` manually and include the updated PNG, macOS ICNS, and Windows ICO files in the change. These icon files remain checked in as packaging inputs; ordinary builds consume them directly. Generation works on all build platforms without `iconutil`. The sidebar and default conversation mark select the installed light/dark icons through the Harness theme service. About and update dialogs follow the resolved `documentElement.style.colorScheme` published by the Harness layout presenter; no image theme token is provided for these preload-owned surfaces. Packaged desktop icons retain the default artwork. The wordmark remains a separate branding input.

All installers, including `package:dev:*`, `package:test:*` and branch CI builds, use the application name `TanTan-AI`, application ID `com.tantanai.eai`, login protocol `tantanai://login`, and `tantanai` in the OS application-data directory. Installers share the release installation identity and Profile. The `package:dev:*` commands retain output under `dist-dev` and disable online updates. Unpackaged `npm run dev` uses `tantanai-dev://login` and the isolated `tantanai-dev` data directory.

To run another worktree concurrently, set `BISHENG_DEV_USER_DATA` to a distinct profile path and use `BISHENG_DEV_PORT_OFFSET` to select a free port pair. For example, on macOS:

```bash
BISHENG_DEV_USER_DATA="$(mktemp -d)" BISHENG_DEV_PORT_OFFSET=100 npm run dev
```

On PowerShell, set the same variables using `$env:BISHENG_DEV_USER_DATA` and `$env:BISHENG_DEV_PORT_OFFSET` before `npm run dev`. The offset is added to the production mobile bridge port `45227` and the preferred Harness port `45229`. The development default offset is 1, yielding `45228` and `45230`.

### Desktop workspace

The overview and workspace routes are rendered by `dsh-desktop-client-ui` inside the authenticated Harness document. Use `npm run workspace:prepare` after editing page components, CSS, chrome modules or media. Reload the app to pick up a rebuilt entry point. Open renderers keep access to their previous lazy chunks during development. Before enumerating files, electron-builder pins a clean copy of `.build/desktop-workspace` for the entire packaging run. The package check compares all lazy chunks, media and fonts against that copy. The build uses the host React runtime and serves all fonts and media locally.

### Local enterprise web

The enterprise workspace Chat view loads the origin issued by the enterprise login. To work on that web app locally, start its dev server and launch the desktop with a loopback origin override:

```powershell
$env:DSH_DESKTOP_ENTERPRISE_WEB_ORIGIN = "http://localhost:4001"
npm run dev
```

The desktop keeps the remote login, identity and cookie exchange; only the page origin changes, and the session cookie is seeded on the local origin so the dev server can proxy the platform API. The variable is ignored in packaged builds, accepts only bare `http`/`https` loopback origins, and logs `[enterprise-chat] local web origin …` when it applies. Omit it to return to the remote workspace.


The main workspace entries open the corresponding registered plugins. The template directory also provides previews. The AI chat editor, session history, model catalog and task list use the active Profile. Account settings and workspace usage follow enterprise sign-in. For local acceptance, use the isolated development Profile described above.

## Validation

Run the core checks before submitting a change:

```bash
npm test
npm run typecheck
npm run build -- --mode development
```

Static checks are not a substitute for runtime verification. Changes that affect startup, profiles, plugins, native dialogs, updates, mobile access, or packaging should also be exercised through the corresponding real application flow.

To exercise the Cloudflare-to-Pinggy fallback without disrupting the machine's network, start the development app with Cloudflare failure simulation enabled:

```bash
DSH_TUNNEL_FORCE_PINGGY=1 npm run dev
```

Then enable the temporary public tunnel from the phone connection screen. The tunnel status should report `pinggy`, and the generated URL should use a Pinggy hostname. This variable affects only the process started from that command; omit it on the next launch to restore the normal Cloudflare-first behavior.

Automatic fallback still happens only when Cloudflare fails to start. If a Cloudflare pairing link is already showing but the phone cannot open it, use **扫码打不开？换一条线路** / **Can't open? Try another link** on the pairing page to switch to Pinggy.

## Project map

```text
src/main/                 Electron main process and application orchestration
src/main/runtime/         Harness process lifecycle and diagnostics
src/main/state/           Profile consistency, repair, recovery, and Safe Mode
src/main/mobile/          Paired phone bridge and optional Cloudflare tunnel
src/main/update/          Installed-build update state and lifecycle
src/preload/              Narrow renderer-to-main IPC and desktop UI seams
src/shared/               Shared contracts and desktop menu definitions
packages/                 Bundled desktop support packages
patches/                  Reproducible patches for the pinned Harness packages
build/                    Packaged HTML, icons, loaders, and Harness entry files
scripts/                  Build, signing, metadata, and target verification tools
test/                     Unit and source-contract regression coverage
.github/workflows/        Native CI, signing, release, and publication workflows
```

## Maintaining upstream patches

The desktop product intentionally reuses the upstream Harness UI. Desktop-specific provider onboarding, preset transfer, model selection, workspace, branding, and layout changes are captured under `patches/` rather than stored as untracked edits in `node_modules`.

When upgrading Harness:

1. Install the intended upstream version.
2. Verify the current Settings, Credentials, Provider Directory, workspace, and preset contracts.
3. Reapply or rewrite each desktop customization.
4. Regenerate the relevant `patch-package` patches.
5. Run the full automated suite.
6. Start the real app and exercise every affected user flow.

## Packaging

Harness includes architecture-specific native dependencies. Build each installer on the operating system and architecture where it will run.

### Enterprise login configuration

For a release build, copy [`enterprise-login.config.example.json`](../enterprise-login.config.example.json) to `enterprise-login.config.json` at the project root and fill `platformOrigin` with the enterprise platform origin. The local file is ignored by Git. The value must use HTTPS or HTTP on a supported private IP address, with an optional port and trailing slash. The build rejects a missing value, credentials, a path, a query, or a fragment. Private HTTP keeps the existing trusted-source confirmation before sign-in. Supply an HTTPS origin to use it for the DTT enterprise update feed.

`npm run build` validates the configuration and embeds the normalized origin into the Electron main bundle. The release package commands below run that build automatically. The address is visible in the sign-in page, so use an origin without credentials. Release CI reads the same JSON from the `BISHENG_ENTERPRISE_LOGIN_CONFIG` Actions secret.

The account menu opens enterprise sign-in in all three modes. The release input displays the built-in origin and is disabled. A stored account from another origin stays signed out until the user signs in to the configured platform. The existing one-time code flow applies in every mode. With `npm run dev`, the address remains editable and the local enterprise web override described above is available.

### Release and delivery-test builds

To enable updates in a production package, set `BISHENG_UPDATE_URL` to the public HTTPS update directory containing `latest-mac.yml`, `latest.yml`, and their referenced packages. On macOS use `export BISHENG_UPDATE_URL="https://updates.example.com/desktop/"`; on Windows PowerShell use `$env:BISHENG_UPDATE_URL = "https://updates.example.com/desktop/"`. The URL is embedded in `resources/app-update.yml` during packaging. Missing, empty, or whitespace-only values allow packaging but disable online checks, with no upstream fallback. Nonempty invalid URLs fail packaging. Release YAML is still generated when the URL is blank; its existence does not enable updates in that build. `package:dev:*` commands require no update URL and keep online updates disabled. For GitHub builds, set the repository Actions variable of the same name; see the [release runbook](release-runbook.md).

```bash
# macOS Apple Silicon, on an Apple Silicon Mac or runner
npm run package:mac:arm64

# macOS Intel, on an Intel Mac or runner
npm run package:mac:x64

# Windows x64 NSIS installer, on a Windows x64 machine or runner
npm run package:win
```

For an editable enterprise address in a delivery-test installer, run the matching native command. These commands produce `*-delivery-test-*` artifacts in `dist-test`, use the entered platform address for authentication and disable the local enterprise web override and online updates.

```bash
npm run package:test:mac:arm64
npm run package:test:mac:x64
npm run package:test:win
```

Do not invoke `electron-builder --win` from macOS or Linux for a distributable Windows package. The target verification scripts intentionally reject host/target mismatches.

For local branch packages, use the corresponding `package:dev:*` command. All installers use app ID `com.tantanai.eai`, ad-hoc signing on macOS and unsigned NSIS installers on Windows. Windows resource editing remains enabled so the icon and product metadata are included. Apple certificate, notarization, and Windows UKey credentials are not required.

Packages run Harness and package commands through the packaged Electron runtime (a utility process and the Helper in Node mode on macOS, the executable in Node mode on Windows); no standalone `node_modules/node` may be present under `app.asar.unpacked`. Verify the packaged native-module, pnpm and Harness smokes, then the final installer's separate installed-app smoke before handoff. Office preparation is included in dev, build and test: it fetches hash-locked native Python and wheels into `.build/office-runtime`, outside ASAR, and ships no second Node runtime. See [Office runtime](office-runtime.md). The locked Electron 43.0.0 must remain compatible with the native loader: `scripts/verify-target.mjs` fails packaging when Electron in Node mode cannot load it, and changing Electron still requires a new Windows package qualification. Before packaging, `node scripts/probe-electron-node-runtime.mjs` boots Harness from the repository through Electron Node mode with a disposable `DSH_HOME` and checks an authenticated HTTP response; the Windows CI job runs it on every build.

Formal release artifacts are built and published by the tag workflow using the same signing policy. A local build or pull-request check is not formal release evidence.

## Contribution hygiene

- Never include real API keys in issues, logs, screenshots, fixtures, or test data.
- Preserve unrelated worktree changes.
- Keep temporary research, local reports, and internal working documents under the ignored `doc/` directory.
- Update all localized README files when changing user-visible facts.
