# UC-092 — complete household walkthrough (synthetic)

Base: accepted main `1d95dff` (merge of #83 after #82). This extends the actual #69
walkthrough from Core Home through Store, installed Files, Backup Overview and
Activity to Restore without initiating any operation. The original evidence
and household pilot documentation are unchanged.

The browser uses built Core, Files and Backup artifacts and fixture manifests,
an ordinary user registry/session, fixed time/time zone and local theme seed.
All requests are intercepted and nonlocal, unexpected API requests and
non-GET requests fail the scenario. Only the explicitly defined synthetic
text-preview body is read. Browser downloads are disabled, and the scenario
asserts no download events. Store's verification badge, data capacity,
successful backup history and selected snapshot are fictional fixture values;
none proves real publisher trust, storage state, backup or recovered contents.

## Acceptance

- Home shows Files and Backup and the fixture's 30 GB available.
- Store searches Files, distinguishes publisher/package trust and requested
  access from current grants, and opens the installed app. Compact asserts
  that the Requested access section precedes Open both in DOM order and geometry.
- Files shows read-only state, opens Documents then Family, checks the current
  breadcrumb at each level, previews the synthetic note, closes with Escape,
  and returns to Documents using the breadcrumb. No real filesystem or upload is involved.
- Backup Overview confirms the fixture's last backup date and the Tested restore
  card explicitly shows Not verified yet. Activity shows
  exactly one Succeeded entry, without claiming a tested restore.
- Restore initially asks to choose a date. Selecting the same recorded date
  displays the copy/source-stays wording, not-tested status, optional-trial
  explanation and recovery-kit information. Links and trial controls are
  observed only, never activated. No actual restore, trial, download, export,
  installation or backend interaction was attempted.

## Actual Chromium PNG (four profiles × thirteen views)

| State                   | Desktop light                                    | Desktop dark                                    | Compact light                                    | Compact dark                                    |
| ----------------------- | ------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------ | ----------------------------------------------- |
| Home                    | [PNG](desktop-light/01-home.png)                 | [PNG](desktop-dark/01-home.png)                 | [PNG](compact-light/01-home.png)                 | [PNG](compact-dark/01-home.png)                 |
| Store                   | [PNG](desktop-light/02-store.png)                | [PNG](desktop-dark/02-store.png)                | [PNG](compact-light/02-store.png)                | [PNG](compact-dark/02-store.png)                |
| Requested access        | [PNG](desktop-light/02b-requested-access.png)    | [PNG](desktop-dark/02b-requested-access.png)    | [PNG](compact-light/02b-requested-access.png)    | [PNG](compact-dark/02b-requested-access.png)    |
| Files list              | [PNG](desktop-light/03a-files-list.png)          | [PNG](desktop-dark/03a-files-list.png)          | [PNG](compact-light/03a-files-list.png)          | [PNG](compact-dark/03a-files-list.png)          |
| Files parent folder     | [PNG](desktop-light/03b-files-folder.png)        | [PNG](desktop-dark/03b-files-folder.png)        | [PNG](compact-light/03b-files-folder.png)        | [PNG](compact-dark/03b-files-folder.png)        |
| Files nested folder     | [PNG](desktop-light/03c-files-nested.png)        | [PNG](desktop-dark/03c-files-nested.png)        | [PNG](compact-light/03c-files-nested.png)        | [PNG](compact-dark/03c-files-nested.png)        |
| Files preview           | [PNG](desktop-light/03-files.png)                | [PNG](desktop-dark/03-files.png)                | [PNG](compact-light/03-files.png)                | [PNG](compact-dark/03-files.png)                |
| Files breadcrumb return | [PNG](desktop-light/03d-files-return.png)        | [PNG](desktop-dark/03d-files-return.png)        | [PNG](compact-light/03d-files-return.png)        | [PNG](compact-dark/03d-files-return.png)        |
| Backup Overview         | [PNG](desktop-light/04-backup.png)               | [PNG](desktop-dark/04-backup.png)               | [PNG](compact-light/04-backup.png)               | [PNG](compact-dark/04-backup.png)               |
| Activity                | [PNG](desktop-light/05-activity.png)             | [PNG](desktop-dark/05-activity.png)             | [PNG](compact-light/05-activity.png)             | [PNG](compact-dark/05-activity.png)             |
| Restore — choose        | [PNG](desktop-light/06-restore-choose.png)       | [PNG](desktop-dark/06-restore-choose.png)       | [PNG](compact-light/06-restore-choose.png)       | [PNG](compact-dark/06-restore-choose.png)       |
| Restore — selected      | [PNG](desktop-light/07-restore-selected.png)     | [PNG](desktop-dark/07-restore-selected.png)     | [PNG](compact-light/07-restore-selected.png)     | [PNG](compact-dark/07-restore-selected.png)     |
| Recovery kit (scrolled) | [PNG](desktop-light/08-restore-recovery-kit.png) | [PNG](desktop-dark/08-restore-recovery-kit.png) | [PNG](compact-light/08-restore-recovery-kit.png) | [PNG](compact-dark/08-restore-recovery-kit.png) |

Desktop: 1440 × 900; compact: 390 × 844. Screenshots are real viewport
captures including the Core shell. Some compact details require scrolling;
the recovery-kit capture demonstrates lower content without following the link.
These are visual evidence, not new pixel-comparison baselines.

## Reproduction

With existing locked dependencies and Chromium, from this feature branch
or its merged revision:

```sh
npm run build:shared
npm run build:budget -w @usecloud/core-frontend
npm run build -w @usecloud/files
npm run build -w @usecloud/backup
USECLOUD_CHROMIUM=/usr/bin/chromium npm run visual:test -w @usecloud/core-frontend -- --config playwright.household-walkthrough.config.ts --project=compact --project=desktop --workers=2
```

The existing Storage frontend workflow runs the same four scenarios with
its locked Chromium after building Files and Backup, without removing or
relaxing any existing checks. In addition to the existing Core frontend,
packages, workflow and root dependency paths, UC-101 triggers this same
workflow on Files or Backup frontend-only changes and changes to the two
manifests that the fixture reads. These newly matching PRs run the full
existing Storage job, not just the walkthrough. There is no new job; the
separate app frontend workflows retain their own regressions. Backend-only, unrelated
application and documentation-only changes are not included by these new
paths, because this walkthrough exercises built UI with synthetic fixtures,
not live backends. Existing same-repository public PR and base-branch
conditions remain unchanged. This is a bounded synthetic acceptance path,
not a real household pilot or proof of actual recovery.
