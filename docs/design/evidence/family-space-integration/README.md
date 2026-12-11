# UC-113 · Unified integration checkpoint (not ready for PR)

Base main: `6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd`.
Both exact component histories are retained by ordinary merge:
backend `02792562278e3a45ec6d9e1c6b9be07cb44183df` and UI
`de44c82ed2e642dc0c6aa0faa8f1eb87d6257a07`.

This checkpoint connects the controlled family presentation and typed
SDK client at the top-level Files page. No change to existing FileBrowser,
FileList or their application e2e fixtures. The new area is conditional
on the existing confirmed host capability; legacy Shared storage remains
the default and renders as before when family is not offered. The client
uses confirmed folder list, contents, members/grants and explicit
operation responses, distinguishes pending/unavailable/empty, and does
not implement server authority. The current attachment response is a
browser download; no inline/active document preview is provided. No
unsupported overwrite, delete or onward-share controls.

The already integrated Settings Family entry remains unchanged. The
new Core synthetic test drives the actual Settings and Files entry
points with fictional HTTP responses, including membership, own folder
and nested document, recipient View/Edit, explicit share/revoke, rejoin
and ordinary replacement-account snapshots, unavailable/retry and Shared
storage. These are UI fixtures, not backend or security qualification.

## Verified and remaining

- Files 62/62 unit tests, build/typecheck; Core 188/188 unit, architecture,
  format/lint, typecheck, build and JS budget 144.6/150 KiB on the initial
  combined production code. After a small attachment-navigation correction,
  scoped lint and Files build were repeated; the full set was not repeated.
- **BLOCKED:** targeted compact-light integrated browser test twice failed
  at the same first family-area keyboard transition after successful
  synthetic Settings enrollment and visible Shared storage.
  `core/frontend/tests/family-space.spec.ts:70–72`: focus Shared storage,
  press ArrowRight, expect My files focused. Both Playwright focus and
  the active element of the app's own ShadowRoot remained unconfirmed.
  It did not reach subsequent content steps. No passing integrated
  screenshot matrix, axe or complete browser acceptance is claimed.
- Next scoped step: replace or fix the area selector's roving-focus behavior
  in the application ShadowRoot, preserving DS2 and real keyboard Tab/
  Enter reachability; then execute the existing integrated scenario
  and capture only actual successful states. Do not relax the test or
  alter legacy FileBrowser/FileList.
- The existing Storage workflow includes the planned new integrated test;
  no new workflow, elevated permissions or infrastructure were introduced.
  It is not a passing CI claim.

Existing [initial Files](../family-files-ui/README.md),
[connected synthetic Files](../family-files-ui-connected/README.md),
[Settings Storybook](../family-settings-ui/README.md) and
[integrated Settings](../family-settings-integrated/README.md) evidence
remain historical. No screenshots were substituted for the failed
unified route.

Runtime readiness remains independently **BLOCKED**:
[B1 foundation](../../../../apps/files/FAMILY-FOUNDATION.md) records
synthetic native-process evidence and NOT RUN PostgreSQL lifecycle
migration, Debian 13/systemd, package/runtime activation and private-root
qualification. No real accounts, rights, host operations, live documents,
credentials or Backup qualification were attempted. The current branch
is a checkpoint only, not a product-ready release or Draft PR.
