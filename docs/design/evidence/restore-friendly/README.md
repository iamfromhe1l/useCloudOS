# Backup Restore tab browser evidence

UC-086 follow-up: actual Chromium captures of the Restore tab with synthetic HTTP GET
fixtures only. Healthy empty history explains how to create the first restore point;
cached or unconfirmed empty history instead explains why Backup cannot yet confirm
availability. No real backup, restore, download, file operation or password access
was performed.

Desktop: 1440 × 900; compact: 390 × 844. Locale: en-US; time zone: UTC.
Sources are paths relative to shared storage (`photos`).

| State                                | Desktop light                                      | Desktop dark                                      | Compact light                                      | Compact dark                                      |
| ------------------------------------ | -------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------- |
| Healthy empty history                | [PNG](restore-empty-desktop-light.png)             | [PNG](restore-empty-desktop-dark.png)             | [PNG](restore-empty-compact-light.png)             | [PNG](restore-empty-compact-dark.png)             |
| Cached empty history, unavailable    | [PNG](restore-empty-unavailable-desktop-light.png) | [PNG](restore-empty-unavailable-desktop-dark.png) | [PNG](restore-empty-unavailable-compact-light.png) | [PNG](restore-empty-unavailable-compact-dark.png) |
| Empty history, unknown state         | [PNG](restore-empty-unknown-desktop-light.png)     | [PNG](restore-empty-unknown-desktop-dark.png)     | [PNG](restore-empty-unknown-compact-light.png)     | [PNG](restore-empty-unknown-compact-dark.png)     |
| Empty history, operation running     | [PNG](restore-empty-running-desktop-light.png)     | [PNG](restore-empty-running-desktop-dark.png)     | [PNG](restore-empty-running-compact-light.png)     | [PNG](restore-empty-running-compact-dark.png)     |
| Selected restore point, not tested   | [PNG](restore-untested-desktop-light.png)          | [PNG](restore-untested-desktop-dark.png)          | [PNG](restore-untested-compact-light.png)          | [PNG](restore-untested-compact-dark.png)          |
| Selected restore point, trial passed | [PNG](restore-trial-passed-desktop-light.png)      | [PNG](restore-trial-passed-desktop-dark.png)      | [PNG](restore-trial-passed-compact-light.png)      | [PNG](restore-trial-passed-compact-dark.png)      |

## Visual and functional review

- Healthy empty history explains what a restore point is and directs the user to Overview.
  Unavailable, unknown and running states do not suggest starting another operation:
  they show the last-known empty history and the applicable wait message. Recovery guidance
  waits for a confirmed restore point. The harness checks that guidance returns on recovery.
- Selected history explains an optional trial and that the original stays in place.
  The recovery kit distinguishes a separately prepared complete repository copy from
  Settings → Backup repository, which explains storage and provides the recovery password;
  Settings does not export the repository.
- Passed trial evidence labels the fixture's probe start (2026-11-02T09:00:00Z), not a
  completion time. The synthetic result is scoped to this server.
- Captures are viewport snapshots; lower content may require scrolling. The harness
  verifies that the instructions link is fully visible after scrolling without following it.
  Scoped axe checks cover WCAG 2 A/AA and 2.1 A/AA, with no serious or critical violations.

## Reproduction

From the repository root with existing project dependencies and Chromium installed:

```sh
npm run build:shared
npm run build -w @usecloud/backup
USECLOUD_CHROMIUM=/usr/bin/chromium USECLOUD_BACKUP_SCREENSHOTS=docs/design/evidence/restore-friendly node apps/backup/frontend/tests/restore-friendly.mjs
```

The existing Backup frontend CI job runs the same harness using its Playwright Chromium
and does not regenerate committed screenshots. The harness freezes section-tab motion
before axe snapshots for deterministic settled contrast.

## Limits

These 24 screenshots and functional assertions demonstrate synthetic presentation only.
They do not establish real repository availability, successful backup, recovery, export
or access to a recovery password.
