# Where is my file? · browser evidence

Actual local Storybook captures from Chromium 156.0.8078.79 on Debian 13.
The responsive Playwright projects use 390 × 844 and 1440 × 900 viewport
sizes; PNGs are viewport captures. The local system browser override is not a
change to the pinned Playwright dependency or a canonical visual baseline.

The story displays authored fictional examples only; the test blocks all
API, external and non-GET requests, with service workers blocked, asserts that none were attempted, and
checks Tab entry and keyboard switching, live announcements, axe and viewport containment
for each state. No actual file or backup was read or modified.

| Viewport | Theme | Recorded location/copy            | Backup unknown                          | Location unknown                          |
| -------- | ----- | --------------------------------- | --------------------------------------- | ----------------------------------------- |
| compact  | light | [PNG](compact-light-recorded.png) | [PNG](compact-light-backup-unknown.png) | [PNG](compact-light-location-unknown.png) |
| compact  | dark  | [PNG](compact-dark-recorded.png)  | [PNG](compact-dark-backup-unknown.png)  | [PNG](compact-dark-location-unknown.png)  |
| desktop  | light | [PNG](desktop-light-recorded.png) | [PNG](desktop-light-backup-unknown.png) | [PNG](desktop-light-location-unknown.png) |
| desktop  | dark  | [PNG](desktop-dark-recorded.png)  | [PNG](desktop-dark-backup-unknown.png)  | [PNG](desktop-dark-location-unknown.png)  |

After review, the acceptance spec moved out of default discovery and uses
real Tab entry with service workers blocked. A fresh 4/4 run produced 11
byte-identical PNGs; the compact dark recorded capture was visually reviewed
again and replaced (21 differing pixels, minor rasterization only). No
visual-regression baseline changed.
