# Store · image evidence

Chromium 156.0.8078.79, production Vite preview, UTC, reduced motion. Synthetic
administrator and local route fixtures only. No scanner or registry was used.
These are review captures, not replacement visual baselines.

Before is the unchanged frontend at
`629450a416dfd8ddeb34c2a67403787b41e8aa13`. After uses the source and tests
in this checkpoint. The SHA-256 of the Git binary patch for those ten files,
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
  historical status, incomplete coverage and the 100000 package upper bound.
  Dates shows the expanded breakdown. Full release and manifest identifiers
  remain in the existing Technical details disclosure.
- root320 uses 320 × 844 and 200% document font size. zoom320 uses a fresh
  Chromium profile with 200% default zoom set in browser settings, producing
  160 CSS px at 320 physical px. Forced shows keyboard focus with system
  colors enabled. The matching dark and light system palettes passed axe
  serious/critical checks. A separate mixed-palette probe (light app,
  dark forced OS) produced axe contrast warnings despite white text rendered
  on black. That combination is not counted as an automated pass.
