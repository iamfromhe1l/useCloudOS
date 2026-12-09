# About build info copy evidence

Changed Settings → About surface: the "Running Core build" section with a single
"Copy build info" action. Captured states cover full build identity, explicitly
unrecorded commit/build time, a blocked clipboard, and an unavailable clipboard.

The matrix uses desktop (1440×900) and compact (390×844) in light and dark.

Captured in Chromium through `/settings?section=about` using a synthetic
`GET /api/v1/version` fixture and a mocked `navigator.clipboard` (the real system
clipboard is never read or written). Keyboard activation (Enter and Space) and an
axe WCAG scan are asserted in the same run.

`visual_review=pending` — screenshots await review by Dot.

| State                                       | Desktop light                        | Desktop dark                        | Compact light                        | Compact dark                        |
| ------------------------------------------- | ------------------------------------ | ----------------------------------- | ------------------------------------ | ----------------------------------- |
| Full build info copied by keyboard          | [PNG](full-desktop-light.png)        | [PNG](full-desktop-dark.png)        | [PNG](full-compact-light.png)        | [PNG](full-compact-dark.png)        |
| Unrecorded fields marked and copied         | [PNG](unknown-desktop-light.png)     | [PNG](unknown-desktop-dark.png)     | [PNG](unknown-compact-light.png)     | [PNG](unknown-compact-dark.png)     |
| Clipboard blocked by the browser            | [PNG](blocked-desktop-light.png)     | [PNG](blocked-desktop-dark.png)     | [PNG](blocked-compact-light.png)     | [PNG](blocked-compact-dark.png)     |
| Clipboard API unavailable (action disabled) | [PNG](unavailable-desktop-light.png) | [PNG](unavailable-desktop-dark.png) | [PNG](unavailable-compact-light.png) | [PNG](unavailable-compact-dark.png) |
