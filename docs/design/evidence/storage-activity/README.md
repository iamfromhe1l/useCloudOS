# Storage activity review

Settings → Storage → View devices. [Before](before/) uses the production UI
at `e18c9191ac60ca3f95f314a6e02d47dff515ed83` with only a capture hook added.
Compare matching activity-entry files in [after](after/) anchored at the same
direct-mount note. The rates100 and rates200 captures show the separate
one-shot result at normal and 200% root text. All captures use real Chromium
with synthetic HTTP, desktop 1440×900 and compact 390×844 in both themes.

The first review found only placement and capacity. In the initial dark
measurement review the narrow layout split numbers from units. The final
version stacks read and write below the small container breakpoint.
Tab reaches the action after Refresh and the virtual-device disclosure.
The held GET checks that Enter does not repeat the request. A 503 clears
the result. A 401 or 403 removes the inventory and preserves keyboard focus
on Retry devices. No hardware or native acceptance is represented.

From core/frontend set USECLOUD_STORAGE_EVIDENCE to a fresh directory and run

```sh
npx playwright test tests/storage-overview.spec.ts --project=desktop --project=compact -g 'Device activity|Device inventory|Member sees capacity'
```
