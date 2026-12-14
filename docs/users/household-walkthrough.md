# Household walkthrough — synthetic acceptance

This is a read-only, scripted browser rehearsal of the household journey
Home → Store → Files → Backup. It supplements, rather than replaces, the
[household pilot](household-pilot.md), which covers a real isolated deployment.
No server installation, real file access, backup, restore, or package operation
is part of this rehearsal.

## Reproduce

Reviewed application source baseline: main `d4218de109f3399d293819ea8f6250fbbbbece91`.
That baseline does not contain the walkthrough test or its config. To reproduce,
use a checkout of the documentation PR branch `feat/household-walkthrough-docs`
([PR #69](https://github.com/iamfromhe1l/useCloudOS/pull/69)), at the PR commit
containing this guide and the test. For the original recorded captures, the
first walkthrough commit is `f9482479cf0e7e2fa60e37c47982e2d284c4caab`.
Use an existing development checkout with dependencies and Chromium already
available. From its root:

```sh
npm run build:shared
npm run build -w @usecloud/files
npm run build -w @usecloud/backup
npm run build:budget -w @usecloud/core-frontend
USECLOUD_CHROMIUM=/usr/bin/chromium npm run visual:test -w @usecloud/core-frontend -- --config playwright.household-walkthrough.config.ts --project compact --project desktop --workers=2
```

The [walkthrough test](../../core/frontend/acceptance/household-walkthrough.walkthrough.ts)
runs against the built Core UI with the built Files and Backup frontends.
The dedicated config uses a loopback static preview (not the development API
proxy); the browser intercepts API calls with synthetic GET responses and
aborts unexpected requests. The non-admin session, package verification
metadata, available storage and history are all fixtures. Actual permissions,
publisher verification, filesystem contents and restore correctness are not
tested. No server-side runtime is required. The test saves screenshots to the
local Core `test-results` directory; these are evidence, not pixel baselines.

## Manual acceptance checklist

Follow the same sequence in the fixture-backed browser, using the UI rather
than typing routes. A reproducible automated run performs these steps through
the real app windows. English UI labels are given verbatim.

| Step        | Action and expected observation                                                                                                                                                                                                                                                                                            |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Home     | Start at the Home page. Locate the installed Files and Backup launchers, and separate data-storage availability of **30 GB available**. Neither the free space nor the server status describes a real device.                                                                                                              |
| 2. Store    | Open Store from the dock, enter `Files` in Search applications, and select the Files card's name for details. See Publisher and package trust and Requested access. Scroll down: requested package access is not the user's current grants. The signing publisher shown is a fixture. Use **Open**, not an install action. |
| 3. Files    | Read the Read-only storage notice. Locate `pilot-note.txt`, open its Actions menu, choose **Preview text**, and read the synthetic sentence. Dismiss the dialog with Escape, close Files to return to Home, then open Backup.                                                                                              |
| 4. Backup   | For Household fixture plan, read **Restore point available**, Last confirmed backup (2026-10-14), and Repository integrity: Never checked. Leave Back up now, Add plan and Restore untouched.                                                                                                                              |
| 5. Activity | Switch to Activity and see Recorded history with a successful synthetic backup. Read the distinction: a completed backup does not by itself confirm a tested restore. Stop here.                                                                                                                                           |

## Observed UX and follow-up questions

- Home exposes installed app launchers and data availability; the user does
  not have to interpret system-partition capacity. The Files preview also
  explains read-only storage and can be dismissed with Escape.
- On compact Store details, the prominent Open button precedes the full
  Requested access explanation, which requires scrolling. Consider a short
  contextual hint or jump to the explanation near the primary action,
  without changing permissions or trust behavior.
- The Backup overview provides useful separate backup and integrity information.
  The Activity text explicitly distinguishes a completed backup from a tested
  restore. Consider surfacing the same plain-language distinction closer to
  the overview's Restore point available heading, and clarifying which
  visible controls are administrative. The synthetic household role still sees
  Add plan and Back up now; their actual authorization was **not** tested and
  neither was clicked. This is an observation about UI cues, not a security
  finding.

Follow-up (2026-12-10): the Store and Backup observations above were addressed
in merged PRs [#72](https://github.com/iamfromhe1l/useCloudOS/pull/72) and
[#73](https://github.com/iamfromhe1l/useCloudOS/pull/73), and compact Files
navigation in [#74](https://github.com/iamfromhe1l/useCloudOS/pull/74). The
production UI now presents requested access before Open on compact,
distinguishes a confirmed backup from a tested restore in the Backup overview,
and clarifies folder location and empty-search recovery in Files. These
rehearsal observations remain a record of the pinned baseline above, not of the
current UI.

These were follow-up design questions, not changes to the production UI at the
rehearsal baseline. The script does not assess real backups, installation,
network availability, permissions, recovery from errors, other viewport sizes,
assistive technology, or actual novice users. See the
[release evidence](../release/evidence.md) for the broader evidence and
provenance conventions.

## Recorded rehearsal

On 2026-12-10, Chromium 156 on Debian 13 completed all four runs (390 × 844
and 1440 × 900, each light and dark) with no unexpected requests. The
initial test-development run used an incorrect locator for Open (a link, not
a button); it was corrected before the final four passing runs. This is a
functional check, not user research or a visual regression gate.

Selected original browser screenshots from the passing run:

- Compact light: [Home](../design/evidence/household-walkthrough/compact-light/01-home.png),
  [Store](../design/evidence/household-walkthrough/compact-light/02-store.png),
  [requested access](../design/evidence/household-walkthrough/compact-light/02b-requested-access.png),
  [Files list](../design/evidence/household-walkthrough/compact-light/03a-files-list.png),
  [preview](../design/evidence/household-walkthrough/compact-light/03-files.png),
  [Backup](../design/evidence/household-walkthrough/compact-light/04-backup.png),
  [Activity](../design/evidence/household-walkthrough/compact-light/05-activity.png).
- Desktop dark: [Home](../design/evidence/household-walkthrough/desktop-dark/01-home.png),
  [Backup](../design/evidence/household-walkthrough/desktop-dark/04-backup.png),
  [Activity](../design/evidence/household-walkthrough/desktop-dark/05-activity.png).

All 28 captures can be regenerated with the command above. For interactive
inspection, append `--debug` and select a single project and theme (for
example, `--project compact --grep 'light'` instead of both project flags),
then step through the test using Playwright Inspector. Do not use a real
deployment for this synthetic checklist.

Review follow-up: the stricter assertions also passed all four profiles,
including the confirmed backup timestamp and the Succeeded history entry.
The ten committed screenshots matched the new captures pixel for pixel;
the original evidence remains unchanged.
