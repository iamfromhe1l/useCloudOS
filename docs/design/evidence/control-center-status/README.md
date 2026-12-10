# Control Center: honest status and recovery – browser evidence

Scope: existing Control Center only. The identity badge reports the system
information query, not the health of the host or every service. Pending is
Checking; a failed read is Unknown, never Offline. Cached hostname and OS are
marked last known. Successful application counts (including zero) are distinct
from an unknown or stale registry. System storage explicitly refers to /;
invalid or absent capacity is not replaced by another mount. Notifications
distinguish current empty events, unavailable reads, and last-known events.

Each unavailable query has a keyboard-operable Retry using the existing query
refetch; an absent or invalid system storage report can also be retried. Pending
retry prevents duplicate activation and retains focus through recovery until
the user moves focus. Automatic background recovery does not move focus. The
existing Theme, Settings, and modal controls keep their behavior.

## Evidence

The [functional browser test](../../../../core/frontend/tests/control-center-honest-status.spec.ts)
uses synthetic HTTP fixtures, exercises opening from Home, initial failures,
independent delayed retries, cached registry refresh/recovery, focus, escape,
and axe. It passes on all four viewport profiles and both themes (16 tests).
The PNGs below are actual captures from that run: local Chromium 156.0.8078.4
on Windows, fixed clock, existing theme seed. These are local Windows evidence,
not a claim of exact CI-renderer equivalence.

| Viewport / theme | Unavailable                                  | Unavailable (scrolled)                             | Recovered                                | Last known                                 |
| ---------------- | -------------------------------------------- | -------------------------------------------------- | ---------------------------------------- | ------------------------------------------ |
| compact light    | [unavailable](compact-light-unavailable.png) | [scrolled](compact-light-unavailable-scrolled.png) | [recovered](compact-light-recovered.png) | [last known](compact-light-last-known.png) |
| compact dark     | [unavailable](compact-dark-unavailable.png)  | [scrolled](compact-dark-unavailable-scrolled.png)  | [recovered](compact-dark-recovered.png)  | [last known](compact-dark-last-known.png)  |
| desktop light    | [unavailable](desktop-light-unavailable.png) | [scrolled](desktop-light-unavailable-scrolled.png) | [recovered](desktop-light-recovered.png) | [last known](desktop-light-last-known.png) |
| desktop dark     | [unavailable](desktop-dark-unavailable.png)  | [scrolled](desktop-dark-unavailable-scrolled.png)  | [recovered](desktop-dark-recovered.png)  | [last known](desktop-dark-last-known.png)  |

## Visual references and baseline drift

The eight Control Center visual-shell references were last updated on main at
a6ded55 (PR #58 Home) with the new Home background and the pre-honest-status
Control Center content. On this Windows machine all eight comparisons fail even
with the old content restored (isolation run): compact dark 701 px, compact
light 312 px, desktop dark 886 px, desktop light 556 px. This is pre-existing
renderer drift between the canonical Linux CI Chromium and this Windows
Chromium, not a regression of this branch. With the branch content the reported
diffs are compact dark 988 px, compact light 624 px, medium dark 2287 px,
medium light 10380 px, desktop dark 2374 px, desktop light 9780 px, large dark
2347 px, large light 10008 px (0.01–0.02 of the compared pixels).

Decision: the canonical references are not updated on this machine; a Windows
recapture would embed the local drift. They must be recaptured on the locked
canonical Chromium renderer after review. The OCI frontend workflow now runs a
strict Control Center visual gate over these eight comparisons on the canonical
Linux Chromium, so the stale references fail this gate until they are
recaptured; the gate collects bounded expected/actual/diff diagnostics as a CI
artifact for verification. No screenshot tolerance is changed.

The ordinary OCI frontend CI now runs the standalone honest-status functional
gate on compact and desktop, plus the strict Control Center visual gate across
all four viewport profiles, with synthetic fixtures. No live host, actual
application lifecycle, disk operations, or permissions were tested.
