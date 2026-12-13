# Backup first-protection evidence

36 actual Chromium screenshots from the synthetic `first-protection.mjs` fixture. Desktop 1440x900; compact 390x844; light and dark. No real user data, storage or backup/restore operations. The older enlarged-text evidence is separately preserved.

The setup form explains the relative-path convention with an example, states what each destination means (App storage vs. the configured backup drive), and previews the entered target before saving (`setup-preview`). After the plan exists, the Overview shows a compact "First protection steps" checklist that reports each step honestly — a confirmed copy is not a tested restore, and a configured schedule is reported as scheduled rather than completed protection (`regular-protection` states the confirmed facts without a guarantee). When a state read fails, the checklist marks completed steps as last known and stops claiming a current success until the state is confirmed again (`stale-state`).

| State                  | Compact light                                   | Compact dark                                   | Desktop light                                   | Desktop dark                                   |
| ---------------------- | ----------------------------------------------- | ---------------------------------------------- | ----------------------------------------------- | ---------------------------------------------- |
| setup-no-media         | [PNG](setup-no-media-compact-light.png)         | [PNG](setup-no-media-compact-dark.png)         | [PNG](setup-no-media-desktop-light.png)         | [PNG](setup-no-media-desktop-dark.png)         |
| setup-media            | [PNG](setup-media-compact-light.png)            | [PNG](setup-media-compact-dark.png)            | [PNG](setup-media-desktop-light.png)            | [PNG](setup-media-desktop-dark.png)            |
| setup-preview          | [PNG](setup-preview-compact-light.png)          | [PNG](setup-preview-compact-dark.png)          | [PNG](setup-preview-desktop-light.png)          | [PNG](setup-preview-desktop-dark.png)          |
| first-backup-ready     | [PNG](first-backup-ready-compact-light.png)     | [PNG](first-backup-ready-compact-dark.png)     | [PNG](first-backup-ready-desktop-light.png)     | [PNG](first-backup-ready-desktop-dark.png)     |
| first-backup-confirmed | [PNG](first-backup-confirmed-compact-light.png) | [PNG](first-backup-confirmed-compact-dark.png) | [PNG](first-backup-confirmed-desktop-light.png) | [PNG](first-backup-confirmed-desktop-dark.png) |
| trial-passed           | [PNG](trial-passed-compact-light.png)           | [PNG](trial-passed-compact-dark.png)           | [PNG](trial-passed-desktop-light.png)           | [PNG](trial-passed-desktop-dark.png)           |
| overview-trial-passed  | [PNG](overview-trial-passed-compact-light.png)  | [PNG](overview-trial-passed-compact-dark.png)  | [PNG](overview-trial-passed-desktop-light.png)  | [PNG](overview-trial-passed-desktop-dark.png)  |
| regular-protection     | [PNG](regular-protection-compact-light.png)     | [PNG](regular-protection-compact-dark.png)     | [PNG](regular-protection-desktop-light.png)     | [PNG](regular-protection-desktop-dark.png)     |
| stale-state            | [PNG](stale-state-compact-light.png)            | [PNG](stale-state-compact-dark.png)            | [PNG](stale-state-desktop-light.png)            | [PNG](stale-state-desktop-dark.png)            |

## Review follow-up

The original 36 captures above are retained for comparison. The 14 additional
captures below use the same Chromium journey and synthetic API. Light runs save
to App storage and dark runs save to a configured drive with a source containing
leading, repeated and trailing spaces. Each run checks the create request body,
the returned destination and both Tab/Enter shortcuts. A component test covers
drive loss and reappearance while the form remains mounted.

| State             | Compact light                              | Compact dark                              | Desktop light                              | Desktop dark                              |
| ----------------- | ------------------------------------------ | ----------------------------------------- | ------------------------------------------ | ----------------------------------------- |
| Cached absence    | [PNG](stale-empty-compact-light.png)       | [PNG](stale-empty-compact-dark.png)       | [PNG](stale-empty-desktop-light.png)       | [PNG](stale-empty-desktop-dark.png)       |
| Unknown operation | [PNG](unknown-operation-compact-light.png) | [PNG](unknown-operation-compact-dark.png) | [PNG](unknown-operation-desktop-light.png) | [PNG](unknown-operation-desktop-dark.png) |
| Scheduler error   | [PNG](schedule-error-compact-light.png)    | [PNG](schedule-error-compact-dark.png)    | [PNG](schedule-error-desktop-light.png)    | [PNG](schedule-error-desktop-dark.png)    |
| Drive preview     | —                                          | [PNG](media-compact-dark.png)             | —                                          | [PNG](media-desktop-dark.png)             |
