# Backup Restore tab browser evidence

Actual Chromium captures of the Backup app Restore tab, reflecting the UC-086 A1 usability
follow-up to the merged #73: the empty state now explains what a restore point is and where to
create one, the trial timestamp is labelled as the probe start, the trial is explained as an
optional check that a download does not require, and the recovery kit points to where the
repository and recovery password live. All API responses are synthetic HTTP fixtures served by
the route handler, not readings from a real restic repository or backup drive. The browser
harness asserts the Restore tab wording contract and scoped axe (no serious or critical
violations on wcag2a/aa/21a/21aa). No real backup, restore, download or file operation was
performed.

Desktop: 1440 × 900; compact: 390 × 844. Sources are paths relative to shared storage
(`photos`), matching the Backup plan contract.

| State                                | Desktop light                                 | Desktop dark                                 | Compact light                                 | Compact dark                                 |
| ------------------------------------ | --------------------------------------------- | -------------------------------------------- | --------------------------------------------- | -------------------------------------------- |
| No restore points yet (empty state)  | [PNG](restore-empty-desktop-light.png)        | [PNG](restore-empty-desktop-dark.png)        | [PNG](restore-empty-compact-light.png)        | [PNG](restore-empty-compact-dark.png)        |
| Selected restore point, not tested   | [PNG](restore-untested-desktop-light.png)     | [PNG](restore-untested-desktop-dark.png)     | [PNG](restore-untested-compact-light.png)     | [PNG](restore-untested-compact-dark.png)     |
| Selected restore point, trial passed | [PNG](restore-trial-passed-desktop-light.png) | [PNG](restore-trial-passed-desktop-dark.png) | [PNG](restore-trial-passed-compact-light.png) | [PNG](restore-trial-passed-compact-dark.png) |

## Visual review

All 12 captures were reviewed in both themes and both viewport sizes:

- **No restore points yet.** The Restore tab is no longer a dead end. It reads "Run a backup to
  create your first restore point." with the hint "A restore point is a saved version of your
  files that you can restore later. Create one from the Overview tab.", so a first-time user
  learns what a restore point is and where to make one. The recovery kit below reads "Create a
  backup before exporting recovery instructions." No "Backup date" select is offered, because
  there is nothing to select yet.
- **Selected restore point, not tested.** Choosing a restore point shows "Download a copy of
  **photos** from the selected date. The source stays in place.", the Snapshot contents browser
  (notes.txt with a Download link, the scans folder), and the trial restore control. The trial is
  explained as optional: "Reads and checks the folder archive in temporary storage on this
  server. The source and repository stay unchanged. A trial restore is an optional check.
  Downloading a copy does not require one." The status reads "This version has not been tested."
  and the "Download folder archive" action stays available without a trial. The recovery kit
  explains where the materials live: "To recover without useCloudOS, keep a copy of the
  repository and the recovery password from Settings → Backup repository. Store them separately
  from this guide."
- **Selected restore point, trial passed.** The latest trial is labelled as the probe start, not
  a completion time: "Latest trial for this version: Passed · Started 11/2/2026, 12:00:00 PM".
  The result is scoped to this server: "Trial restore passed. Read 3,072 bytes and checked the
  archive structure: 1 file, 2 folders. Results apply to this server." The trial is still
  explained as an optional check, and the download actions remain available.

In compact views the section tabs wrap to a two-column grid and the plan actions stack; labels,
timestamps and the recovery-kit sentence wrap without expanding the layout. Dark and light themes
keep the same semantic tones, and the primary "Download folder archive" action keeps its
filled-primary treatment in both.

## Limits

- The captures show the Restore tab UI contract only. All API responses are synthetic HTTP
  fixtures, so no real restic repository, backup drive or restore was read or written; the
  evidence is not a reading of real backup behaviour.
- The trial timestamp is the probe start recorded when the trial restore began, not a completion
  time; the UI labels it "Started" accordingly.
- The section-tab buttons animate background-color/color for duration-motion-short (150ms) when
  the active tab changes, so an axe snapshot taken mid-transition would measure interpolated
  colors rather than the settled state. The harness freezes motion inside the app's open shadow
  root before each axe snapshot so the check is deterministic. That element is section-tab chrome
  outside the files changed here; its settled contrast is unchanged by this work.
