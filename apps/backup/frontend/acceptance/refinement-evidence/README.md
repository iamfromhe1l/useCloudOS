# DS3 Backup overview refinement

Actual Chromium 156.0.8078.79 captures of Core `/apps/backup`, built Backup module, synthetic Family documents plan. Desktop 1440 × 900 and compact 390 × 844, light and dark. The source checkpoint is `3c88d459178de4006251d0e14ebacaf4b2d5bead`, atop accepted foundation via `aea253981f6911bd27566daea185d49c5c4056e7`. The subsequent accepted starter/SDK merge changes no Backup or Core runtime code. Existing baseline evidence remains unchanged.

- [Desktop dark](desktop-dark-refined.png)
- [Desktop light](desktop-light-refined.png)
- [Compact dark](compact-dark-refined.png)
- [Compact light](compact-light-refined.png)

The confirmed-copy focal card and tested-restore card deliberately convey different facts. The action reviews the existing selected restore point; it does not start a trial or perform a restore. Recent activity reflects fixture job records, excluding scheduled failures from the overview (they remain in Activity). Stale state blocks backup and hides review. No real repository, operation, restore, host or user data accessed.

Validation: shared build, 36 focused Overview unit tests, Backup build, scoped ESLint (zero warnings), four targeted Chromium acceptance cases with no serious/critical axe violations. The browser tests reject write/other API requests; verify real route, actual built app, action visibility, keyboard focus on section changes, confirmed-copy history, stale gating and compact navigation. The browser cases were executed in subsets; full prior baseline suite not repeated. Re-run via `USECLOUD_CHROMIUM=/usr/bin/chromium BACKUP_BROWSER_EVIDENCE=<dir> node_modules/.bin/playwright test --config apps/backup/frontend/acceptance/playwright.config.ts overview-refinement --workers=1 --reporter=list`.

Limitations: captures use the accepted integration foundation and existing Core shell, not D's independently pending shell redesign. Composition was evaluated against the owner's reported reference requirements; original approved PNG was not independently available for pixel comparison in this workspace. No claim of final integrated visual sign-off.
