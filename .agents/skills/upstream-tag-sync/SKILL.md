---
name: upstream-tag-sync
description: Assess, merge, adapt patches/overrides, verify, or inspect upstream release tags from https://github.com/dataelement/bisheng-desktop into this DTT secondary fork.
---

# Upstream Tag Sync

Select the requested operation from the user prompt and repository state. Inspection and dry-run conflict assessment never authorize merging back, updating baseline tags in shared branches, committing, or pushing.

| Request | Scope |
| --- | --- |
| Inspect / Assess tag | Fetch or compare `<current-base>..<target-tag>`, classify changes (minor patch vs Harness bump), list overlapping files with `DTT_UPSTREAM_OVERRIDES`, `patches-dtt/`, and `DTT_ALLOWED_PATTERNS`; stop with no edits |
| Sync tag on branch | Execute the full 8-step `git merge --no-ff` sync workflow on an isolated `sync/upstream-<tag>` branch and run all gates; stop before pushing or merging to main/develop unless authorized |
| Continue sync | Inspect unresolved conflicts, patch failures, or OID drift on an active `sync/upstream-<tag>` branch and finish only the authorized remainder |
| Verify & re-baseline | Update `scripts/verify-dtt-boundary.mjs`, `scripts/dtt-upstream-overrides.mjs`, `patches-dtt/manifest.json`, and run verification gates |

Read [docs/dtt-fork-sync-standards.md](../../../docs/dtt-fork-sync-standards.md) and root [AGENTS.md](../../../AGENTS.md) Section 0 before executing any step.

## Hard Guardrails

1. **Preserve merge ancestry**: Sync upstream `https://github.com/dataelement/bisheng-desktop` tags ONLY with `git merge --no-ff`. Never squash-merge upstream tags and never rebase shared history. Roll back regressions only via `git revert -m 1 <merge-commit>`.
2. **Zero-drift zones remain read-only**: `patches/`, `packages/dsh-desktop-client-ui/`, and `src/host/` MUST match the target upstream tag byte-for-byte (`git checkout --theirs -- patches packages/dsh-desktop-client-ui src/host`). Never register them in `scripts/dtt-upstream-overrides.mjs`.
3. **Strict dual-patch hygiene**: Never create or regenerate `patches-dtt/*.patch` after running `workspace:prepare`, `office:prepare`, `ppt:build`, or `install-brand-assets.mjs`. Regenerate ONLY on a clean `npm ci` `node_modules` tree where only Pass 1 (`patches/`) has applied (before Pass 2 / build prep), then sync `patches-dtt/manifest.json` (`file`, `sha256`, `intent`, `removalCondition`, `testFiles`).
4. **Debt ledger shrinks over time**: Do not heap business logic into upstream functions during conflict resolution. Extract self-contained customizations to `packages/dtt-desktop-ui/` or `packages/dtt-desktop-enterprise/` where feasible, and remove paid-down entries from `scripts/dtt-upstream-overrides.mjs`.
5. **Truthful reporting**: Never claim a check passed unless run after the final edit with zero unverified shortcuts. Explicitly report any skipped check (e.g., `web:pack` on mismatched Node version) and any suite requiring `--maxWorkers=1` serial verification.

## Standard 8-Step Workflow

1. **Assess blast radius**: Ensure the upstream remote points to `https://github.com/dataelement/bisheng-desktop`, fetch tags, run `git diff --shortstat <current-tag>..<target-tag>`, and compare root `package.json` (`version`, `@deepseek-ai/dsh-web-frontend` / `@deepseek-ai/dsh*`). Classify into same-Harness minor sync vs cross-Harness upgrade.
2. **Start isolated sync branch**: Create `sync/upstream-<target-tag>` from the active DTT integration branch (`git checkout -b sync/upstream-<target-tag>`) and run `git merge --no-ff --no-commit <target-tag>`.
3. **Resolve conflicts by boundary tier**:
   - Accept upstream verbatim in zero-drift zones (`patches/`, `packages/dsh-desktop-client-ui/`, `src/host/`).
   - Keep `packages/dtt-*`, `patches-dtt/`, `docs/`, `openspec/`, `.agents/`, `CLAUDE.md` intact and check exported API contracts from upstream.
   - Manually merge `scripts/dtt-upstream-overrides.mjs` files, prioritizing upstream fixes and moving separable DTT logic out into `packages/dtt-*`.
   - Merge `package.json` carefully, accept upstream deletions of obsolete files, and regenerate `package-lock.json` cleanly instead of hand-resolving lockfile conflicts.
4. **Clean install & adapt `patches-dtt/`**: Run `rm -rf node_modules && npm ci`. When Harness versions bump and a `patches-dtt/` overlay fails, read its `intent` and `testFiles` in `patches-dtt/manifest.json`, patch cleanly on a fresh post-Pass-1 `node_modules`, update `manifest.json` (`sha256` via `shasum -a 256`), and verify its behavioral tests pass.
5. **Re-baseline gatekeeper & overrides**:
   - Update the default upstream base tag in [scripts/verify-dtt-boundary.mjs](../../../scripts/verify-dtt-boundary.mjs) (`getDttUpstreamBase`) and its error text, and sync the reviewed baseline commit in [.github/workflows/dtt-verify-boundary.yml](../../../.github/workflows/dtt-verify-boundary.yml).
   - Update header tag, remove paid-down entries, and refresh exact blob OIDs (`git hash-object <file>`) in [scripts/dtt-upstream-overrides.mjs](../../../scripts/dtt-upstream-overrides.mjs).
   - Update default-tag assertions in [test/dtt-boundary-gate.test.mjs](../../../test/dtt-boundary-gate.test.mjs) if present, and audit `resolveId` seams in `build/bisheng-product.ts` and `electron.vite.config.ts`.
6. **Run full automated gates**:
   - `npm run verify:dtt-boundary`
   - `npm run typecheck`
   - `npm run build` (plus `npm run web:pack` when running the Node version required by `scripts/pack-web-runtime.mjs`)
   - `npm test` (if high parallel Electron/CPU load causes transient timeouts in specific suites, re-run every failed suite with `npx vitest run --maxWorkers=1 <files>` and confirm 0 functional failures)
   - `git diff --check`
7. **Isolated-profile real-user smoke**: Verify cold boot + `--safe-mode` isolation (`0` DTT styles, no `profiles/node_modules`, `0` unowned IPC errors), branding/About/theme sync, enterprise PKCE login & models, embedded Chat/Square/Capabilities/Knowledge, Work live turn + DTT context menu/delete modal, Office/PPT modes, and backend `0` 5xx / Tracebacks. Clean temporary profiles/processes afterwards.
8. **Report & finalize**: Record target tag, Harness version delta, conflict/debt-reduction summary, exact verification results (and any skipped/serial items), leaving commits/pushes explicitly gated on user authorization.
