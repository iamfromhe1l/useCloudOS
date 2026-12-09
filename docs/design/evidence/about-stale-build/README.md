# About stale build evidence

Changed Settings → About surface: the "Running Core build" section across its
read states. Captured states cover the confirmed build, the stale warning
("Last confirmed build" chip, not-confirmed message, Retry action, Copy build
info hidden), the pending Retry read in flight (stale warning retained,
"Retrying the build read…" status, Retry disabled against a second read), the
recovered build after a keyboard Retry, the unavailable read (error state with
Retry), and the focused recovered state after Retry.

The matrix uses desktop (1440×900) and compact (390×844) in light and dark.

Captured in Chromium through `/settings?section=about` using a synthetic
`GET /api/v1/version` fixture: the first read succeeds, the focus-triggered
re-read is failed with 503, and Retry succeeds with a newer build (the Retry
response is delayed so the pending state is observable and captured); a second
scenario starts from an unavailable read and recovers with a keyboard Retry. No
real system operations, privileges or credentials are involved. An axe WCAG scan
is asserted in the same run.

Retry is activated with the keyboard (Enter) in the real browser, and the focus
recovery is asserted there (`toBeFocused` on Copy build info) as well as in unit
tests. Chromium does not render the focus-visible ring for the programmatic
recovery focus, so the focused-state capture shows the recovered build with the
copy action focused (verified by assertion) but without a drawn ring; a
keyboard-driven focus is what renders the ring. Refreshing these PNGs is
required only if the layout, controls or copy of the states changes.

`visual_review=recaptured-and-reviewed-in-session` — the matrix was recaptured
and reviewed in-session for the keyboard, unavailable and focused states; an
independent review of the full matrix remains with Dot.

| State                                        | Desktop light                        | Desktop dark                        | Compact light                        | Compact dark                        |
| -------------------------------------------- | ------------------------------------ | ----------------------------------- | ------------------------------------ | ----------------------------------- |
| Confirmed build, copy action available       | [PNG](success-desktop-light.png)     | [PNG](success-desktop-dark.png)     | [PNG](success-compact-light.png)     | [PNG](success-compact-dark.png)     |
| Stale warning after a failed re-read         | [PNG](stale-desktop-light.png)       | [PNG](stale-desktop-dark.png)       | [PNG](stale-compact-light.png)       | [PNG](stale-compact-dark.png)       |
| Pending Retry read in flight                 | [PNG](pending-desktop-light.png)     | [PNG](pending-desktop-dark.png)     | [PNG](pending-compact-light.png)     | [PNG](pending-compact-dark.png)     |
| Keyboard Retry recovers the newer build      | [PNG](retry-desktop-light.png)       | [PNG](retry-desktop-dark.png)       | [PNG](retry-compact-light.png)       | [PNG](retry-compact-dark.png)       |
| Unavailable read with Retry                  | [PNG](unavailable-desktop-light.png) | [PNG](unavailable-desktop-dark.png) | [PNG](unavailable-compact-light.png) | [PNG](unavailable-compact-dark.png) |
| Focused recovered state after keyboard Retry | [PNG](focus-desktop-light.png)       | [PNG](focus-desktop-dark.png)       | [PNG](focus-compact-light.png)       | [PNG](focus-compact-dark.png)       |
