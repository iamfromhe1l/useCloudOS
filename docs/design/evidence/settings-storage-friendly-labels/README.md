# Settings storage labels · UC-093

Cloud Debian 13 x64, local Chromium 156.0.8078.79, synthetic HTTP fixtures,
existing Material shell. Base `1d95dff1c0c56b7c937daea4f0d0819fba691cff`.
The real user route is Home → Settings launcher → Storage tab. Synthetic
storage reads assert GET only. No server disks or personal files were accessed.

| View                    | Compact light                              | Compact dark                              | Desktop light                              | Desktop dark                              |
| ----------------------- | ------------------------------------------ | ----------------------------------------- | ------------------------------------------ | ----------------------------------------- |
| Both locations          | [PNG](ready-compact-light.png)             | [PNG](ready-compact-dark.png)             | [PNG](ready-desktop-light.png)             | [PNG](ready-desktop-dark.png)             |
| Data space not reported | [PNG](data-not-reported-compact-light.png) | [PNG](data-not-reported-compact-dark.png) | [PNG](data-not-reported-desktop-light.png) | [PNG](data-not-reported-desktop-dark.png) |
| Long other path         | [PNG](long-location-compact-light.png)     | [PNG](long-location-compact-dark.png)     | [PNG](long-location-desktop-light.png)     | [PNG](long-location-desktop-dark.png)     |

390×844 / 1440×900. Original PNGs from the final passing
`tests/storage-overview.spec.ts` browser evidence run.

Review sequence: captured the original implementation, which led with bare
paths and filesystem jargon; reviewed revised titles and missing-data
message; shortened wording, retained technical identity and captured again
including a very long fictional location. Both ordinary cards and their
caveats fit above the Dock on compact; the long-location capture is scrolled
inside Settings, preserving the complete wrapped path and values. Both themes
were inspected. The existing loading, stale, retry, recovery and empty checks
remain active, with axe serious/critical 0. The missing-data message is
suppressed during an in-progress/failed read; other paths never imply data
space. All eight scoped browser tests passed. These are review evidence,
not replacement pixel baselines or physical storage validation.

## Review follow-up: paused and resumed readings

The same Cloud Chromium and synthetic GET fixtures, with online/offline events
sent only to the browser's query manager. The initial Settings shell is fully
loaded before dispatching offline; no real network or disk settings change.
The test reaches the waiting action using Tab, verifies no duplicate request
after Enter, resumes once, then pauses a refresh of the cached root reading
and resumes with data space present. The focus remains on the same action
through both transitions.

| View                      | Compact light                           | Compact dark                           | Desktop light                           | Desktop dark                           |
| ------------------------- | --------------------------------------- | -------------------------------------- | --------------------------------------- | -------------------------------------- |
| Paused before first read  | [PNG](paused-initial-compact-light.png) | [PNG](paused-initial-compact-dark.png) | [PNG](paused-initial-desktop-light.png) | [PNG](paused-initial-desktop-dark.png) |
| Paused with cached values | [PNG](paused-cached-compact-light.png)  | [PNG](paused-cached-compact-dark.png)  | [PNG](paused-cached-desktop-light.png)  | [PNG](paused-cached-desktop-dark.png)  |
| Resumed and /data appears | [PNG](paused-resumed-compact-light.png) | [PNG](paused-resumed-compact-dark.png) | [PNG](paused-resumed-desktop-light.png) | [PNG](paused-resumed-desktop-dark.png) |

All twelve scoped browser cases passed; the four paused cases were repeated
with the final Tab and shell-readiness assertions, producing the original
PNG evidence above. All profiles were visually reviewed. Axe serious/critical 0. Cached-empty waiting and confirmed-empty recovery are also covered by unit
tests. No real connection interruption or storage validation was performed.
