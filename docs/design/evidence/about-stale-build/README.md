# About stale build evidence

Changed Settings → About surface: the "Running Core build" section when a
re-read fails after a successful read. Captured states cover the confirmed
build, the stale warning ("Last confirmed build" chip, not-confirmed message,
Retry action, Copy build info hidden), and the recovered build after Retry.

The matrix uses desktop (1440×900) and compact (390×844) in light and dark.

Captured in Chromium through `/settings?section=about` using a synthetic
`GET /api/v1/version` fixture: the first read succeeds, the focus-triggered
re-read is failed with 503, and Retry succeeds with a newer build. No real
system operations, privileges or credentials are involved. An axe WCAG scan is
asserted in the same run.

The focus recovery after Retry is behavioral — a successful Retry moves focus to
Copy build info — and does not change these captured visual states, so the
matrix below remains valid. Keyboard activation of Retry is verified by unit
tests rather than browser captures. Refreshing these PNGs is required only if
the layout, controls or copy of the three states changes.

`visual_review=pending` — screenshots await review by Dot.

| State                                  | Desktop light                    | Desktop dark                    | Compact light                    | Compact dark                    |
| -------------------------------------- | -------------------------------- | ------------------------------- | -------------------------------- | ------------------------------- |
| Confirmed build, copy action available | [PNG](success-desktop-light.png) | [PNG](success-desktop-dark.png) | [PNG](success-compact-light.png) | [PNG](success-compact-dark.png) |
| Stale warning after a failed re-read   | [PNG](stale-desktop-light.png)   | [PNG](stale-desktop-dark.png)   | [PNG](stale-compact-light.png)   | [PNG](stale-compact-dark.png)   |
| Retry recovers the newer build         | [PNG](retry-desktop-light.png)   | [PNG](retry-desktop-dark.png)   | [PNG](retry-compact-light.png)   | [PNG](retry-compact-dark.png)   |
