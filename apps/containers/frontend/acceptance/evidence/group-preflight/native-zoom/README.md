# Group requirements at 200% zoom

Chromium 156.0.8078.79, 390 × 844 viewport, native zoom 200%, measured 195 × 422 CSS pixels at DPR 2. Synthetic shell → Containers → Compose preview → local pinned v3.4.2 candidate → Preview → scroll Database credential into view. No Engine or installation.

| Build                                          | Dark                      | Light                      |
| ---------------------------------------------- | ------------------------- | -------------------------- |
| Main 94641e394ad8d830903768e776d819ffad90e033  | [Before](before-dark.png) | [Before](before-light.png) |
| Fixed d5065288fb97b014195206e7116e1ab7ab4c7eff | [After](after-dark.png)   | [After](after-light.png)   |

On main, both words of Database credential fit. Intermediate 40f1df4230e3e0d7759970bdbcdf4fa26db44ac5 split both final letters onto separate lines. The regression test measures word rectangles in requirement headings, labels, descriptions and status chips. It fails on that intermediate build and passes after the narrow layout fix. Vertical scrolling remains necessary.

## SHA-256
