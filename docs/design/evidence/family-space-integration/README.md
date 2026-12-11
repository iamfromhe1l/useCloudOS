# UC-113 · Unified synthetic Files and Settings acceptance

**Runtime readiness remains BLOCKED.** Base main
`6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd`. Both exact component histories
are retained by ordinary merge: backend
`02792562278e3a45ec6d9e1c6b9be07cb44183df` and UI
`de44c82ed2e642dc0c6aa0faa8f1eb87d6257a07`.

The controlled family presentation and typed SDK client connect through the
top-level Files page. No change to existing FileBrowser, FileList or their
application e2e fixtures. New areas are conditional on the existing host
capability: Shared storage remains the default and renders as before when
family is not offered. Folder list, contents, members/grants and explicit
operations depend on confirmed responses. Pending/unavailable is not empty.
The current attachment response is a browser download; no inline/active
document preview, overwrite, permanent deletion or onward sharing is offered.

## Keyboard correction

The earlier combined checkpoint `e9ce9fb` failed an actual roving-focus
transition in the application ShadowRoot. The three file areas are independent
navigation choices, not a tab widget: they now use ordinary DS2 PillButtons
in a labelled group with aria-pressed. Each is a native keyboard stop.
Tab/Shift+Tab, Enter and Space move/activate normally; no scripted focus or
removed arrow test for a tab widget. A scoped explicit solid 2px focus-visible
outline makes the focus state visible within the shadow root. The test checks
real focus, visible outline and viewport, current selection and return to
Shared storage.

## Synthetic acceptance

The actual Core Settings and Files application entries are driven with
fictional HTTP responses: explicit membership, ordinary participant personal
folder and nested document, recipient View/Edit, folder share/revoke, same-account
rejoin, ordinary replacement-account snapshots, unavailable/retry, and Shared
storage unchanged. These are UI fixtures, not backend authority qualification.

The native browser attachment is verified with the exact fictional bytes and
no failed download. A test-only built-preview config serves only that specific
synthetic attachment and blocks unhandled API/app-asset requests rather than
proxying to a backend. The normal product Vite config is unchanged. Earlier
targeted run had local preview proxy refusals from Chromium native downloads;
no backend was reached. Final scoped and matrix runs use the isolated fixture
and produced no proxy errors.

| State | Compact light | Compact dark | Desktop light | Desktop dark |
| --- | --- | --- | --- | --- |
| area-keyboard-focus | [PNG](area-keyboard-focus-compact-light.png) | [PNG](area-keyboard-focus-compact-dark.png) | [PNG](area-keyboard-focus-desktop-light.png) | [PNG](area-keyboard-focus-desktop-dark.png) |
| personal-created | [PNG](personal-created-compact-light.png) | [PNG](personal-created-compact-dark.png) | [PNG](personal-created-desktop-light.png) | [PNG](personal-created-desktop-dark.png) |
| member-upload | [PNG](member-upload-compact-light.png) | [PNG](member-upload-compact-dark.png) | [PNG](member-upload-desktop-light.png) | [PNG](member-upload-desktop-dark.png) |
| recipient-view | [PNG](recipient-view-compact-light.png) | [PNG](recipient-view-compact-dark.png) | [PNG](recipient-view-desktop-light.png) | [PNG](recipient-view-desktop-dark.png) |
| recipient-edit | [PNG](recipient-edit-compact-light.png) | [PNG](recipient-edit-compact-dark.png) | [PNG](recipient-edit-desktop-light.png) | [PNG](recipient-edit-desktop-dark.png) |
| rejoin-own | [PNG](rejoin-own-compact-light.png) | [PNG](rejoin-own-compact-dark.png) | [PNG](rejoin-own-desktop-light.png) | [PNG](rejoin-own-desktop-dark.png) |
| rejoin-shared-empty | [PNG](rejoin-shared-empty-compact-light.png) | [PNG](rejoin-shared-empty-compact-dark.png) | [PNG](rejoin-shared-empty-desktop-light.png) | [PNG](rejoin-shared-empty-desktop-dark.png) |
| unavailable | [PNG](unavailable-compact-light.png) | [PNG](unavailable-compact-dark.png) | [PNG](unavailable-desktop-light.png) | [PNG](unavailable-desktop-dark.png) |

Compact 390×844 and desktop 1440×900, light/dark. Actual viewport captures;
the longer content scrolls. Browser axe: no critical/serious findings.
The existing Settings screenshots are retained, not regenerated:
[Settings evidence](../family-settings-integrated/README.md).
Historical earlier matrices:
[initial Files](../family-files-ui/README.md),
[connected synthetic Files](../family-files-ui-connected/README.md),
[Settings Storybook](../family-settings-ui/README.md).

## Checks and reproduction

- Initial merged code: Files 62/62 unit, build/typecheck; Core 188/188 unit,
  architecture, format/lint, typecheck, build and budget (initial JS
  144.6/150 KiB). After the scoped selector correction: Files build,
  changed-file lint/format and Core typecheck were repeated, not broad
  unit/build matrices.
- Verified compact-light target then full integrated browser matrix:
  9 passed (4 unified journeys, 4 Settings journeys, 1 ordinary/unconfirmed
  session; desktop duplicate of the role check skipped). The existing Storage
  workflow runs the same config; no new job or permissions.

```sh
npm run build:shared
npm run build -w @usecloud/files
npm run build -w @usecloud/core-frontend
USECLOUD_CHROMIUM=/usr/bin/chromium npm run visual:test -w @usecloud/core-frontend -- --config playwright.family-space-integrated.config.ts --project=compact --project=desktop --workers=2
```

## Runtime limits

[B1 foundation](../../../../apps/files/FAMILY-FOUNDATION.md) records the
separate synthetic native-process evidence and runtime prerequisites.
Full Debian 13/systemd, PostgreSQL lifecycle migration 004/005, actual package
activation, physical devices, dedicated private-root provisioning/qualification
and Backup are **NOT RUN**. No real accounts, permissions, host operations,
live documents or credentials were used. The UI and native-process fixtures
are not evidence of production readiness. Final review and owner decision
remain required; no merge or Ready status is implied.
