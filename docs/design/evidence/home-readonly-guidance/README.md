# Home · read-only data mount

Chromium 156.0.8078.79, synthetic Core Home route, running Files and Backup, Shared read and write grants. The /data mount reports read-only with 30,000,000,000 bytes available. Open Household archive using Enter, then Tab to the Files action.

- Before — bb2bc4602a54bcb72583ac6050cbb36fbeb0605f with the new browser fixture only. All four profiles offered folder creation and upload.
- After — same fixture with this change. Review storage links to Settings. The focused Files link opens the browser without promising write access or a backup.
- Desktop 1440×900 and compact 390×844, dark and light. root200 doubles CSS root text size, not native page zoom. The adjacent Backup shortcut wraps very narrowly at this scale, outside this guidance change.

See [home-setup.spec.ts](../../../../core/frontend/tests/home-setup.spec.ts). Local review captures only. No canonical baselines replaced.
