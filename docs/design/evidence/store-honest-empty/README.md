# Store — honest cached empty results (UC-098)

On a confirmed empty search or catalog, Store retains its original empty
state and live count; a failed refresh must not turn cached zero matches
into a claim about the current catalog. When the relevant catalog or
installed-filter registry refresh fails, the existing retry banner stays
visible, the count is hidden, and the empty panel explicitly says **last
known results** and that current results are unknown. If both relevant
sources fail in Installed view, the copy asks to retry both; a single
successful retry does not establish current zero matches. A successful
explicit catalog or installed-app Retry preserves the query and filter and
returns focus to search only if the user has not moved focus. Background
recovery does not move focus; unsuccessful retry intent is cleared.
Clear search still returns the full catalog. Switching to All apps after an
installed-registry error uses the confirmed catalog instead of treating the
registry as current.

The first-app guidance under review in #81 is independent of this failed
refresh state. Both PRs edit StoreApp and this design area; once either is
accepted, the other must be synchronized normally and checked together.
Preserve #81's first-app copy in the confirmed showStatus branch and the
separate stale branch from #87. No claim of a conflict-free merge is made.
No permission, installation, catalog backend or other app behavior is changed.

## Actual Chromium evidence

| State                                          | Desktop light                                       | Desktop dark                                       | Compact light                                       | Compact dark                                       |
| ---------------------------------------------- | --------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------- |
| Search after failed catalog refresh            | [PNG](stale-search-desktop-light.png)               | [PNG](stale-search-desktop-dark.png)               | [PNG](stale-search-compact-light.png)               | [PNG](stale-search-compact-dark.png)               |
| Previously empty catalog after failed refresh  | [PNG](stale-empty-catalog-desktop-light.png)        | [PNG](stale-empty-catalog-desktop-dark.png)        | [PNG](stale-empty-catalog-compact-light.png)        | [PNG](stale-empty-catalog-compact-dark.png)        |
| Installed search after failed registry refresh | [PNG](stale-installed-search-desktop-light.png)     | [PNG](stale-installed-search-desktop-dark.png)     | [PNG](stale-installed-search-compact-light.png)     | [PNG](stale-installed-search-compact-dark.png)     |
| Confirmed empty catalog after Retry            | [PNG](recovered-empty-catalog-desktop-light.png)    | [PNG](recovered-empty-catalog-desktop-dark.png)    | [PNG](recovered-empty-catalog-compact-light.png)    | [PNG](recovered-empty-catalog-compact-dark.png)    |
| Confirmed installed search after Retry         | [PNG](recovered-installed-search-desktop-light.png) | [PNG](recovered-installed-search-desktop-dark.png) | [PNG](recovered-installed-search-compact-light.png) | [PNG](recovered-installed-search-compact-dark.png) |
| Both catalog and registry unavailable          | [PNG](stale-both-sources-desktop-light.png)         | [PNG](stale-both-sources-desktop-dark.png)         | [PNG](stale-both-sources-compact-light.png)         | [PNG](stale-both-sources-compact-dark.png)         |

These 24 real captures use Core's built frontend served by local Vite
preview and existing fixture-only Store browser tests. Desktop is 1440 × 900,
compact is 390 × 844. They show synthetic failures only, not observations
from a live catalog or server. The production preview was used for evidence
because locally linked development dependencies did not serve the nested
font file; the built preview serves the bundled font normally. No server
access or security setting was changed.

## Reproduction and checks

The existing OCI frontend CI already runs both themes and both viewport
projects of `store-search-ux.spec.ts`; the added tests are discovered
without workflow changes. With locked dependencies and Chromium installed:

```sh
npm run build:shared
USECLOUD_STORE_THEME=dark npm run visual:test -w @usecloud/core-frontend -- tests/store-search-ux.spec.ts --project=compact --project=desktop --workers=2
USECLOUD_STORE_THEME=light npm run visual:test -w @usecloud/core-frontend -- tests/store-search-ux.spec.ts --project=compact --project=desktop --workers=2
```

Test output includes six screenshots per profile. The added cases cover
confirmed empty catalog recovery, actual installed Retry with focus and
filter preservation, focus movement during a delayed retry, and dual-source
recovery. The suite was also run against the built Core preview with system
Chromium for visual evidence. Existing shell geometry and app-scoped axe
checks remain in place; there are no new pixel-comparison baselines.
No app was installed, started, stopped, or opened; no real catalog,
filesystem, credentials, or backend was accessed.
