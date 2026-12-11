# Home launcher reflow · UC-097

Local Cloud Debian 13 Chromium 156.0.8078.79, actual browser screenshots
from the Home route and synthetic API responses with seven fictional
installed desktop-enabled apps plus the existing two system launchers.
Base `1d95dff1c0c56b7c937daea4f0d0819fba691cff`. Root font-size 200%
emulation (text and rem-based layout enlargement), not actual browser zoom.
No real applications, permissions, discs, devices or network operations.

## Reproduced before

At 768 × 1024 with 200% root font-size, the fixed five 6rem tracks
exceeded the Home workspace. Both tests failed the existing workspace
horizontal-overflow assertion. The fourth/fifth items of the first
row were outside the visible workspace, despite being present in the DOM.
The screenshots are original failing-case captures, not expected baselines.

[Before medium light](before-medium-light.png) ·
[Before medium dark](before-medium-dark.png).

## Reviewed after

The grid maintains at most five desktop tracks while allowing fewer tracks
when the available inline space decreases or rem units grow. Compact retains
its existing flexible columns. Vertical scroll margins on the Home launcher
and menu controls and the technical disclosure keep focused controls above
the Dock. The first reflow iteration eliminated horizontal overflow, but
the last row of some compact/medium keyboard targets was clipped by a
fractional pixel; the scroll margin fixed that without reducing text size.

| State (200% text)               | Compact light                             | Compact dark                             | Medium light                             | Medium dark                             | Desktop light                             | Desktop dark                             |
| ------------------------------- | ----------------------------------------- | ---------------------------------------- | ---------------------------------------- | --------------------------------------- | ----------------------------------------- | ---------------------------------------- |
| Initial                         | [PNG](initial-compact-light.png)          | [PNG](initial-compact-dark.png)          | [PNG](initial-medium-light.png)          | [PNG](initial-medium-dark.png)          | [PNG](initial-desktop-light.png)          | [PNG](initial-desktop-dark.png)          |
| Last installed launcher focused | [PNG](focused-launcher-compact-light.png) | [PNG](focused-launcher-compact-dark.png) | [PNG](focused-launcher-medium-light.png) | [PNG](focused-launcher-medium-dark.png) | [PNG](focused-launcher-desktop-light.png) | [PNG](focused-launcher-desktop-dark.png) |
| End of launcher traversal       | [PNG](last-launcher-compact-light.png)    | [PNG](last-launcher-compact-dark.png)    | [PNG](last-launcher-medium-light.png)    | [PNG](last-launcher-medium-dark.png)    | [PNG](last-launcher-desktop-light.png)    | [PNG](last-launcher-desktop-dark.png)    |

390×844, 768×1024 and 1440×900. Six passing cases in the existing
Household accessibility CI spec, actual Tab to all nine launchers and their
menu buttons, visible focus outline on each launcher, complete labels and
focus bounds within the Home workspace and above the Dock. The final
installed app's menu opens with Enter and restores focus on Escape; no
menu operation was invoked. Technical details opens/closes via Enter.
Axe serious/critical 0. Thirty previous Home/household browser scenarios
also passed with three pre-existing media-profile skips.

## Explicit limitation

The shared SystemBar at 768 px with the root font enlarged to 200% clips
its right-hand content (visible in both before and after captures). This is
not a failure of the Home launcher grid and was not changed: it needs a
separate shared-shell accessibility review across all app windows. No claim
of complete shell zoom accessibility or real assistive-technology acceptance
is made. Native browser zoom, real touch hardware, live NAS, and permissions
were not tested. No canonical screenshot or threshold was changed.
