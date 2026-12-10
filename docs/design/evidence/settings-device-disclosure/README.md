# Device information availability — UC-085

Baseline: main `dc742f953a2c0f334abebf84bca58d2d129203e5`. The accepted
Settings hierarchy, section IDs and technical disclosure from #61 are
retained. A synthetic baseline Chromium read failure reproduced a concrete
gap: Device info displayed only "Unable to load / Failed to load system
information", without a heading, retry or clear next step. Code inspection
also showed that a failed re-read removed previously visible device and
technical information.

The Device information heading and a single read-only Refresh/Retry control
now remain in place through all states. A failed first read explains that
information is unavailable and offers Retry. A failed refresh preserves the
last known basic and technical values with an explicit warning; open
technical details stay open. During a read, a status clarifies that existing
values are last known, and duplicate activation of the same control is
blocked. A successful read replaces the values; the same control retains
keyboard focus. No technical values are shown before the first successful
read. A paused query now shows Waiting… and an explicit connection-resume
status, with no values on the first read or a last-known label when values
are cached. A paused or pending read guards against another activation; the
existing query resumes normally and does not move focus from an open
technical disclosure.

This does not change section navigation, permissions, session/account or
publisher mechanisms, backend, endpoint, query policy or access to any
additional information. Refresh/Retry calls the existing read only. The
existing disclosure remains local to the section.

## Reproduction

Use the PR branch `feat/settings-friendly-disclosure` with existing
dependencies and Chromium. The baseline alone does not include this test
extension. From the repository root:

```sh
npm run build:shared
npm run build:budget -w @usecloud/core-frontend
npm run test -w @usecloud/core-frontend -- --run src/widgets/settings-shell/SystemSettings.test.tsx
USECLOUD_CHROMIUM=/usr/bin/chromium npm run visual:test -w @usecloud/core-frontend -- --config playwright.settings-disclosure.config.ts --workers=2
```

The opt-in config uses built Core assets and the existing Settings fixture.
The `Device information availability and retry` cases in
[settings-friendly-ux.spec.ts](../../../../core/frontend/tests/settings-friendly-ux.spec.ts)
exercise initial failure, an in-flight keyboard retry (including duplicate
activation), recovery with collapsed technical details, expanded details,
stale values after a failed refresh, and recovery with updated values and
preserved disclosure. The [paused-read cases](../../../../core/frontend/tests/settings-device-paused.ts)
use browser-local synthetic online/offline events (not an actual network
change) to exercise the first and cached paused read, duplicate activation,
automatic resume and preserved disclosure focus. The availability case also
holds a cached refresh before failing it. The existing Settings hierarchy
tests still exercise
ordinary navigation and Back. The existing OCI frontend CI includes this
spec, and no workflow or strict visual comparison is changed.

## Evidence

Actual Chromium 156 on Debian 13, built Core, fixed fixture clock and
existing theme seed. The new and existing Settings scenarios passed all twenty-four runs (four sizes,
two themes, three scenarios). The compact/desktop light/dark runs captured
nine states, including the paused and cached-reading follow-up. The Settings shell geometry and serious/critical
axe checks passed. These are historical evidence for this change, not
pixel-comparison baselines; the existing #61 evidence remains untouched.

| Profile | Unavailable | Reading | Available | Details open | Stale | Recovered |
| --- | --- | --- | --- | --- | --- | --- |
| compact-light | [PNG](compact-light-device-unavailable.png) | [PNG](compact-light-device-reading.png) | [PNG](compact-light-device-available.png) | [PNG](compact-light-device-expanded.png) | [PNG](compact-light-device-stale.png) | [PNG](compact-light-device-recovered.png) |
| compact-dark | [PNG](compact-dark-device-unavailable.png) | [PNG](compact-dark-device-reading.png) | [PNG](compact-dark-device-available.png) | [PNG](compact-dark-device-expanded.png) | [PNG](compact-dark-device-stale.png) | [PNG](compact-dark-device-recovered.png) |
| desktop-light | [PNG](desktop-light-device-unavailable.png) | [PNG](desktop-light-device-reading.png) | [PNG](desktop-light-device-available.png) | [PNG](desktop-light-device-expanded.png) | [PNG](desktop-light-device-stale.png) | [PNG](desktop-light-device-recovered.png) |
| desktop-dark | [PNG](desktop-dark-device-unavailable.png) | [PNG](desktop-dark-device-reading.png) | [PNG](desktop-dark-device-available.png) | [PNG](desktop-dark-device-expanded.png) | [PNG](desktop-dark-device-stale.png) | [PNG](desktop-dark-device-recovered.png) |

## Paused and cached reading follow-up

| Profile | First paused read | Cached paused read | Cached in-flight read |
| --- | --- | --- | --- |
| compact-light | [PNG](compact-light-device-paused-initial.png) | [PNG](compact-light-device-paused-cached.png) | [PNG](compact-light-device-reading-cached.png) |
| compact-dark | [PNG](compact-dark-device-paused-initial.png) | [PNG](compact-dark-device-paused-cached.png) | [PNG](compact-dark-device-reading-cached.png) |
| desktop-light | [PNG](desktop-light-device-paused-initial.png) | [PNG](desktop-light-device-paused-cached.png) | [PNG](desktop-light-device-reading-cached.png) |
| desktop-dark | [PNG](desktop-dark-device-paused-initial.png) | [PNG](desktop-dark-device-paused-cached.png) | [PNG](desktop-dark-device-reading-cached.png) |

The original 24 captures remain representative; repeat captures showed no meaningful state change. The 12 new captures document the additional states.

All data and failures are synthetic GET fixtures. No real device, accounts,
permissions, networking changes, or system operations were tested.
