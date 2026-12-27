Local Chromium on c1cba0f48e8d1de4548f510a822507b95eb01b8c, dark desktop 1440×900 and compact 390×844. Synthetic administrator, mocked clipboard and API. Run core-update-plan.spec.ts with DIAG_DIR set to an absolute path. Confirmed shows a partial build and a separate successful explicit check. Stale shows failed reads, suppressed cached values and denied clipboard access.

Focus-after-response captures show the same keyboard-focused button after releasing a delayed plan response, before copying. The test checks original DOM identity and at least 95% visibility.
