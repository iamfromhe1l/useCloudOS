# Household archive on Home

Captured at `477821f5a3f969ada15a95e23885e3854c59ad19`, based on `3ff0d1ba0b4124cb8d18489d6875149646b20578`. Chromium 156, reduced motion, synthetic responses, real Core shell and Files 0.7.0 frontend.

| Viewport                 | Guide with keyboard focus       | Folder after upload               |
| ------------------------ | ------------------------------- | --------------------------------- |
| Desktop 1440 × 900 dark  | [Home](desktop-dark-guide.png)  | [Files](desktop-dark-folder.png)  |
| Desktop 1440 × 900 light | [Home](desktop-light-guide.png) | [Files](desktop-light-folder.png) |
| Compact 390 × 844 dark   | [Home](compact-dark-guide.png)  | [Files](compact-dark-folder.png)  |
| Compact 390 × 844 light  | [Home](compact-light-guide.png) | [Files](compact-light-folder.png) |

Build shared packages and Files first. In Core frontend run `HAR_CAPTURE=/tmp/harshots npx playwright test home-household-archive.spec.ts home-files-first-session.spec.ts home-composition.spec.ts --project desktop --project compact`. Local runs used system Chromium via a temporary Playwright config.

The guide issues no app API calls. Enter opens Files at its registered route. The user chooses Receipts, enables the optional session inbox and invokes Upload files. A synthetic five-byte file produces one intercepted PUT. Files confirms completion and lists Receipt.txt. Home holds no folder choice, file content or backup state. A direct folder destination would need a supported Files navigation contract.

The keyboard test also checks effective permission denial, read-only browsing and the native offline modal blocking focus. Axe runs on the expanded Home guide. No physical device, real upload or backup was tested.

## Registry refresh

[Desktop](desktop-dark-checking.png) and [compact](compact-dark-checking.png) at `91f62c7cdc84969958192f8e282f8a902f833e40`. The synthetic registry GET is deliberately held across a scheduled refresh. The same open disclosure and focused action remain mounted, with no href or click handler until the server confirms access. A denial returns local focus to the summary. A stopped app returns focus to the Home heading only when the disclosure owned focus. Moving to Technical details during refresh keeps focus there.
