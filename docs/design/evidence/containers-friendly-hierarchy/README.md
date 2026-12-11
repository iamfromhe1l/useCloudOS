# Containers friendly hierarchy · UC-084

The original Overview repeated name, image and state already shown by the
header and displayed an unlabelled ID. Its lifecycle information was below
the duplicate identity card on compact. The revised Overview shows Activity
before a distinct Technical details card, with the exact image and ID
available once. The header retains the name and state and allows long names
to wrap. The list explains empty and no-match states in plain language;
“Reset all” matches the existing reset behavior.

Actual viewport captures, synthetic local Core fixtures only. Browser:
Debian 13 Chromium 156.0.8078.79, using the existing Playwright compact
(390×844) and desktop (1440×900) projects with an uncommitted executable
override. The test blocks non-GET and external requests. It checks the
actual list → detail → tabs → Back entry path, keyboard focus, no-match
Reset, no overflow and axe. No live container operations or network changes
are performed. Document captures are not canonical visual baselines.

| Viewport | Theme | Overview before                 | Overview after                   | Technical                          | No matches                          | Empty                          | Long name                            | Long values                             |
| -------- | ----- | ------------------------------- | -------------------------------- | ---------------------------------- | ----------------------------------- | ------------------------------ | ------------------------------------ | --------------------------------------- |
| compact  | light | [PNG](compact-light-before.png) | [PNG](compact-light-details.png) | [PNG](compact-light-technical.png) | [PNG](compact-light-no-matches.png) | [PNG](compact-light-empty.png) | [PNG](compact-light-long-header.png) | [PNG](compact-light-long-technical.png) |
| compact  | dark  | [PNG](compact-dark-before.png)  | [PNG](compact-dark-details.png)  | [PNG](compact-dark-technical.png)  | [PNG](compact-dark-no-matches.png)  | [PNG](compact-dark-empty.png)  | [PNG](compact-dark-long-header.png)  | [PNG](compact-dark-long-technical.png)  |
| desktop  | light | [PNG](desktop-light-before.png) | [PNG](desktop-light-details.png) | [PNG](desktop-light-technical.png) | [PNG](desktop-light-no-matches.png) | [PNG](desktop-light-empty.png) | [PNG](desktop-light-long-header.png) | [PNG](desktop-light-long-technical.png) |
| desktop  | dark  | [PNG](desktop-dark-before.png)  | [PNG](desktop-dark-details.png)  | [PNG](desktop-dark-technical.png)  | [PNG](desktop-dark-no-matches.png)  | [PNG](desktop-dark-empty.png)  | [PNG](desktop-dark-long-header.png)  | [PNG](desktop-dark-long-technical.png)  |

The original strict discovery snapshots for empty and no-match text remain
unchanged. All 16 affected local comparisons (four viewports × two themes ×
two states) fail against the older references, as expected from the wording
change and the different local renderer. Canonical Linux pinned-browser
comparisons must be reviewed before updating those references; no thresholds,
screenshots or visual gates are weakened here.
