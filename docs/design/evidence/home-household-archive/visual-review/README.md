# Archive guide design review

Paired captures from Chromium 158.0.8127.0 on Dot cloud, reduced motion, English, synthetic API fixtures, real Files frontend. No external accounts or data.

- [Before](before) uses the Home sources and browser spec from `4be0038dfb9dc67ddca40c527c4612c498a9e1e8` in the same workspace. Four upload journeys passed.
- [After](after) uses `ab1b3504e78784062afa7b5d81a639f47a8e0ce8`. All 18 cases in home-household-archive, home-files-first-session and home-composition passed, including keyboard, held registry checks, permission loss, offline, axe on the guide, and doubled root text. The latter checks text scaling, not native browser zoom.

Compare desktop 1440 × 900 and compact 390 × 844 in dark and light. Guide screenshots follow keyboard focus and can differ in scroll position. The foreground guide replaces the duplicate shortcut and instructions with three steps. Privacy and copy limits remain visible. The temporary inbox is optional. Checking captures show the disabled link, and folder captures show Files after the synthetic upload.

These are review artifacts, not strict baselines or independent design approval.

## Retry focus delta

The 503 recovery regression in home-files-first-session.spec.ts keeps the archive open and holds the retry response. On success the visible summary receives focus, then Tab reaches the Files action. If focus has moved to Technical details, it stays there. The collapsed case still returns to Browse files. Chromium 158 passed all 16 first-session and archive checks on desktop and compact, including axe and doubled text. This delta changes focus handling only. The paired PNGs above are the reviewed visual checkpoint.
