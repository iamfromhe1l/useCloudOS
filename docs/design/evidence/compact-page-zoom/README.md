# Compact shell at 200% page zoom

Before `300058459bd01358d3f3f450ec49746091797b53` · after
`7325320351390d7c14f263c386684f4d8c4e13d9`. Real Core dev entry point
with Playwright preparePage synthetic responses, fixed time and reduced
motion. No real device, files, account or service operations.

## Chromium page zoom

In a fresh Chromium 156 profile, set Appearance → Page zoom to 200%, then
open Home at 390×844. Measured inner viewport 195×422 CSS pixels, DPR 2.
Open Control Center, focus Settings, press Enter and scroll to Desktop wallpaper.

| State    | Before dark                        | After dark                       | Before light                        | After light                       |
| -------- | ---------------------------------- | -------------------------------- | ----------------------------------- | --------------------------------- |
| home     | [before](before-dark-home.png)     | [after](after-dark-home.png)     | [before](before-light-home.png)     | [after](after-light-home.png)     |
| center   | [before](before-dark-center.png)   | [after](after-dark-center.png)   | [before](before-light-center.png)   | [after](after-light-center.png)   |
| quick    | [before](before-dark-quick.png)    | [after](after-dark-quick.png)    | [before](before-light-quick.png)    | [after](after-light-quick.png)    |
| settings | [before](before-dark-settings.png) | [after](after-dark-settings.png) | [before](before-light-settings.png) | [after](after-light-settings.png) |

Document width changed from 320 to 195. The clock previously covered
40px of the Applications target. Three 44px controls now sit above the clock.
Control Center overflow fell from 31px to zero and the Settings frame
from 37px to zero. Tabs keep their own intentional scroll region.
In the failed asset fixture Retry and Home remain visible. Close application
is initially below the fold in the switcher. ArrowDown brings it fully into
view and Enter returns Home. This check uses main's AppHost, not PR #169.

## Normal page zoom

Each link represents two byte-identical Chromium captures. Heights were
844px for 320 and 390, 900px for 1440. These comparisons do not replace
the hosted strict suite or change its baselines.

| Width and theme | Home                             | Control Center                     | Settings                             |
| --------------- | -------------------------------- | ---------------------------------- | ------------------------------------ |
| 320 light       | [identical](light-320-home.png)  | [identical](light-320-center.png)  | [identical](light-320-settings.png)  |
| 390 light       | [identical](light-390-home.png)  | [identical](light-390-center.png)  | [identical](light-390-settings.png)  |
| 1440 light      | [identical](light-1440-home.png) | [identical](light-1440-center.png) | [identical](light-1440-settings.png) |
| 320 dark        | [identical](dark-320-home.png)   | [identical](dark-320-center.png)   | [identical](dark-320-settings.png)   |
| 390 dark        | [identical](dark-390-home.png)   | [identical](dark-390-center.png)   | [identical](dark-390-settings.png)   |
| 1440 dark       | [identical](dark-1440-home.png)  | [identical](dark-1440-center.png)  | [identical](dark-1440-settings.png)  |

The Control Center spec exercises the 195px CSS viewport, keyboard and axe
in both themes. Its separate enlarged-text scenarios use 200% root text
at 390, 768 and 1440. An additional off-profile run of the 390px test
at 320px stopped at the visible Home text assertion. The existing 20rem
container rule uses an icon there. The ordinary 320px comparisons above
check the controls and preserve this layout.
