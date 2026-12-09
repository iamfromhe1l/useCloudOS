# CI

Portable checks run on GitHub Actions hosted runners. Lima-specific runtime
validation stays local (see `lima.md`).

## Core Containers frontend

`.github/workflows/core-containers-frontend.yml` runs the synthetic browser
regression for the Containers app inside the Core shell:

- `core/frontend/tests/containers-discovery.spec.ts`
- `core/frontend/tests/containers-navigation.spec.ts`
- Containers list/light-theme cases in `visual.spec.ts` and the Containers long-value case in `overflow.spec.ts`

These specs mock every `/api/apps/containers/*` response and serve the app
bundle from `apps/containers/frontend/dist`, so the job needs no Docker
daemon, no backend service and no secrets.

### Trust model

- Public repository only; push runs only on `main`, pull requests only from
  the same repository.
- `permissions: contents: read`; no secrets, no privileged jobs, no
  `workflow_dispatch`; superseded runs are cancelled via `concurrency`.
- Actions are pinned to commit SHAs.

### Build order

1. `npm ci --ignore-scripts` — locked dependency tree, no lifecycle scripts.
2. `npm run build:shared` — workspace packages resolve through `dist`.
3. `npm run build -w @usecloud/containers` — the test helper serves the app
   bundle from `dist`, so this build is required before the browser run.
4. Playwright Chromium (`--with-deps`), then the scoped specs through
   `npm run visual:test -w @usecloud/core-frontend`.

The Core frontend itself runs as the Playwright `webServer` (Vite dev), so no
production Core build is part of this workflow.

### Artifacts

The Playwright HTML report and failure diffs/traces are uploaded as one
artifact with 7-day retention. CI never updates snapshot thresholds or
committed baselines.

### Reproducible visual reference

The canonical runner is `ubuntu-24.04` with the locked Playwright package and
its installed Chromium/Headless Shell revision. System Chromium on another
distribution is useful for functional diagnostics, but is **not** equivalent
to the canonical screenshot renderer. Device emulation fixes viewport and DPR,
locale, time zone, motion, and fixture clock; the emulated user-agent is not
evidence of the actual browser binary or host OS.

Web fonts are the lockfile-resolved local Roboto Flex and JetBrains Mono WOFF2
assets, not system or remote fonts. The Containers suite waits for the fonts,
asserts loaded canonical faces, and checks the actual rendered shell and app
Shadow DOM fonts using Chromium CDP. The CI step summary records OS, Node/npm,
Playwright browser revision and the Latin asset SHA-256 values. The test report
includes an actual browser-version/font/DPR attachment. The focused no-matches
capture asserts that typing retains focus after the shell URL catches up; it
does not blur or hide the focus outline for the picture.

For an intentional UI change or platform-specific drift, inspect every
expected/actual/diff triplet at the exact CI head and verify the expected
images match the checked-in references. Preserve unrelated accepted images.
Only after visual approval, replace the corresponding reference with the
reviewed canonical Linux output, record its source run/head, and rerun the
unchanged strict tests. Do not silently regenerate screenshots, update
thresholds, or use locally captured screenshots from a different browser/OS
as canonical references. If artifacts are unavailable, leave the baselines
unchanged and report the exact run and artifact required.
