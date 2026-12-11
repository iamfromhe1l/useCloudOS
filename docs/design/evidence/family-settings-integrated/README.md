# UC-113 B · Settings integration and Files client handoff

Intermediate branch checkpoint, not a separate release. The integrated
Settings UI uses the ordinary Core request client in the existing
**Settings → Account & trust → Manage family** view. All browser requests
during these checks were synthetic. No real account, server, share, data or
permission operation was performed.

## Settings integration

- `core/frontend/src/features/family-settings/index.ts`: controlled presentation,
  existing API connector and account state types. The formerly isolated
  component moves into the feature layer to comply with the frontend
  architecture; its Storybook fixture remains available.
- `widgets/settings-shell/AccountSettings.tsx`: existing Account & trust
  destination, with an admin-only Family entry after a confirmed session.
  No global navigation, user role or authorization changes. No family member
  request while the actor is ordinary or unconfirmed. A direct ordinary
  route shows unavailable. API enforcement remains with Core.
- The connected component reads the confirmed accounts list, emits an explicit
  enrollment/exclusion only after confirmation, then reads the list again.
  There is no optimistic success; a pending/failed/paused read is not an empty
  list. Failed changes show a generic message and retry; membership does not
  establish any folder grant. Exclusion does not delete documents or account.
  Re-enrollment of the same existing account is intended to restore own
  documents, not earlier shared grants. This UI does not establish actual
  document access or Backup coverage.

## Files typed client (not yet mounted)

`apps/files/frontend/src/shared/api/family/index.ts` exports `familyApi`,
`familyAttachmentURL` and typed response shapes using the existing
`createUseCloudClient('files')` contract. Ordinary folder/entry listing,
personal folder and directory creation, member picker, explicit sharing
changes, new-file upload and attachment URLs only. No calls occur at import.
API failures are propagated through the existing SDK; final integration
must map them to the controlled unavailable/pending/confirmed UI states.
No overwrite/delete/other unsupported operations are added.

The latest [B1 contract at 470d3c83](https://github.com/iamfromhe1l/useCloudOS/blob/470d3c83c6c5efc490aec0d9d5c50b480007fbaa/apps/files/FAMILY-FOUNDATION.md)
distinguishes opaque Files picker/grant subject identifiers from Core
Settings account IDs. The Files client receives the picker ID; the
presentation only offers change/removal when the member is confirmed by
the supplied member picker. Fixture picker IDs are deliberately distinct
from Settings account IDs. Earlier [Files evidence](../family-files-ui-connected/README.md)
and [Settings Storybook evidence](../family-settings-ui/README.md) remain
historical.

Remaining for final integration after A1/B1: mount an appropriate Files
controller in the approved navigation, drive view states and paging from
confirmed SDK calls, map current host context/availability, translate
intent results and attachment operations into the existing ordinary user
flow, and run the unified synthetic browser journey. No changes to
FileBrowser/FileList, existing Shared storage, Core backend, route
authorization, or app permissions in this checkpoint.

## Actual synthetic Settings evidence

Compact 390×844 and desktop 1440×900, light/dark. The actual Settings entry
uses synthetic GET/PUT/DELETE fixtures for fictional accounts; the test
checks explicit confirmation, cancel, pending re-read, failure/retry,
confirmed state and focus return. An extra compact scenario checks that
an unconfirmed/ordinary session makes no family administration requests.
Scoped axe has no critical/serious findings.

| State | Compact light | Compact dark | Desktop light | Desktop dark |
| --- | --- | --- | --- | --- |
| confirmed | [PNG](confirmed-compact-light.png) | [PNG](confirmed-compact-dark.png) | [PNG](confirmed-desktop-light.png) | [PNG](confirmed-desktop-dark.png) |
| confirmation | [PNG](confirmation-compact-light.png) | [PNG](confirmation-compact-dark.png) | [PNG](confirmation-desktop-light.png) | [PNG](confirmation-desktop-dark.png) |
| waiting | [PNG](waiting-compact-light.png) | [PNG](waiting-compact-dark.png) | [PNG](waiting-desktop-light.png) | [PNG](waiting-desktop-dark.png) |
| change-failed | [PNG](change-failed-compact-light.png) | [PNG](change-failed-compact-dark.png) | [PNG](change-failed-desktop-light.png) | [PNG](change-failed-desktop-dark.png) |
| unavailable | [PNG](unavailable-compact-light.png) | [PNG](unavailable-compact-dark.png) | [PNG](unavailable-desktop-light.png) | [PNG](unavailable-desktop-dark.png) |

Checks: Files 9/9 scoped unit, Core 3/3 scoped unit, 5/5 Settings Chromium
(one role case compact-only), one compact Settings hierarchy regression
and one compact sharing regression, scoped format/lint, Files typecheck,
Core build/budget (initial JS 144.6 / 150 KiB) and architecture graph.
The four Settings captures were repeated separately because the subsequent
existing-regression run cleared the initial output; no application
changes between successful runs. Previous PNG matrices were not regenerated.

```sh
npm run build:shared
npm run typecheck -w @usecloud/files
npm run test -w @usecloud/files -- src/shared/api/family src/widgets/family-space
npm run test -w @usecloud/core-frontend -- src/features/family-settings
npm run build:budget -w @usecloud/core-frontend
USECLOUD_CHROMIUM=/usr/bin/chromium npm run visual:test -w @usecloud/core-frontend -- --config playwright.settings-family-integrated.config.ts --project=compact --project=desktop --workers=2
```

Real authority, membership lifecycle, root provisioning, package/runtime
activation, documents and Backup have not been verified by this UI package.
