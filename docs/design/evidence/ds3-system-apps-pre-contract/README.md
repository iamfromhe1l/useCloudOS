# UC-115-III · Consumer layout checkpoint

These are **actual built Core browser captures against the original host**,
not DS3 visual acceptance or updated strict baselines. The approved
shared theme/UI and shell are not yet present in the integration branch at
the time of this checkpoint. All images are 390×844, light, Moss,
synthetic fixtures only.

| State | Evidence |
| --- | --- |
| Settings appearance, existing mode controls and generated previews | [PNG](appearance.png) |
| Account and ordinary session information | [PNG](account.png) |
| Publisher trust form, unsubmitted | [PNG](publisher.png) |
| Data-first storage readings | [PNG](storage.png) |
| Stale readings with Retry | [PNG](storage-stale.png) |
| Read-only recipe metadata | [PNG](recipe.png) |
| Installed application management | [PNG](installed-management.png) |
| Synthetic package update review | [PNG](update-review.png) |

Reproduction: build Core and run the dedicated
`playwright.ds3-system-apps.config.ts` config with Chromium, compact/light.
The existing tests capture these states with their documented evidence
environment variables. No backend, real operations or account changes.
The visual matrix and shared-component integration remain outstanding.
