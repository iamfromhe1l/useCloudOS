# UC-114 · Local application inventory review

Actual Chromium captures of **Store → Store options → Review application
inventory** using entirely fictional JSON in the native local file chooser
and synthetic catalog/installed registry fixtures. No real installation,
upload, storage or migration was performed. Compact 390 × 844, desktop
1440 × 900; longer comparison lists scroll.

| State | Compact light | Compact dark | Desktop light | Desktop dark |
| --- | --- | --- | --- | --- |
| empty | [PNG](empty-compact-light.png) | [PNG](empty-compact-dark.png) | [PNG](empty-desktop-light.png) | [PNG](empty-desktop-dark.png) |
| invalid | [PNG](invalid-compact-light.png) | [PNG](invalid-compact-dark.png) | [PNG](invalid-desktop-light.png) | [PNG](invalid-desktop-dark.png) |
| comparison-top | [PNG](comparison-top-compact-light.png) | [PNG](comparison-top-compact-dark.png) | [PNG](comparison-top-desktop-light.png) | [PNG](comparison-top-desktop-dark.png) |
| comparison-files | [PNG](comparison-files-compact-light.png) | [PNG](comparison-files-compact-dark.png) | [PNG](comparison-files-desktop-light.png) | [PNG](comparison-files-desktop-dark.png) |
| comparison-bottom | [PNG](comparison-bottom-compact-light.png) | [PNG](comparison-bottom-compact-dark.png) | [PNG](comparison-bottom-desktop-light.png) | [PNG](comparison-bottom-desktop-dark.png) |
| package-detail | [PNG](package-detail-compact-light.png) | [PNG](package-detail-compact-dark.png) | [PNG](package-detail-desktop-light.png) | [PNG](package-detail-desktop-dark.png) |
| unconfirmed | [PNG](unconfirmed-compact-light.png) | [PNG](unconfirmed-compact-dark.png) | [PNG](unconfirmed-desktop-light.png) | [PNG](unconfirmed-desktop-dark.png) |
| empty-inventory | [PNG](empty-inventory-compact-light.png) | [PNG](empty-inventory-compact-dark.png) | [PNG](empty-inventory-desktop-light.png) | [PNG](empty-inventory-desktop-dark.png) |

The suite checks the keyboard menu and file chooser, invalid and empty JSON,
comparison with confirmed registry/catalog, stale/failed reads and recovery,
normal package review and return, persistent search/filter/review and focus,
clear review, no unexpected nonlocal or mutation requests, shell geometry and
scoped axe (no critical or serious violations). Unit tests check the current
export contract, optional fields, bounded file/entry counts, ordinary invalid
formats and version comparison.

Reproduction using locked dependencies and Playwright Chromium:

```sh
npm run build:shared
npm run check -w @usecloud/core-frontend
npm run visual:test -w @usecloud/core-frontend -- tests/store-migration-review.spec.ts --project=compact --project=desktop --workers=2
```

For the exact built-preview entry with installed Chromium:

```sh
USECLOUD_CHROMIUM=/usr/bin/chromium npm run visual:test -w @usecloud/core-frontend -- --config playwright.migration-review-local.config.ts --project=compact --project=desktop --workers=2
```

The initial local combined run passed 11 of 12 (including all eight Setup
profiles regressions); the desktop-dark migration test timed out awaiting
the keyboard file chooser. It passed on a targeted rerun after making the
keyboard action explicitly foregrounded and awaiting the chooser together.
Other three profiles retain the successful initial captures; production code
was unchanged between runs. CI runs this suite in the existing Storage
frontend browser job. No real two-server migration or Backup integration
was verified.
