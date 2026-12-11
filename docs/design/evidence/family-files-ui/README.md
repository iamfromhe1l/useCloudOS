# UC-113 · Family files presentation package (B)

Historical initial prototype: see [updated contract and connected journey](../family-files-ui-connected/README.md). The captures below retain their initial provenance.

**Intermediate integration evidence only.** The Files application does not
import the new component, and no production route or current Shared storage
behavior changes. The isolated Vite fixture mounts it using fictional data,
local state and a synthetic delayed result. It does not call any API, touch
a file, or change actual access. The fixture banner makes this explicit.

## Component handoff

Public entry: `apps/files/frontend/src/widgets/family-space/index.ts`
(`FamilySpace` and presentation types). The Files integration owns the
selection, list, folder contents and sharing state; it supplies them as
controlled props. It resolves identity and authoritative access separately.
The component is **not** an authorization mechanism.

- `section`: mine or shared; `folders`: loading, error or confirmed ready
  list of opaque IDs, names, owner display names and confirmed access labels.
  Never mix Shared storage with personal folders.
- `selected`: optional confirmed folder summary and entries (independent
  loading/error/ready). The optional sharing view contains only the adapter's
  existing selectable members and confirmed shares, or explicit loading/error.
  It must not be supplied to an unconfirmed recipient. It is not a domain/API
  type. Names are display values; the component emits IDs only.
- `onSectionChange`, `onOpen`, `onBack`, `onRetryFolders`,
  `onRetryEntries`, `onRetrySharing`: intents. No filesystem semantics,
  routes or data fetches are encoded.
- Owner sharing UI emits `onSaveSharing(memberId, access)` or
  `onRemoveSharing(memberId)` (after confirmation). `changePending` and
  `changeError` are supplied externally; displayed grants are never changed
  optimistically by the component. Adapter supplies the next confirmed
  list or failure. The member list includes existing selectable recipients.
  On integration the owning application must resolve folder context, current
  identity and authoritative access for every operation independently.
- Recipients see View only or Can edit, with text explaining supported
  ordinary changes, no onward sharing and no final deletion of another
  person's files. Existing file-operation controls are intentionally not
  embedded; their integration is a separate package. No public links.
- Backup coverage of personal folders is explicitly unconfirmed.

This contract does not prescribe a storage schema, Core/Files API or
transport, nor change platform roles. It is a UI handoff for A1 and B1,
not a standalone product or a release.

## Chromium evidence

390 × 844 compact and 1440 × 900 desktop, light/dark. Actual fixture
viewport captures (the longer sharing form scrolls). Scope axe includes
the component region; zero violations in tested states. Keyboard checks
navigate sections, open and return, change an existing recipient, cancel
and confirm fictional removal, recover from a fictional change failure,
and check no unexpected external/API/non-GET requests.

| State | Compact light | Compact dark | Desktop light | Desktop dark |
| --- | --- | --- | --- | --- |
| mine | [PNG](mine-compact-light.png) | [PNG](mine-compact-dark.png) | [PNG](mine-desktop-light.png) | [PNG](mine-desktop-dark.png) |
| shared | [PNG](shared-compact-light.png) | [PNG](shared-compact-dark.png) | [PNG](shared-desktop-light.png) | [PNG](shared-desktop-dark.png) |
| viewer | [PNG](viewer-compact-light.png) | [PNG](viewer-compact-dark.png) | [PNG](viewer-desktop-light.png) | [PNG](viewer-desktop-dark.png) |
| editor | [PNG](editor-compact-light.png) | [PNG](editor-compact-dark.png) | [PNG](editor-desktop-light.png) | [PNG](editor-desktop-dark.png) |
| sharing | [PNG](sharing-compact-light.png) | [PNG](sharing-compact-dark.png) | [PNG](sharing-desktop-light.png) | [PNG](sharing-desktop-dark.png) |
| remove | [PNG](remove-compact-light.png) | [PNG](remove-compact-dark.png) | [PNG](remove-desktop-light.png) | [PNG](remove-desktop-dark.png) |
| change-error | [PNG](change-error-compact-light.png) | [PNG](change-error-compact-dark.png) | [PNG](change-error-desktop-light.png) | [PNG](change-error-desktop-dark.png) |
| waiting | [PNG](waiting-compact-light.png) | [PNG](waiting-compact-dark.png) | [PNG](waiting-desktop-light.png) | [PNG](waiting-desktop-dark.png) |
| unavailable | [PNG](unavailable-compact-light.png) | [PNG](unavailable-compact-dark.png) | [PNG](unavailable-desktop-light.png) | [PNG](unavailable-desktop-dark.png) |
| empty | [PNG](empty-compact-light.png) | [PNG](empty-compact-dark.png) | [PNG](empty-desktop-light.png) | [PNG](empty-desktop-dark.png) |

## Reproduction

From the repository root with installed locked dependencies:

```sh
npm run build:shared
npm run typecheck -w @usecloud/files
npm run test -w @usecloud/files -- src/widgets/family-space/FamilySpace.test.tsx
USECLOUD_CHROMIUM=/usr/bin/chromium npm run test:e2e -w @usecloud/files -- --config playwright.family-space.config.ts
```

The default browser is Playwright Chromium when USECLOUD_CHROMIUM is not set.
No integration, actual folder sharing, real installation, protection by
Backup or authorization behavior has been verified by this package.
