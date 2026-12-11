# DTT exact boundary review

Maintainer review requested for the mechanism and the exact scope of the Desktop v1.4.2 integration. The path ledger records the unchanged verifier’s rejections. Each disposition is a starting point for review and requires an explicit decision.

| Input | Pinned object |
| --- | --- |
| Desktop candidate (local) | `a509375f7bf982abc68edcd22374bfdcaf422c8f` |
| Candidate tree | `97c468af224f12f88e4c397b7916c017c4f0286b` |
| DTT first parent | `2bf937fb28399f741a6d1e5d6b185c51fb7e48f0` |
| Desktop second parent | `71871496f42b53578e9143ac592a1a48b960fa08` |
| Reviewed `upstream/V0.14.1` | `9c43780d32cfe6ee49597a8a03b5a8714b5260ed` |
| Common ancestor | `bbc7494aa9ed1cda0b89888264d7ee74a26ec50e` |

## Verifier output

`npm run verify:boundary` exited 1 on this clean candidate. Of 1,280 checked paths, 863 were outside the static path rules. Eight passed the existing exact-blob overrides and 855 were rejected. The latest addition to the rejection list is the optional Workbench color test.

| Rejected disposition | Paths |
| --- | ---: |
| DTT first-parent bytes; confirm required product baseline behavior | 659 |
| integration bytes; inspect functional diff and applicable acceptance evidence | 193 |
| integration bytes; isolates the RunningStatus interval and checks elapsed time, one live announcement, and cleanup on unmount | 1 |
| requires deletion review; current override cannot represent absent files | 1 |
| requires mode or type review; current override supports regular 100644 only | 1 |
| **Total** | **855** |

The eight existing exact matches are:

- `cordis.yml` (`100644`, `85a037023111579a8c3f0ec80ef720ba52f5f776`)
- `docs/desktop-deep-links.md` (`100644`, `28d640560366021e4b2f1cca57eb42bc4e114392`)
- `docs/desktop-product-identity.md` (`100644`, `d0764cc748db650fca5e3bab674a88f69230c7c9`)
- `docs/enterprise-workbench-offline-install.md` (`100644`, `6398c7ad1b65465b4817a26985b52da765b2b7ad`)
- `src/main/shell/deep-links.ts` (`100644`, `773bac89cc2bb952c2c7098fb2d5ec77eca3d12b`)
- `src/main/shell/product-identity.ts` (`100644`, `cb05239f6d749634d4be2fb74e2a99debdc0cc45`)
- `test/shell/deep-links.test.ts` (`100644`, `804387cceb609ee3d3f5cbdf6afcf5a87e5275ec`)
- `test/shell/product-identity.test.ts` (`100644`, `0638a19805e219cbe07d406fe4120ee770c8323a`)

## Candidate refresh

### RunningStatus timer

`test/workspace-conversation.test.mjs` limits the fake clock to time reads and interval functions while retaining the timer cleanup assertion. Its reviewed candidate blob is `100644:cc0661e42e403201e6c962b90dccb826b2889b0f`. On `22b1f5e9`, the focused workspace and boundary-contract suites passed 36 tests across two files. The comparison of `574a71e9d59ecf1b7984ecd63c7d3574b23c30f5` and `22b1f5e9f413d783802e1b9e765ba334b500c60d` found 852 rejected paths in each candidate. The RunningStatus test was the only changed object among those paths, leaving 851 unchanged. This comparison predates the Repair Agent and Workbench corrections.

The current exact-blob mechanism cannot cover either `.github/scripts/github_release_notes.py` (mode `100755`) or the deletion of `test/feishu-release-notes.test.ts`. Please record a separate disposition for each.

### Repair Agent navigation

After `22b1f5e9f413d783802e1b9e765ba334b500c60d`, an Electron trace showed the outgoing page saving its ordinary session after Repair Agent selected the new session. The replacement page then received conflicting session data and left the draft out of the work composer. The candidate writes repair navigation while the replacement preload reads its storage snapshot. The regression exercises the late write, a foreign window request, and cancellation. Three serial focused runs each passed 34 tests, including the real Electron launcher, repair draft and storage contracts, viewport, and RunningStatus.

| Path | Candidate mode and blob | Review scope |
| --- | --- | --- |
| `src/main/shell/app.ts` | `100644:9732389d1d97753fd30ecf486871bce76f96d5f4` | Changed candidate blob |
| `src/main/shell/desktop-storage-bridge.ts` | `100644:06a0d52124c81857613bfc791c6d176e61618b27` | Added to the rejection list |
| `test/shell/desktop-storage-bridge.test.ts` | `100644:d114dd5a29e6588e56c7eb6b141c7ffeb6539d0c` | Added to the rejection list |

The Repair Agent changes brought the rejection count to 854 on `a0ac370a`. The current ledger also includes the later Workbench fixture correction.

### Workbench color fixture

`test/workbench-button-colors.test.mjs` exercised a minified identifier absent from the installed alpha.3 theme bundle. It now reads the theme package's exported `src/styles/design-platform.css`. The real Chromium assertions still exercise both themes, two viewport widths, three Workbench surfaces, and interaction states. The fixture now also checks that the theme supplies its foreground token. The five opt-in macOS fixture files passed 21 tests in total.

The only candidate tree change after `a0ac370ac05a1355a0fdfd0473a35840e25593f3` is `test/workbench-button-colors.test.mjs` (`100644:1b88849c92f794d89acf68912428478f48cee3ce`). It adds one exact object to the rejection list. The preceding 854 ledger rows and the eight existing exact matches retain their identities.

## Review decisions

- Confirm whether the existing path and exact regular-file blob mechanism is appropriate for the DTT integration, including the trust source for every approved blob.
- Record which inherited DTT paths preserve required behavior and which integration changes need source review, upstream synchronization, or verification of a supported extension point. Use the actual object and mode for each path in `paths.tsv`.
- Decide how to handle the separately identified deletions and non-100644 entries. The current override matches only exact `100644` regular files; other entries need separate disposition and cannot be admitted by the current mechanism.
- Match signing scope to DTT #101. For changed runtime contracts, record the original v1.4.2 research or 3.1.0 clause, applicable regression test, and independent native or deployed QA evidence before final integration.
- Record approved and outstanding paths in PR review. Approval applies to reviewed paths and object identities only. A new candidate needs a fresh exact comparison, and the existing upstream reference and verifier still determine the gate result.

This review PR contains the inventory and review request. The candidate tree is held locally; source or diff evidence for any integration-only object should be provided through the repository’s approved review channel before approving that entry.
