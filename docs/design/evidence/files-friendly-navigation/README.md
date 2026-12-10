# Files friendly navigation — UC-083

Source baseline: main `dc742f953a2c0f334abebf84bca58d2d129203e5` (accepted Backup changes). A baseline synthetic
browser run reproduced compact breadcrumb truncation of the current folder
to “Family holiday plans an…” and a no-match panel without a direct clear
action or the submitted query. Existing empty/read-only messaging was already
clear and remains unchanged.

The nested breadcrumb now uses a full-width rail on compact screens. The
current folder wraps; ancestor breadcrumbs remain horizontally scrollable.
Opening a listed directory moves focus to its current location (the old
listing disappears). No-match information distinguishes the submitted query
from edits not yet submitted, reiterates that subfolders are not searched,
and offers Show all items. This invokes the existing clear-search behavior,
including focus restoration and reset to the first page. The root toolbar
geometry, folder history, search request semantics, permissions, APIs, and
file operations are unchanged.

## Reproduction

Use a checkout of `feat/files-friendly-navigation` (the baseline alone does
not contain the new test), with existing dependencies and Chromium:

```sh
npm run build:shared
npm run test -w @usecloud/files
npm run build -w @usecloud/files
USECLOUD_CHROMIUM=/usr/bin/chromium npm run test:e2e -w @usecloud/files -- --config playwright.friendly-navigation.config.ts
```

The new test enters the actual Files custom element fixture with ordinary
click and keyboard navigation, reads only synthetic GET responses, and
rejects unexpected API requests. It verifies current location focus and
visible bounds, a non-matching search including an unsubmitted edit,
keyboard recovery to the unfiltered list, a genuinely empty nested folder,
and Up navigation. Review follow-up covers folder-first ordering, actual
Shift+Tab/Tab navigation across breadcrumbs with Left/Right keyboard scrolling
when the rail overflows, and Tab/Enter opening a grid folder after selecting
Grid in View. In Chromium on compact, Tab reaches the ancestor but does not
automatically reveal it: arrow-key scrolling is needed to bring it into view.
No production code was changed in this follow-up. It checks scoped WCAG 2.0/2.1 A/AA axe and no page
horizontal overflow in each captured state. Default Files frontend CI also
discovers the new spec in its existing two viewport projects. The opt-in config
also runs the existing folder-search regression, giving eight successful runs
across both sizes and themes.

Captured on Debian 13 / Chromium 156. These are evidence, not visual
baselines. The read-only fixture uses no real data or operations.

| Profile | Long current location | No matching items | Empty folder | Grid focus |
| --- | --- | --- | --- | --- |
| Compact light | [PNG](compact-light-long-location.png) | [PNG](compact-light-no-match.png) | [PNG](compact-light-empty.png) | [PNG](compact-light-grid.png) |
| Compact dark | [PNG](compact-dark-long-location.png) | [PNG](compact-dark-no-match.png) | [PNG](compact-dark-empty.png) | [PNG](compact-dark-grid.png) |
| Desktop light | [PNG](desktop-light-long-location.png) | [PNG](desktop-light-no-match.png) | [PNG](desktop-light-empty.png) | [PNG](desktop-light-grid.png) |
| Desktop dark | [PNG](desktop-dark-long-location.png) | [PNG](desktop-dark-no-match.png) | [PNG](desktop-dark-empty.png) | [PNG](desktop-dark-grid.png) |

No actual files, service, credentials or access rights were exercised; this
does not validate production behavior or measure novice-user comprehension.
