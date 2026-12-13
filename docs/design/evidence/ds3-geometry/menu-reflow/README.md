# Canonical menu viewport constraints

B2 Files checkpoint `4799e0c208da325d05ee2b1e5616a6bac8800d8b` used
unchanged in a scratch source archive with this shared UI build. Existing
compact-light `e2e/ds3-workspace.spec.ts` passed all its assertions, including
390×844 at 200% text, reachable Details item and dialog, Escape focus,
complete names, refresh/stale handling and unchanged full app axe assertions.

The standard 13rem minimum is now limited by collision-adjusted Radix
available width, and the maximum inline and block dimensions respect both
available room and viewport gutters. Dropdown and Context menu share scoped
CSS overflow:auto; no per-app override or new keyboard handler.

Actual Chromium measurements at 200%:

- Dropdown 366 × 360.375px (available width/height exactly those values),
  at x=12 y=12. Content scroll height 642px with a 358px client scrollport.
  Details is visible at >=99%, focused, activates with Enter.
- Context menu 233 × 644.094px within its 233 × 820px available room.
  Details visible/focused, Enter opens the existing dialog, Escape closes it.
  Both dialogs have zero axe violations (existing A/AA tags).

Reproduce: serve the exact Files fixture on loopback with current shared
packages; use existing compact-light workspace test, and
`FILES_GEOMETRY_FIXTURE_URL=http://127.0.0.1:4190
node packages/ui/test/geometry-files-menu.mjs /tmp/usecloud-files-menu`.
Shared UI build and scoped lint passed. No real API operations or product
consumer changes; no new dependency or release. Historical evidence unchanged.
The proof is specifically menu geometry and the consumer's existing focus/
activation path, not comprehensive new keyboard or modal accessibility
certification across all Radix components.
