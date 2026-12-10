# First app · UC-088

Synthetic local HTTP fixtures, production Home and Store entry points,
Cloud Debian 13, installed Chromium 156.0.8078.79, fixed theme seed and
clock from the existing Home test. No live installation or package operations.
Base: `63f863e8db3e7d9fbe180e39089ff2147711ffa6`.

| View  | Compact light                  | Compact dark                  | Desktop light                  | Desktop dark                  |
| ----- | ------------------------------ | ----------------------------- | ------------------------------ | ----------------------------- |
| Home  | [PNG](home-compact-light.png)  | [PNG](home-compact-dark.png)  | [PNG](home-desktop-light.png)  | [PNG](home-desktop-dark.png)  |
| Store | [PNG](store-compact-light.png) | [PNG](store-compact-dark.png) | [PNG](store-desktop-light.png) | [PNG](store-desktop-dark.png) |

390×844 and 1440×900; actual browser captures from the functional
`Home clean and unknown` scenario. First review found a long guide pushing
the featured action further down compact Store; shortened copy and verified
that scrolling brings the entire existing action above the Dock. Home's
launchers, overview and disclosure remain above the Dock in these views.
Keyboard opens Store and the app details, then Back restores card focus.
Axe serious/critical checks passed for the four Home and Store pairs.

These Cloud captures are review evidence, not canonical Linux CI baselines.
Existing strict screenshot comparisons are unchanged; intentional clean Home
changes require reviewing exact CI actual/expected/diff before accepting new
baselines. No threshold changes.
