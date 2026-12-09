# CI

Portable checks run on GitHub Actions hosted runners. Lima-specific runtime
validation stays local (see `lima.md`).

## Core Containers frontend

`.github/workflows/core-containers-frontend.yml` runs the synthetic browser
regression for the Containers app inside the Core shell:

- `core/frontend/tests/containers-discovery.spec.ts`
- `core/frontend/tests/containers-navigation.spec.ts`

Both specs mock every `/api/apps/containers/*` response and serve the app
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
4. Playwright Chromium (`--with-deps`), then the two specs through
   `npm run visual:test -w @usecloud/core-frontend`.

The Core frontend itself runs as the Playwright `webServer` (Vite dev), so no
production Core build is part of this workflow.

### Artifacts

The Playwright HTML report and failure diffs/traces are uploaded as one
artifact with 7-day retention. CI never updates snapshot thresholds or
committed baselines.

### Known baseline drift

The four "containers discovery no matches" screenshot cases (compact and
desktop viewports, dark and light) were reported to show pre-existing pixel drift on Windows against the
committed baselines, reproduced on unmodified code in a separate checkout.
The result on the Linux runner remains unverified. Investigate failures and do not update
baselines from CI.