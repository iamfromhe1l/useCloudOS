# Backup Activity friendly UX – synthetic browser evidence

This is the existing Backup Activity tab, the only current Activity viewer found in Core/apps. It is not a new platform event feed. The independent change is limited to BackupActivity and its synthetic tests; parent BackupPlan, event queries, timestamps, actions, status values and permission behavior are unchanged. No filter exists in this tab, and no new event source/filter, user-data collection or runtime operation is introduced.

The initial plan loading skeleton remains in BackupPlan. A fresh empty history is distinct from a failed refresh with no known rows. Cached activity remains visible and labelled last known; a stale running job is not presented as currently running. Existing status names and recorded error messages are retained with short plain-language explanations; the latest reported operation and recorded history have accessible grouping. A completed backup is not a guarantee of a tested restore.

The local fixture mounts the built Backup Custom Element using the existing app contract, intercepts every request, permits only synthetic GET responses and verifies no unexpected requests. It exercises the Activity button by keyboard, empty, automatic unavailable/known/stale/recovered transitions, focus, the exact raw status and timestamp of every row, and axe. No Core host, real backup, restore, repository, sign-in, permissions, or real data are involved.

Actual Chromium 156.0.8078.79 on Debian 13, local renderer, four viewport profiles and both themes. These images represent the app surface (not a real Core shell). Historical background-operation evidence is unchanged.

| Viewport / theme | Empty | Unavailable | History | History lower | Stale |
| --- | --- | --- | --- | --- | --- |
| compact light | [empty](compact-light-empty.png) | [unavailable](compact-light-unavailable.png) | [history](compact-light-history.png) | [history-end](compact-light-history-end.png) | [stale](compact-light-stale.png) |
| compact dark | [empty](compact-dark-empty.png) | [unavailable](compact-dark-unavailable.png) | [history](compact-dark-history.png) | [history-end](compact-dark-history-end.png) | [stale](compact-dark-stale.png) |
| medium light | [empty](medium-light-empty.png) | [unavailable](medium-light-unavailable.png) | [history](medium-light-history.png) | [history-end](medium-light-history-end.png) | [stale](medium-light-stale.png) |
| medium dark | [empty](medium-dark-empty.png) | [unavailable](medium-dark-unavailable.png) | [history](medium-dark-history.png) | [history-end](medium-dark-history-end.png) | [stale](medium-dark-stale.png) |
| desktop light | [empty](desktop-light-empty.png) | [unavailable](desktop-light-unavailable.png) | [history](desktop-light-history.png) | [history-end](desktop-light-history-end.png) | [stale](desktop-light-stale.png) |
| desktop dark | [empty](desktop-dark-empty.png) | [unavailable](desktop-dark-unavailable.png) | [history](desktop-dark-history.png) | [history-end](desktop-dark-history-end.png) | [stale](desktop-dark-stale.png) |
| large light | [empty](large-light-empty.png) | [unavailable](large-light-unavailable.png) | [history](large-light-history.png) | [history-end](large-light-history-end.png) | [stale](large-light-stale.png) |
| large dark | [empty](large-dark-empty.png) | [unavailable](large-dark-unavailable.png) | [history](large-dark-history.png) | [history-end](large-dark-history-end.png) | [stale](large-dark-stale.png) |

[Synthetic browser test](../../../../apps/backup/frontend/tests/activity-friendly.mjs).
