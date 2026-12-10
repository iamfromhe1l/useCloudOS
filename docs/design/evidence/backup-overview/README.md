# Backup overview browser evidence

Actual Chromium captures of the Backup app Overview on `feat/backup-friendly-summary`,
reflecting the review-C corrections on top of `36672cb`. All API responses are synthetic
HTTP fixtures served by the route handler, not readings from a real restic repository or
backup drive. The browser harness asserts the overview contract, keyboard reachability of
the primary action, and scoped axe (no serious or critical violations on wcag2a/aa/21a/21aa).
No real backup or restore operations were performed.

Desktop: 1440 × 900; compact: 390 × 844. Sources are paths relative to shared storage
(`photos`), matching the Backup plan contract.

| State                                               | Desktop light                                         | Desktop dark                                         | Compact light                                         | Compact dark                                         |
| --------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------- |
| Confirmed backup with a newer failed manual attempt | [PNG](overview-confirmed-failed-desktop-light.png)    | [PNG](overview-confirmed-failed-desktop-dark.png)    | [PNG](overview-confirmed-failed-compact-light.png)    | [PNG](overview-confirmed-failed-compact-dark.png)    |
| Saved running job, execution no longer active       | [PNG](overview-unconfirmed-running-desktop-light.png) | [PNG](overview-unconfirmed-running-desktop-dark.png) | [PNG](overview-unconfirmed-running-compact-light.png) | [PNG](overview-unconfirmed-running-compact-dark.png) |
| Scheduled failure delivered only in Activity        | [PNG](overview-scheduled-failed-desktop-light.png)    | [PNG](overview-scheduled-failed-desktop-dark.png)    | [PNG](overview-scheduled-failed-compact-light.png)    | [PNG](overview-scheduled-failed-compact-dark.png)    |
| First backup, explicit unknown                      | [PNG](overview-first-backup-desktop-light.png)        | [PNG](overview-first-backup-desktop-dark.png)        | [PNG](overview-first-backup-compact-light.png)        | [PNG](overview-first-backup-compact-dark.png)        |

## Visual review

All 16 captures were reviewed in both themes and both viewport sizes:

- **Confirmed backup with a newer failed manual attempt.** The confirmed date ("Last
  confirmed backup", 01.11.2026) stays separate from the attempt strip. The manual failure
  is not hidden: the attempt shows a "Failed" chip with its own timestamp, and the error
  ("The backup drive is full.") remains visible. "Back up now" is enabled.
- **Saved running job, execution no longer active.** The attempt chip reads "Last reported:
  running" (neutral), never "In progress", because the authoritative `latestOperation` is
  unknown. "Back up now" is disabled while no execution is active.
- **Scheduled failure delivered only in Activity.** The Overview keeps the attempt time but
  shows no "Failed" chip and no error text; the scheduled failure surfaces only in Activity.
  This holds after reopening (the harness reloads before asserting).
- **First backup, explicit unknown.** The heading reads "Ready for the first backup" with
  "No backup yet" and "No backup attempts yet" instead of an assumed success. The plan source
  and destination are labelled truthfully as "Source" / "Destination" before the first backup.

In compact views the definition rows stack label above value and the section tabs wrap to a
two-column grid; labels and timestamps wrap without expanding the layout. Dark and light
themes keep the same semantic status tones. The primary action is keyboard reachable in the
confirmed state (the harness focuses "Back up now" and asserts focus).
