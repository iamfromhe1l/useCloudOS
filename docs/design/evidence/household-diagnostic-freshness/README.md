# Household diagnostic freshness

Baseline: `e1eb9903aa48ac707386bb4b2ef8c8e11dd6f49a`. Its exact tree is
identical to the prior built #122 head. Existing #66 and #115/#116 already
test failed reads, recovery, role gates and Home attention. The new actual
Chromium desktop dark reproduction held the next registry reply: household
command search correctly reported unknown, but the primary Control Center
row still said "1 installed" without indicating it was the previous read.
The new expectation failed before changes.

The shared Control Center read formatter marks retained values during
fetching/paused states, keeps settled error and retry semantics, and restores
ordinary status after an actual successful reply. Device, applications,
storage and notifications follow the same rule. No backend, permission or
Developer mode behavior was changed.

Final browser: compact/light 390×844 and desktop/dark 1440×900, 2/2 PASS.
The scenario starts with a reported failure at Home, holds the registry read
while open Control Center and helper both acknowledge unknown state and
Home warning disappears, receives a failure, retries to a freshly returned
running app, and verifies the Home warning stays absent. An ordinary
member then enables Developer mode, sees the existing kernel field, but
does not acquire the administrative Review apps action or private diagnostic.
No non-GET or external requests occurred.

10/10 affected unit tests, production Core build, budget (147.5/150 KiB JS
gzip), targeted lint and diff-check passed. The functional spec joins the
existing Control Center gate. The screenshots are real evidence, not canonical
baseline replacements. Native or real-server diagnostics, role changes,
network operations and release: NOT RUN.
