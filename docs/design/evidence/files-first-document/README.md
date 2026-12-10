# Files: first document (UC-089)

The existing Files app is mounted in its browser fixture. The accepted #74
breadcrumb, Back/Forward and folder-scoped search behavior are unchanged.
The scenario opens Documents from Shared storage, waits for the listing, chooses
a synthetic local text file using the existing picker, sees an unconfirmed
upload after a synthetic 503, closes the report, checks the folder, deliberately
chooses the missing file again, and sees the successful result and refreshed list.
There is no automatic retry or change to the transfer contract.

All API requests are intercepted; the fixture accepts only the expected ordinary
listing and synthetic upload requests. The in-memory listing starts empty and
records a single fictional file after the second upload response. No real
documents, storage, backend, or permissions were accessed.

| State     | Desktop light                      | Desktop dark                      | Compact light                      | Compact dark                      |
| --------- | ---------------------------------- | --------------------------------- | ---------------------------------- | --------------------------------- |
| loading   | [PNG](loading-desktop-light.png)   | [PNG](loading-desktop-dark.png)   | [PNG](loading-compact-light.png)   | [PNG](loading-compact-dark.png)   |
| empty     | [PNG](empty-desktop-light.png)     | [PNG](empty-desktop-dark.png)     | [PNG](empty-compact-light.png)     | [PNG](empty-compact-dark.png)     |
| uploading | [PNG](uploading-desktop-light.png) | [PNG](uploading-desktop-dark.png) | [PNG](uploading-compact-light.png) | [PNG](uploading-compact-dark.png) |
| error     | [PNG](error-desktop-light.png)     | [PNG](error-desktop-dark.png)     | [PNG](error-compact-light.png)     | [PNG](error-compact-dark.png)     |
| success   | [PNG](success-desktop-light.png)   | [PNG](success-desktop-dark.png)   | [PNG](success-compact-light.png)   | [PNG](success-compact-dark.png)   |
| saved     | [PNG](saved-desktop-light.png)     | [PNG](saved-desktop-dark.png)     | [PNG](saved-compact-light.png)     | [PNG](saved-compact-dark.png)     |

Desktop is 1440 × 900; compact is 390 × 844. Each state is checked with
app-scoped axe (WCAG 2 A/AA and 2.1 A/AA) after finite tonal animations settle.
The final report is dismissed with the existing Close button, restoring focus
to Upload files. Screenshots show only viewport content, not operating-system
file picker chrome. The synthetic upload is not evidence of real storage writes
or backup availability.

## Reproduction

With existing project dependencies and Chromium:

```sh
npm run build:shared
USECLOUD_CHROMIUM=/usr/bin/chromium npm exec -w @usecloud/files -- playwright test --config=playwright.friendly-navigation.config.ts first-document.spec.ts
```

The existing Files frontend CI discovers the same spec in its standard two
profiles; its workflow is unchanged. The four-profile focused config provides
the full desktop/compact light/dark evidence matrix locally.
