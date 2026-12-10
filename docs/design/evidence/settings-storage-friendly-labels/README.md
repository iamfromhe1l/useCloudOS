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
