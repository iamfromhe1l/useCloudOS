# Settings → Apps → App status

As an administrator, open **App status**. **Review** isolates failed checks,
stopped services, blocked trust and unrecognized results. **Size unknown**
lists packages without a usable measurement. **Refresh** reads the registry.
Use **Back to Apps** to inspect the matching ID and version before taking action.
A trust block can also mean Core could not check the publisher.

## Reading the result

- Core samples runtime state in `internal/platform/http.go` when listing apps.
  **Received** is browser receipt time. The API has no per-service sample time.
  Running is a runtime observation. Containers may have no health check.
  Ready can describe a launcher without any service probe.
- Each row uses a unique manifest ID and the current Core revision
  (`updateSnapshot` and installation timestamp). Duplicate IDs and unreadable
  revisions are omitted with a partial count. No matching by display name.
- Package bytes measure the package archive only. No per-app disk usage,
  CPU or memory can be inferred from host totals. Containers exposes stats by
  container ID with no authorized app-to-container binding in this response.
- The view observes the shell query without adding polling. Pending, paused,
  failed or aged reads mark prior rows as historical. A local timer checks
  age every five seconds against a one-minute display window. Denial hides
  the observation, even after a later transport error, until a successful read.
  The view never executes lifecycle actions or renders raw diagnostics.

## Browser evidence

The before screens use the Core frontend from
`2ddf2a99d9a4e942be744653558a0690b867ee4c` with the initial registry fixture from
`core/frontend/tests/settings-runtime.ts`, stopping on the Apps tab.
The after screens use the product source at
`9dc707772b5f4d28c3f0722cc30f4937ebc6fcbc`. The final test clears the resolved
hold variable after release. The synthetic responses are unchanged.

Run from core/frontend with USECLOUD_SETTINGS_EVIDENCE pointing to an empty
directory and Playwright Chromium available.

```sh
npm run visual:test -- tests/settings-friendly-ux.spec.ts -g 'Settings runtime' --project=desktop --project=compact --workers=2
```

Chromium at 1440×900 and 390×844, dark and light. Compare before with entry,
then overview, pending, stale, denied and recovered. The first review found
uneven wrapping and hard-to-compare sizes. The second aligned labels and sizes,
separated failed from stopped checks and marked each previous reading.
The third verified keyboard focus, delayed reads, denial and replacement of
a failed revision. The shared Settings axe check rejects serious and critical
violations. Text-200 doubles root text. Half-viewport tests keyboard access at
720×450 and 195×422. Neither substitutes for the browser zoom control.
All registry responses are fixtures. No NAS, Engine or real accounts were used.

A separate local check used fresh temporary Chromium profiles, selected 200%
in Chromium Appearance, replayed the dark fixture through Refresh focus, then
tabbed to Review and filtered by keyboard. The native PNGs show this run.
Chromium imposed a minimum window width. The measured CSS viewports were
250×378 and 720×406 at devicePixelRatio 2. Panel scroll/client widths matched
at 208 and 622 respectively. Both runs passed axe and keyboard checks.

## Review follow-up · 6525779264

The two desktop `text-200-before` captures replay the updated synthetic fixture
against product source `9a92e5a2b7cd180ca340779af40ba78080c1bdaf`. Both matched
the original PNGs byte for byte. The active tab scrolled into view during the
navigation layout switch, leaving 1.14% of the focused Refresh control visible.
Compare the adjacent `text-200` captures on this revision. The same control
retains keyboard focus, with full intersection and all four edges inside the
visible Settings region. The content responds to reflow without a focus change
or a timeout.

The fixture includes native executable, socket, route and permission fields,
and a component declaration for the frontend-only app. An inconsistent native
declaration yields Unknown. Core remains responsible for validation and grants.
