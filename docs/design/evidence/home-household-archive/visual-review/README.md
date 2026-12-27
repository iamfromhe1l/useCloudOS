# Archive guide design review

Paired captures from Chromium 158.0.8127.0 on Dot cloud, reduced motion, English, synthetic API fixtures, real Files frontend. No external accounts or data.

- [Before](before) uses the Home sources and browser spec from `4be0038dfb9dc67ddca40c527c4612c498a9e1e8` in the same workspace. Four upload journeys passed.
- [After](after) uses `ab1b3504e78784062afa7b5d81a639f47a8e0ce8`. All 18 cases in home-household-archive, home-files-first-session and home-composition passed, including keyboard, held registry checks, permission loss, offline, axe on the guide, and doubled root text. The latter checks text scaling, not native browser zoom.

Compare desktop 1440 × 900 and compact 390 × 844 in dark and light. Guide screenshots follow keyboard focus and can differ in scroll position. The foreground guide replaces the duplicate shortcut and instructions with three steps. Privacy and copy limits remain visible. The temporary inbox is optional. Checking captures show the disabled link, and folder captures show Files after the synthetic upload.

These are review artifacts, not strict baselines or independent design approval.
