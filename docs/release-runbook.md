# Desktop release runbook

## Manual workflow dispatch

DTT enterprise-feed builds check immediately when the saved account is already connected on startup, and again when a later login connects. Repeated connected-state notifications do not trigger duplicate checks. Background periodic/resume checks wait while logged out. Manual checks use the configured gateway address. Available updates retain the existing confirmation, download, verification and installation flow.

DTT packages without `DTT_UPDATE_URL` use the locked HTTPS login origin or the active enterprise account's HTTPS origin with the gateway's `/gateway/desktop-updates/` directory. Windows reads `latest.yml` and macOS reads `latest-mac.yml` under that directory. Upload only the installer and version through `/idm-admin/desktop-updates/`. The gateway calculates SHA-512 and generates the manifest automatically. Login credentials are omitted from update requests. An explicit `DTT_UPDATE_URL` selects the build-time feed. Packaged branch and delivery-test builds use the same enterprise update source.

The stock workflow builds before packaging and leaves the enterprise address editable unless the repository Actions variable `ENTERPRISE_PLATFORM_ORIGIN` is set. Both packaging workflows pass that value to the application build, where it embeds a locked address after the normal HTTPS/private-IP validation. Leave the variable unset to keep the editable address. Keep the package and publish steps on their existing channels. Migrate old `BISHENG_ENTERPRISE_LOGIN_CONFIG` secrets or `enterprise-login.config.json` files by moving the `platformOrigin` into `ENTERPRISE_PLATFORM_ORIGIN`. See [enterprise login configuration](development.md#enterprise-login-configuration).

The `Release desktop installers` workflow accepts a `mode` on `workflow_dispatch`. `target` defaults to `macos` and is always honored: `macos` does not start Windows jobs, and `windows` does not start macOS jobs.

- `development` (default): isolated development packages with Developer ID signing and notarization on macOS and Certum SimplySign signing on Windows. Packages are stored in a per-run draft GitHub Release (`dev-<run_id>-<run_attempt>`). Its location is recorded in the validation job summary.
- `signed`: production-identity test packages with Developer ID signing and notarization for every macOS architecture and Certum SimplySign signing for every Windows build. Fill `signed_version` with a non-`v` semver such as `0.9.2-test.1`. Every target uses a draft GitHub Release for handoff, then publishes to ModelScope `releases/test/<version>/`. `target=all` also updates `releases/test/latest/`. The GitHub Release stays a draft and is not marked pre-release. After public metadata and installer downloads are verified, the GitHub Actions run summary lists the selected platforms' ModelScope links and testing notes. These builds check the public stable update feed; draft and ModelScope test-channel builds are not offered as online updates.
- `prerelease`: production-identity packages using the same signing policy. Fill `prerelease_tag` with a non-`v` semver such as `2.1.0-rc.1`. When `target=all`, publish to GitHub `--prerelease` and ModelScope `releases/prerelease/<tag>/` plus `releases/prerelease/latest/`. A single-platform prerelease builds that platform and skips publish.

Official releases are still created by pushing a `v*` tag, not by filling the dispatch form. Do not put `v0.9.1` in `prerelease_tag` or `signed_version`.

Installed macOS and Windows packages check the configured enterprise feed on startup, every six hours, after a sufficiently long sleep, and on manual request. Unpackaged development runs do not check this feed. Prereleases and downgrades are not offered. Packaging accepts optional `DTT_UPDATE_URL` for an anonymously accessible HTTPS update directory. Missing, empty, or whitespace-only values use the enterprise login origin instead. Nonempty invalid values fail packaging. The builder validates the URL, adds a trailing slash, and writes it into the installed app's `resources/app-update.yml`. The build also embeds `dshDesktopUpdatesEnabled` in the application package metadata. The update manager checks this policy before initializing an updater or scheduling checks. Launch-time environment variables do not override the embedded URL or enablement. `ops/nginx/work-updates.conf` remains an upstream deployment example. Exporting Actions artifacts does not deploy an update feed.

All packages, including branch CI and tagged releases, use app ID `com.tantanai.eai`, login scheme `tantanai`, and the `tantanai` directory in OS application data. On Windows, this ID is used for shell notifications and determines the NSIS installer GUID. Packages use `TanTan-AI.exe` on Windows and mount macOS DMGs as `TanTan-AI v<version>`. Branch packages replace the release app and share its Profile. The first launch under `tantanai` creates a fresh Profile and leaves data from the previous paths in place. Only unpackaged source development uses `tantanai-dev` and `tantanai-dev://login`. Verify fresh installs and upgrades between branch and tag builds on native Windows.

Old installed Windows builds that require the previous publisher certificate may reject unsigned online updates. Verify fresh installation and upgrades on each native OS.

Formal release builds export `luokui-ai-mac-arm64.zip`, `luokui-ai-mac-arm64.dmg`, `latest-mac.yml`, and `latest.yml` as separate Actions artifacts, in their original formats, with one-day retention. When Intel macOS is enabled, `luokui-ai-mac-x64.zip` and `luokui-ai-mac-x64.dmg` are included in the same export and the merged macOS YAML. These uploads run after draft asset verification and final package/update-hash checks. Formal tags do not require a ModelScope token, upload to ModelScope, or verify an upstream public feed. The GitHub Release continues to provide the DMGs and Windows installer. Copy all exported Actions artifact files and the Windows EXE from the Release to the same anonymously accessible HTTPS directory on the enterprise update server (for example, Silo). Upload the packages first and the YAML files last, and verify every URL referenced by the YAML. Release verification checks the hashes of every exported package. Actions artifacts are build outputs, not a public client update endpoint.

On macOS, clicking Update downloads the matching DMG in the background (ARM64 under Rosetta). Save your work and click **Install and restart** once the download completes. The updater rechecks the SHA-512 against the HTTPS feed, mounts the image read-only, and verifies the staged app's bundle ID, version, and code signature. After the old app exits, a bundled helper replaces it and opens the new app without a completion dialog. If replacement fails, it attempts to restore the old app and records the recovery path in `mac-update.log` in the application logs directory.

The DMG updater relies on the trusted update server and the SHA-512 in its manifest, and it verifies the staged app's Developer ID signature in addition to its bundle ID and version. All CI macOS packages use the same Developer ID team, which keeps signing continuous across releases and updates. Keep publishing the ZIP assets for clients that still use the older updater. On native macOS, test a higher version in a test HTTPS feed on Intel and Apple Silicon, including Rosetta. Verify the app relaunches with the new version and retains its Profile. Test a wrong digest, a wrong bundle ID or version, and a non-writable install directory. Gatekeeper and application-management policy remain enabled.

On Windows, clicking Update downloads the x64 NSIS installer in the background and verifies its SHA-512 against `latest.yml`. The manifest and all package requests, including redirects, use HTTPS. The unsigned release relies on a trusted update server and its manifest for package integrity. After the download completes, save your work and click **Install and restart**. The updater rechecks the digest, then launches NSIS with `/S --force-run` on clean exit. The installer retains or restores the previous installation on replacement failure. Windows can still request elevation or block execution through its security policy.

On a native Windows test machine, install a production-identity build configured with a test HTTPS feed, then publish a higher version to that feed. Verify the downloaded state, click **Install and restart**, and confirm the new version opens automatically and retains its Profile. Exercise a custom installation path, a bad package digest and an occupied destination before releasing. On both platforms, quitting without explicitly confirming installation does not install the update.

## DTT builds

Local `npm run package:mac`, `package:mac:arm64`, `package:mac:x64`, and `package:win` default to `tantan-ai` and explicitly load `electron-builder.release.cjs`, with the same update-source selection on both platforms. Without `DTT_UPDATE_URL` or an `--ENTERPRISE_PLATFORM_ORIGIN` argument, production packages use the enterprise address saved in the application. macOS requests `/gateway/desktop-updates/latest-mac.yml`; Windows requests `/gateway/desktop-updates/latest.yml`. Until an address is configured, checks report a configuration error. An explicit `DTT_UPDATE_URL` takes precedence over the enterprise address. Existing development and delivery-test update policies are preserved. An explicit `DESKTOP_ARTIFACT_PREFIX` or builder configuration still overrides the packaging default; artifact naming does not change this branch's `DTT_UPDATE_URL` policy.

Version 1.2.0 shows actual update download progress along the bottom edge of the download notification. Interrupted Chromium transfers fall back to bounded HTTP/1.1 ranges; the complete installer must pass SHA-512 verification before installation is offered.

Pull requests targeting branches starting with `dtt` and pushes to those branches run macOS ARM64 and Windows x64 CI; Intel macOS is opt-in. Merging `dtt-develop` into `dtt` triggers CI via the push to `dtt`. Push runs upload development installers named `tantan-ai-mac-arm64.dmg` and `tantan-ai-windows-x64-setup.exe`, plus `tantan-ai-mac-x64.dmg` when Intel is enabled, and the corresponding update metadata.

Push a `dtt-vX.Y.Z` tag pointing to a commit reachable from a branch starting with `dtt` to publish a DTT release. The installed version is `X.Y.Z`. The workflow stages and verifies the `tantan-ai` installers and update assets, then publishes under the DTT tag with GitHub's Latest setting disabled. Manual DTT builds store their packages in GitHub drafts. The `signed` and `prerelease` modes prefix the draft's tag with `dtt-` to keep the usual version numbers available to both products.

Set the optional `DTT_UPDATE_URL` repository variable to an explicit DTT HTTPS update directory. For that directory, publish the `tantan-ai` installers and macOS ZIPs before uploading their update YAML files. An empty value selects the enterprise gateway feed for DTT release builds. The `tantan-ai` prefix applies to deliverable filenames and release titles. All packages use the same TanTan-AI install identity.

## Build layout and timing

`windows-preflight` runs type checking and portable release/handoff/update-metadata tests on GitHub-hosted Ubuntu. Native dependency installation, Office/PPT preparation, application packaging, recovery UI checks, and packaged runtime checks remain on GitHub-hosted Windows. macOS ARM64 uses `macos-15`; Intel uses `macos-15-intel`. Shared runtime inputs are prepared on `macos-15`. No self-hosted runner or UKey signing job is required.

Windows builds the final unsigned NSIS installer once, then stages the installer, blockmap, and `latest.yml` in the draft Release. Every macOS release and development package signs and notarizes the app before generating the DMG/ZIP and update metadata. The app's signature, signing team, and stapled ticket are checked before the upload. Draft download digest checks and final package/header/update-hash checks must pass before publication.

CI builds each native application once, preparing Office/PPT inputs in that build, then invokes `npx --no-install vitest run` directly so npm pretest hooks do not assemble the inputs again. Windows uses `--config vitest.windows.config.ts` by default: serial platform regressions for Windows UI/process behavior, paths (including workbench junction containment and Office engine resolution), Profile and generation loading, packaging, and updates. The ARM64 macOS job runs the full suite; Intel retains its native build and packaged-runtime checks without a second full suite. Enable `windows_full_tests` on manual dispatch when changing shared runtime dependencies or investigating a Windows-specific regression that falls outside this subset. New Windows regressions must be included in `vitest.windows.config.ts` if their filename does not match an existing pattern.

After the single application build and tests, CI calls the Windows builder adapter directly to package the existing output. This retains the custom directory installer and resource editing without calling a `package:*` script that would build again. The three-scale recovery UI check is opt-in with `windows_recovery_ui`; enable it when changing recovery pages, Safe Mode, titlebars, or display scaling. It captures screenshots and verifies recovery actions and layout at 100%, 125%, and 150% on native Windows. Diagnostics are archived as `windows-recovery-ui.tar.gz` in the development draft Release when requested, including after a failed UI check if files were produced.

The packaged Harness smoke remains enabled for manual Windows dispatches. It runs the unpacked application outside the repository, checks the bundled Node and Koffi native binding, reaches authenticated Harness HTTP/RPC, creates a workspace and session, and checks for crashes or runtime errors. It does not establish visual UI activation or final-installer installation/upgrade acceptance. Formal tag runs retain their existing behavior and do not run this smoke.

Local `npm test` and `package:*` commands still prepare their own inputs. Local `npm run test:windows` prepares only PPT, without the Python/Office payload. Installers are uploaded directly as GitHub Release assets without an additional archive. Formal publication reuses the full history fetched by checkout to generate GitHub release notes, with validation and a deterministic fallback. The obsolete DSH archive-backfill workflow and orphaned version-index declaration have been removed: LUOKUI-AI does not expose that rollback index, and the old workflow targeted the DSH repository. Existing remote archives are unaffected.

The [Build desktop installers workflow](../.github/workflows/desktop-build.yml) packages development installers for macOS ARM64 and Windows x64 by default; the Intel macOS package is opt-in. Select `build_mac_x64` on a manual dispatch, or set the repository variable `DESKTOP_BUILD_MAC_X64=true`, to include it. Every enabled macOS architecture uses Developer ID signing and notarization for pushes, same-repository pull requests, and manual dispatches. Fork pull requests skip the job because they cannot receive signing secrets. Windows packages built from a branch push or tag install the pinned `ssign` client, sign with the Certum SimplySign certificate, and verify the result with `Get-AuthenticodeSignature`, while pull-request builds stay unsigned and never receive the signing secrets. The `Release desktop installers` workflow defaults to macOS ARM64; set `build_mac_x64` or `DESKTOP_BUILD_MAC_X64=true` to publish Intel as well.

Pushes to CI-enabled branches, including PR merges, upload each `.dmg` and `.exe` as a directly downloadable Actions artifact under its original filename with one-day retention. The default `develop` installers are `luokui-ai-mac-arm64.dmg` and `luokui-ai-windows-x64-setup.exe`; `luokui-ai-mac-x64.dmg` is added when Intel macOS is enabled. DTT runs use the filenames listed under DTT builds. Branch installers use the same app ID, login protocol, and user-data directory as tagged releases. Builds also export and upload the corresponding `latest-mac-arm64.yml`, `latest-mac-x64.yml`, or `latest.yml`, recording the update package's version, SHA-512, size, and modification time. Only the installers and YAML files are uploaded; ZIPs and blockmaps are not added to Actions artifacts. All uploaded files retain their original format, expire after one day, and are replaced on reruns. PR runs do not export or upload these update assets. The macOS manifests reference the ZIPs, which remain available from formal tag builds. Packaged branch builds use the enterprise update source.

The release workflow uses per-run draft Releases for development packages and recovery diagnostics. Test-channel, prerelease (including single-platform), and formal builds use versioned draft Releases for cross-job handoff. Draft assets do not expire automatically. Delete obsolete drafts manually after downloads and diagnosis are complete.

The macOS and Windows jobs stage their final installers and update assets directly. Publish jobs check draft asset sizes and SHA-256 digests, then verify the complete release set when all platforms are present. Formal runs export the update ZIPs, DMGs, and YAML files to Actions artifacts before pruning the draft Release to the two DMGs and Windows EXE. Complete pre-release runs retain their existing public metadata checks and pruning. Test-channel and single-platform prerelease runs leave their GitHub Release as a draft. The inherited test and prerelease modes still mirror their update assets to ModelScope; the formal release path does not. GitHub generates source-code archives from the tag separately. A failed run leaves the draft for inspection and retry; it must not be presented as a published release.

The NSIS directory installer stages files before shutting down the previous application, promotes the staged directory, and restores the old directory if promotion fails. A user-selected different installation directory remains a separate installation. Native installation and rollback acceptance must still be run on Windows; workflow-level staging checks do not cover that behavior.

PPT packages are generated under `.build/ppt-runtime/packages/` and overlaid into the Electron package. The `afterPack` gate checks ASAR unpacking, the generated `dsh-ppt` and `dsh-ppt-composer` payloads, and the offline Office runtime. A successful source build alone does not verify the packaged paths.

## Rebuilding a macOS installer from an existing app

Pass the `.app` bundle itself to `--prepackaged`, for example `--prepackaged "dist-dev/mac-arm64/LUOKUI-AI.app"`. Electron Builder treats this argument as the application bundle and copies it into the image under the product name. Passing the containing `mac-arm64` directory creates a nested `.app` directory that Finder cannot launch.

Before delivering a rebuilt DMG, mount it read-only and check the top-level application has `Contents/Info.plist`, its executable in `Contents/MacOS/`, and `Contents/Resources/app.asar`. Compare the mounted ASAR and enterprise plugin files against the selected build. Store artifacts in a distinct delivery folder with their commit and SHA-256 checksums.

## Native packaging runners

The release and daily workflows use GitHub-hosted native runners: `macos-15` for ARM64, `macos-15-intel` for Intel, and `windows-2022` for Windows x64. `verify-target` checks the executing OS and architecture before packaging. Local packaging must also run on the corresponding native OS. Linux cannot build the locked Office runtime for these targets.

Shared runtime preparation caches Office downloads, templates, and generated PPT inputs. Windows caches Electron, electron-builder, and verified Office downloads before `npm ci --prefer-offline`; the cache never substitutes for native verification. Portable release checks and publication run on Ubuntu.

## Signing and publishing configuration

The checked-in `package.json` keeps electron-builder's local-only signing default so source builds work without a certificate. Every macOS package produced by either GitHub workflow uses `scripts/package-signed-macos.sh`, which overrides that default with Developer ID distribution signing and notarization. There is no unsigned or ad-hoc CI fallback. Local Windows packaging without `DESKTOP_WINDOWS_SIGNING` set keeps icon/version resource editing and produces an unsigned installer so source builds work without a certificate; every Windows build in either workflow sets `DESKTOP_WINDOWS_SIGNING=certum` and signs. Update metadata includes SHA-512 digests.

Set these repository Actions secrets before running any macOS workflow job. Every macOS job consumes them.

| Secret | Value |
| --- | --- |
| `DTT_MAC_CSC_LINK` | Base64 of a `.p12` containing the Developer ID Application certificate and private key |
| `DTT_MAC_CSC_KEY_PASSWORD` | Password used to export the `.p12` |
| `DTT_APPLE_ID` | Apple account email authorized to notarize for the team |
| `DTT_APPLE_APP_SPECIFIC_PASSWORD` | App-specific credential generated for that account |
| `DTT_APPLE_TEAM_ID` | The 10-character team ID at the end of the certificate name |

Missing credentials, a signature from the wrong team, or a missing stapled app ticket fail the macOS job without uploading its package or falling back to another signing mode. Use a manual `signed` dispatch for `macos` to validate the signing setup, then install and launch the resulting DMGs on both native architectures when Intel is enabled. Review and protect the release refs that can use these repository secrets.

### Windows Authenticode signing

Every Windows job in both workflows downloads the pinned `ssign` 0.1.12 release, verifies its SHA-256, and signs the application executable, installer and uninstaller while electron-builder packages them. `signExts` narrows signing to the artifacts we ship, so Microsoft- and third-party-signed helpers under `resources/` (such as node-pty's `OpenConsole.exe` or the bundled Python runtime) keep their own signatures instead of failing on ssign's existing-signature check. `scripts/ssign-windows-hook.mjs` reads the certificate from the environment, keeps the TOTP seed off the command line, and requests a Certum RFC 3161 timestamp. `forceCodeSigning` fails the build instead of producing an unsigned installer, and the workflow then rejects any artifact whose signature is not `Valid`, timestamped, or issued to the configured publisher. Update metadata records the publisher so installed builds reject updates signed by a different certificate.

| Name | Kind | Value |
| --- | --- | --- |
| `CERTUM_EMAIL` | Secret | Certum SimplySign account email |
| `CERTUM_OTP` | Secret | Base32 TOTP seed, or the whole `otpauth://` URI, from the SimplySign reset/QR flow; treat it as a private key |
| `WINDOWS_PUBLISHER_NAME` | Variable | Signer certificate subject in Microsoft DN form, for example `CN="Example Ltd.", O="Example Ltd.", L=Shanghai, S=Shanghai, C=CN`; values containing commas keep their double quotes |

Certum's resetseed URI uses SHA-256 with 6 digits and a 30-second period. `ssign` reads `algorithm`, `digits`, and `period` from a full `otpauth://` URI and defaults to SHA-256 for a bare Base32 seed, so a local `oathtool --totp -b` check needs `--totp=SHA256 --digits=6 --time-step-size=30s` to match SimplySign and Google Authenticator. A `resetseed` link is single-use and expires; if it expired before the seed was saved, request a new one and store the new value in `CERTUM_OTP`. Missing signing values fail the Windows job instead of falling back to an unsigned package.

Only the inherited test and prerelease publication paths require `MODELSCOPE_TOKEN`. Optional generated release and testing notes use `MODELS_TOKEN` for Copilot. Tag pushes and complete prereleases continue to verify draft asset digests, package structure, and update hashes before publishing. Creating or building a package is separate from publishing it.

Set the GitHub repository variable **Settings → Secrets and variables → Actions → Variables → DTT_UPDATE_URL** only when a build must use a public update directory, for example `https://updates.example.com/desktop/`. Both the release and branch packaging workflows pass it into the build. Leave it unset to use the enterprise login origin. A nonempty invalid URL fails packaging. Development and delivery-test packages use the enterprise update source by default. The URL must point to a directory, not `latest-mac.yml` or `latest.yml`, and cannot contain embedded credentials, a query, or a fragment. Use HTTPS for distribution.

Local production commands (set the environment variable in the same shell first to enable online updates; omit it to disable them):

```bash
# macOS / POSIX shell
export DTT_UPDATE_URL="https://updates.example.com/desktop/"
```

```powershell
# Windows PowerShell
$env:DTT_UPDATE_URL = "https://updates.example.com/desktop/"
```

```bash
# On an ARM64 Mac
npm run package:mac:arm64
# On an Intel Mac
npm run package:mac:x64
# On Windows x64
npm run package:win
```

Production outputs go to `dist`; `package:dev:*` outputs go to `dist-dev`. Both use the display name `LUOKUI-AI`. Packaging commands use `--publish never`. Native installed-app checks are still required; passing portable tests or generating update YAML does not prove successful installation or update.
