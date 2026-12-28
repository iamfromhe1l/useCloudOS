# Home clean and unknown · local comparison only

Source `744f94e2aaed197b58f65d10fc14eff5cb4a319e`. Original Playwright test `tests/home-friendly-ux.spec.ts:88`, grep `visual.*Home clean and unknown`, two workers. Local config extended the repository config with only an executablePath override to /usr/bin/chromium (156.0.8078.79). Pinned headless shell 156.0.8078.4 download returned HTTP 403. No change to screenshot thresholds. All eight expected PNGs are byte-identical to repository baselines (cmp). Actual and diff are local Playwright outputs, **not approved CI baselines**.

The four setup steps replace the standalone Files prompt. Unknown capacity highlights storage review and moves the existing capacity detail below setup, below the first fold on compact. Local raster differences are also visible on unchanged shell text. Require separate review of hosted artifacts before accepting any snapshot.

| Viewport | Theme | Before                                 | After                              | Difference                     |
| -------- | ----- | -------------------------------------- | ---------------------------------- | ------------------------------ |
| compact  | dark  | [Expected](compact-dark-expected.png)  | [Actual](compact-dark-actual.png)  | [Diff](compact-dark-diff.png)  |
| compact  | light | [Expected](compact-light-expected.png) | [Actual](compact-light-actual.png) | [Diff](compact-light-diff.png) |
| medium   | dark  | [Expected](medium-dark-expected.png)   | [Actual](medium-dark-actual.png)   | [Diff](medium-dark-diff.png)   |
| medium   | light | [Expected](medium-light-expected.png)  | [Actual](medium-light-actual.png)  | [Diff](medium-light-diff.png)  |
| desktop  | dark  | [Expected](desktop-dark-expected.png)  | [Actual](desktop-dark-actual.png)  | [Diff](desktop-dark-diff.png)  |
| desktop  | light | [Expected](desktop-light-expected.png) | [Actual](desktop-light-actual.png) | [Diff](desktop-light-diff.png) |
| large    | dark  | [Expected](large-dark-expected.png)    | [Actual](large-dark-actual.png)    | [Diff](large-dark-diff.png)    |
| large    | light | [Expected](large-light-expected.png)   | [Actual](large-light-actual.png)   | [Diff](large-light-diff.png)   |
