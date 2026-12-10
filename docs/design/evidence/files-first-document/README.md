# Files: first document (UC-089)

The existing Files app is mounted in its browser fixture. The accepted #74
breadcrumb, Back/Forward and folder-scoped search behavior are unchanged.
The scenario opens Documents from Shared storage, waits for the listing, chooses
a synthetic local text file using the existing picker, sees an unconfirmed
upload after a synthetic 503, closes the report, checks the folder, deliberately
chooses the missing file again, and sees the successful result and refreshed list.
There is no automatic retry or change to the transfer contract.

Review follow-up: the long-destination scenario opens five fictional nested
folders. The complete destination and per-file outcomes live in a named
keyboard-focusable scroll region, while Close/Cancel stays fixed and fully
visible. At compact size the dialog is tested with a 200% root font size;
Tab/Shift+Tab and Home/End exercise the region and actions. A second fixture
returns an unconfirmed upload response after adding the file to its in-memory
listing: closing reveals the file, so no retry is needed. Unit assertions
also verify partial success and cancellation show incomplete guidance, never
completion or automatic resubmission.

All API requests are intercepted; the fixture accepts only the expected ordinary
listing and synthetic upload requests. The in-memory listing starts empty and
records a single fictional file after the retry in the first scenario, or
before returning the unconfirmed response in the long-destination scenario. No real
documents, storage, backend, or permissions were accessed.

| State                                | Desktop light                             | Desktop dark                             | Compact light                             | Compact dark                             |
| ------------------------------------ | ----------------------------------------- | ---------------------------------------- | ----------------------------------------- | ---------------------------------------- |
| loading                              | [PNG](loading-desktop-light.png)          | [PNG](loading-desktop-dark.png)          | [PNG](loading-compact-light.png)          | [PNG](loading-compact-dark.png)          |
| empty                                | [PNG](empty-desktop-light.png)            | [PNG](empty-desktop-dark.png)            | [PNG](empty-compact-light.png)            | [PNG](empty-compact-dark.png)            |
| uploading                            | [PNG](uploading-desktop-light.png)        | [PNG](uploading-desktop-dark.png)        | [PNG](uploading-compact-light.png)        | [PNG](uploading-compact-dark.png)        |
| error                                | [PNG](error-desktop-light.png)            | [PNG](error-desktop-dark.png)            | [PNG](error-compact-light.png)            | [PNG](error-compact-dark.png)            |
| success                              | [PNG](success-desktop-light.png)          | [PNG](success-desktop-dark.png)          | [PNG](success-compact-light.png)          | [PNG](success-compact-dark.png)          |
| saved                                | [PNG](saved-desktop-light.png)            | [PNG](saved-desktop-dark.png)            | [PNG](saved-compact-light.png)            | [PNG](saved-compact-dark.png)            |
| Long destination, uploading          | [PNG](long-uploading-desktop-light.png)   | [PNG](long-uploading-desktop-dark.png)   | [PNG](long-uploading-compact-light.png)   | [PNG](long-uploading-compact-dark.png)   |
| Long destination, unconfirmed result | [PNG](long-unconfirmed-desktop-light.png) | [PNG](long-unconfirmed-desktop-dark.png) | [PNG](long-unconfirmed-compact-light.png) | [PNG](long-unconfirmed-compact-dark.png) |

Desktop is 1440 × 900; compact is 390 × 844. Each state is checked with
app-scoped axe (WCAG 2 A/AA and 2.1 A/AA) after finite tonal animations settle.
The added compact 200%-font scenario scopes axe to the dialog, explicitly
asserting a passing scrollable-region-focusable rule. A full-app audit at
that enlarged font identified the separate underlying empty-folder scroll
container as non-focusable; the existing normal-size whole-app checks
remain unchanged. The long uploading capture shows the top of the region,
and the unconfirmed capture shows the end after keyboard scrolling.
The final report is dismissed with the existing Close button, restoring focus
to Upload files. Screenshots show only viewport content, not operating-system
file picker chrome. The synthetic upload is not evidence of real storage writes
or backup availability.

## Reproduction

With existing project dependencies and Chromium:

```sh
npm run build:shared
USECLOUD_CHROMIUM=/usr/bin/chromium npm exec -w @usecloud/files -- playwright test --config=playwright.friendly-navigation.config.ts first-document.spec.ts first-document-long-path.spec.ts
```

The existing Files frontend CI discovers both specs in its standard two
profiles; its workflow is unchanged. The four-profile focused config provides
the full desktop/compact light/dark evidence matrix locally.
