# Backup overview browser evidence

Actual Chromium captures of the Backup app Overview, reflecting the review-C corrections, the
503 last-known qualification, and the tested-restore distinction (a confirmed copy is not a
tested restore) on top of `83787a5`, plus the A2 follow-up that labels the trial timestamp as the
probe start and adds running-trial and cached-verified→503→recovery scenarios. All API responses
are synthetic HTTP fixtures served by the route handler, not readings from a real restic repository
or backup drive. The browser harness asserts the overview contract, keyboard reachability of the
primary action, and scoped axe (no serious or critical violations on wcag2a/aa/21a/21aa). No real
backup or restore operations were performed.

Desktop: 1440 × 900; compact: 390 × 844. Sources are paths relative to shared storage
(`photos`), matching the Backup plan contract.

| State                                               | Desktop light                                          | Desktop dark                                          | Compact light                                          | Compact dark                                          |
| --------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------- |
| Confirmed backup with a newer failed manual attempt | [PNG](overview-confirmed-failed-desktop-light.png)     | [PNG](overview-confirmed-failed-desktop-dark.png)     | [PNG](overview-confirmed-failed-compact-light.png)     | [PNG](overview-confirmed-failed-compact-dark.png)     |
| Saved running job, execution no longer active       | [PNG](overview-unconfirmed-running-desktop-light.png)  | [PNG](overview-unconfirmed-running-desktop-dark.png)  | [PNG](overview-unconfirmed-running-compact-light.png)  | [PNG](overview-unconfirmed-running-compact-dark.png)  |
| Scheduled failure delivered only in Activity        | [PNG](overview-scheduled-failed-desktop-light.png)     | [PNG](overview-scheduled-failed-desktop-dark.png)     | [PNG](overview-scheduled-failed-compact-light.png)     | [PNG](overview-scheduled-failed-compact-dark.png)     |
| First backup, explicit unknown                      | [PNG](overview-first-backup-desktop-light.png)         | [PNG](overview-first-backup-desktop-dark.png)         | [PNG](overview-first-backup-compact-light.png)         | [PNG](overview-first-backup-compact-dark.png)         |
| 503 after cached empty history → recovery           | [PNG](overview-unavailable-empty-desktop-light.png)    | [PNG](overview-unavailable-empty-desktop-dark.png)    | [PNG](overview-unavailable-empty-compact-light.png)    | [PNG](overview-unavailable-empty-compact-dark.png)    |
| 503 after cached running values → recovery          | [PNG](overview-unavailable-running-desktop-light.png)  | [PNG](overview-unavailable-running-desktop-dark.png)  | [PNG](overview-unavailable-running-compact-light.png)  | [PNG](overview-unavailable-running-compact-dark.png)  |
| 503 after cached terminal values → recovery         | [PNG](overview-unavailable-terminal-desktop-light.png) | [PNG](overview-unavailable-terminal-desktop-dark.png) | [PNG](overview-unavailable-terminal-compact-light.png) | [PNG](overview-unavailable-terminal-compact-dark.png) |
| 503 after a cached passed trial → recovery          | [PNG](overview-unavailable-verified-desktop-light.png) | [PNG](overview-unavailable-verified-desktop-dark.png) | [PNG](overview-unavailable-verified-compact-light.png) | [PNG](overview-unavailable-verified-compact-dark.png) |
| Trial restore running for the latest snapshot       | [PNG](overview-restore-running-desktop-light.png)      | [PNG](overview-restore-running-desktop-dark.png)      | [PNG](overview-restore-running-compact-light.png)      | [PNG](overview-restore-running-compact-dark.png)      |
| Confirmed backup with a passed trial restore        | [PNG](overview-restore-verified-desktop-light.png)     | [PNG](overview-restore-verified-desktop-dark.png)     | [PNG](overview-restore-verified-compact-light.png)     | [PNG](overview-restore-verified-compact-dark.png)     |

## Visual review

All 40 captures were reviewed in both themes and both viewport sizes:

- **Confirmed backup with a newer failed manual attempt.** The confirmed date ("Last
  confirmed backup", 01.11.2026) stays separate from the attempt strip. The manual failure
  is not hidden: the attempt shows a "Failed" chip with its own timestamp, and the error
  ("The backup drive is full.") remains visible. "Back up now" is enabled.
- **Tested restore distinction.** A confirmed copy is not a tested restore. The hero shows a
  separate "Tested restore" surface beside "Last confirmed backup": a green "Trial passed" chip
  with the probe-start timestamp ("Started …") when a trial restore passed for the latest
  snapshot, or a neutral "Not verified yet" chip whose hint matches the current state. The hint
  offers to run a trial restore only when no trial is running and the state read works; when a
  trial is already running it asks the user to wait for that trial to finish, and when the state
  read is unavailable it asks the user to wait for the connection to be restored. It never presents
  starting a new trial restore as available in those two cases. An unknown, running or failed trial
  is never shown as success. A passed trial is explained as a read/check of the stored version on
  this server at the time of the test, not a guarantee of a full or future restore or of restoring
  on another device. The heading subtitle repeats the plain-language distinction, and "Back up now"
  carries a caption noting it starts a new backup and requires administrator access.
- **Saved running job, execution no longer active.** The attempt chip reads "Last reported:
  running" (neutral), never "In progress", because the authoritative `latestOperation` is
  unknown. "Back up now" is disabled while no execution is active.
- **Scheduled failure delivered only in Activity.** The Overview keeps the attempt time but
  shows no "Failed" chip and no error text; the scheduled failure surfaces only in Activity.
  This holds after reopening (the harness reloads before asserting).
- **First backup, explicit unknown.** The heading reads "Ready for the first backup" with
  "No backup yet" and "No backup attempts yet" instead of an assumed success. The plan source
  and destination are labelled truthfully as "Source" / "Destination" before the first backup.
- **503 after cached empty history → recovery.** Under 503 the whole summary is marked last
  known: a warning "Last known" chip sits beside the heading, a marker line reads "Current
  availability is unconfirmed. This overview shows the last known state.", and the empty
  wording is qualified ("No backup yet (last known)", "No backup attempts yet (last known)",
  "Never checked (last known)"). "Back up now" is disabled. After recovery the qualifiers and
  chip are removed and the button re-enables.
- **503 after cached running values → recovery.** Under 503 the saved running backup and check
  read "Last reported: running" (never "In progress"), the attempt label becomes "Last known
  backup attempt", and the "Last known" chip and marker line appear. The tested-restore hint waits
  for the connection ("Wait for the connection to be restored…") instead of offering a trial
  restore. After recovery the running operation is confirmed again ("In progress") and the primary
  action stays blocked while it runs.
- **503 after cached terminal values → recovery.** Under 503 the confirmed date, the failed
  attempt ("Failed" chip) and the integrity outcome ("Passed (last known)") stay visible but are
  qualified as last known, with the "Last known" chip and marker line. The tested-restore hint waits
  for the connection ("Wait for the connection to be restored…") instead of offering a trial
  restore. After recovery the qualifiers are removed and "Back up now" re-enables.
- **503 after a cached passed trial → recovery.** Under 503 the passed trial stays visible but is
  qualified: the chip reads "Trial passed (last known)" beside the warning "Last known" chip and
  the marker line, and "Back up now" is disabled. After recovery the "(last known)" qualifier and
  the chip are removed, "Trial passed" reads plainly, and the button re-enables.
- **Trial restore running for the latest snapshot.** A trial restore still running for the latest
  snapshot is not a passed restore: the surface keeps the neutral "Not verified yet" chip and asks
  the user to wait for the running trial to finish ("A trial restore is in progress. Wait for it to
  finish…"), with no "Trial passed" chip, no timestamp, and no offer to start a new trial restore.

In compact views the definition rows stack label above value and the section tabs wrap to a
two-column grid; labels and timestamps wrap without expanding the layout. The "Last known" chip
wraps below the heading in compact views. Dark and light themes keep the same semantic status
tones. The primary action is keyboard reachable in the confirmed state (the harness focuses
"Back up now" and asserts focus).

The four pre-existing states were re-captured alongside the new 503 scenarios because the
heading block was restructured to host the "Last known" chip; their visible content is
unchanged. The hero was restructured again to host the "Tested restore" surface and the action
caption, so every confirmed-backup state was re-captured; their visible content is otherwise
unchanged. The A2 follow-up re-captured the confirmed-backup states again because the "Tested
restore" surface wording changed (the chip now reads "Trial passed", the timestamp is labelled as
the probe start, and the boundary explanation was added); their visible layout is otherwise
unchanged.

## Limits

- The captures show the Overview UI contract only. All API responses are synthetic HTTP fixtures,
  so no real restic repository, backup drive or restore was read or written; the evidence is not a
  reading of real backup behaviour.
- The trial timestamp is the probe start recorded when the trial restore began, not a completion
  time; the UI labels it "Started" accordingly.
- The sibling Activity harness (`activity-friendly.mjs`) was observed to fail non-deterministically
  on a `color-contrast` violation for the section-tab chrome (the `aria-pressed` tab button), with
  the same viewport passing in one run and failing in another. That element is outside the files
  changed here, so it is reported as a known harness/timing limitation rather than a regression
  introduced by this work, and it was not altered in this change.
