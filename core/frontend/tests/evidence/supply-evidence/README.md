# Store · image evidence

Chromium 156.0.8078.79, production Vite preview, UTC, reduced motion. Synthetic
administrator and local route fixtures only. No scanner or registry was used.
These are review captures, not replacement visual baselines.

## Current contract · 4096 packages

The `4096/` captures use the production build of
`8cb8bb684bce2bd21f8acaf7201a7a09b15aaf47`. Verify separately with
`cd 4096 && sha256sum -c SHA256SUMS`.

Store → Recipes → Explore projects → Paperless-ngx → Check evidence →
Database → View report → All counts and dates. The stale and dates pairs
cover both themes at 1440 × 900, 390 × 844 and 320 × 844 with Chromium
browser zoom set to 200% (160 CSS px). No document font scaling in this set.

- Paperless-ngx v3.6.3, PostgreSQL 18.7, `linux/amd64`
- Revision `53e5bf00b0c128b4b97abf112851c0448d22293c`
- Database manifest `sha256:07315615d76e42127d2030b527f049d8a0af49e64f2b6fe6fcde26f9ce4bf786`
- SHA-256 of `tests/paperless-response.json` · `e6554e0ac4965a82b69df55d03a902027684754956119b408c713a79f4b469b1`
- SHA-256 of `dist/.vite/manifest.json` · `c90da26168d25d2a82cb91c628b3691679ee81f06b8ec0a88d39b0b12e6fe842`

Synthetic response for `paperless/evidence/db` with origin unproven,
SBOM matched, incomplete coverage, 4096 packages and 14 historical matches
(2 critical, 8 high, 7 with known fixes). Database built 2025-03-10T12:00:00Z,
observed 2025-03-21T10:00:00Z. This is browser fixture evidence only.

## Historical series · 48 original PNGs

Before is the unchanged frontend at
`629450a416dfd8ddeb34c2a67403787b41e8aa13`. After uses the pre-fix frontend
published at `f966795ec9db2a5755cb933dcac540c4fad154c0`. The SHA-256 of the Git binary patch for those ten files,
excluding this directory, is
`31205b1753133086f03cdd0dc0231fdb80d3617fb0cb4975d54c9f3c45c2edd3`.
Verify the original PNG bytes here with `sha256sum -c SHA256SUMS`.

- Store → Recipes → Explore projects → Paperless-ngx → Check evidence.
  Before and after show the initial dialog at 1440 × 900 and 390 × 844.
- View report uses one selected image. The available web report has zero
  matches and incomplete coverage. Broker counts are unknown. Denied captures
  show the cleared dialog after 401 or 403. Jellyfin and Syncthing captures
  cover a delayed read and a rejected histogram. Reproduce those cases with
  the `Image report` tests in `store-recipes.spec.ts`.
- Stale and dates use the same Paperless fixture with Database selected,
  historical status, incomplete coverage and a historical 100000-package layout stress
  fixture. The current decoder rejects that fixture. Only the separate
  4096 series above represents the current upper bound.
  Dates shows the expanded breakdown. Full release and manifest identifiers
  remain in the existing Technical details disclosure.
- root320 uses 320 × 844 and 200% document font size. zoom320 uses a fresh
  Chromium profile with 200% default zoom set in browser settings, producing
  160 CSS px at 320 physical px. Forced shows keyboard focus with system
  colors enabled. The matching dark and light system palettes passed axe
  serious/critical checks. A separate mixed-palette probe (light app,
  dark forced OS) produced axe contrast warnings despite white text rendered
  on black. That combination is not counted as an automated pass.
