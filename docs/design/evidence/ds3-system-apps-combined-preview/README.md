# DS3 Store, Settings and Storage — combined preview

These are 12 actual Chromium captures of the built Core routes and
AppWindow, Moss seed, synthetic app/catalog/storage data. They are
**provisional**, from separate detached combination of system consumer
checkpoint `382b4390510672dbdc2e7464226417863dec1eaa`,
B1 `eadb601efd11378063af5d7672307ad9e6f57d77`, D
`04755e30ace8ee5cad3784b3a57f9ad60417318e`, and consumer-only
changes. D is not accepted yet. The provisional AppIcon adaptation uses
D's official `size` prop; it stays in separate local checkpoint
`8c53d2b54d869fdafd33feacf64f2d1c3e403334` until shell acceptance.
No unaccepted histories are published with this feature.

| Route | Desktop dark | Desktop light | Compact dark | Compact light |
| --- | --- | --- | --- | --- |
| Catalog | [PNG](dark-desktop-store-catalog.png) | [PNG](light-desktop-store-catalog.png) | [PNG](dark-compact-store-catalog.png) | [PNG](light-compact-store-catalog.png) |
| Appearance | [PNG](dark-desktop-appearance.png) | [PNG](light-desktop-appearance.png) | [PNG](dark-compact-appearance.png) | [PNG](light-compact-appearance.png) |
| Storage | [PNG](dark-desktop-storage.png) | [PNG](light-desktop-storage.png) | [PNG](dark-compact-storage.png) | [PNG](light-compact-storage.png) |

One functional shared SegmentedControl visual selection replaces the
duplicated read-only previews and old control. Its miniatures use
generated light/dark values from the same theme API, with actual
selection and explicit keyboard activation. Existing wallpaper and
palette controls share a compact responsive layout. Store uses one
sage foreground feature, a decorative organic accent, existing manifest
identity and lime primary install/open actions; author, package
trust, requested access and existing lifecycle remain truthful.
Data space has the prominent confirmed free value, other readings keep
independent paths and usage; none are combined.

The candidate build and architecture/lint checks passed. Initial
keyboard check assumed automatic selection on ArrowLeft; the shared
toggle group moves focus and activates by Space, which is now verified
without modifying the primitive. Scoped browser 10/10 on relevant
flows (including package update synthetic confirmation and catalog
return); 2/2 recipe navigation, and four final composition captures
passed after compacting appearance. Axe critical/serious checks passed.
Bundle initial JS 145.7 / 150 KiB, CSS 13.2 / 40 KiB, fonts 73 / 150 KiB
on the combined build measured before the last CSS-only adjustment.
Final accepted-shell matrix, second seed, 200%, forced colors and exact
CI remain outstanding. Personal pixel review of original PNGs NOT RUN.

## Accepted-foundation branch verification

Integration `a2323cb0cd216310b09039c47aa33b89f6a4353a` (accepted
B1 foundation `b63163e17322e6743e6a0a09f6dee8579c1d3289`) was merged
normally into the system-apps feature branch. Only the authored
consumer change was cherry-picked from the candidate; no D history
or unpublished shared change is present. On this accepted base:
shared/Core builds, JS 145.7 KiB, CSS 13.1 KiB, fonts 73.0 KiB and
4/4 focused Store/Appearance browser tests passed. The existing
AppIcon prop remains until the D shell API is accepted; the separate
local size adaptation is ready for that integration.
