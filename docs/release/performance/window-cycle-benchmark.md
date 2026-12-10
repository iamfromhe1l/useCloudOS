# Window open/close cycle resource benchmark (UC-082 follow-up to #56)

**Scope:** three independently recorded, unprivileged, local synthetic-HTTP
production-frontend runs measuring repeated application-window open/close
cycles against a Home/Store baseline. This is a follow-up measurement to the
[first reproducible frontend baseline](README.md) (#56), not a hardware
qualification, a leak claim, or a real-NAS result. No actual operations, user
data, privileged access, credentials, API/backend or network changes were
performed; every request is served by an in-process fixture router.

Raw synthetic results (preserved unchanged, one file per repetition):

- [rep1](2026-12-10-window-cycle-rep1.json) — recorded 13:01:07 → 13:05:29 UTC
- [rep2](2026-12-10-window-cycle-rep2.json) — recorded 13:07:46 → 13:12:05 UTC
- [rep3](2026-12-10-window-cycle-rep3.json) — recorded 13:13:12 → 13:17:34 UTC

Each repetition completed in about 4.3–4.4 minutes with 40 measured cycles
(20 baseline + 20 window-cycle), 24 idle observations (12 per run), zero
unexpected intercepted requests, and `complete: true`.

## Environment (identical across all three repetitions)

| Environment item                  | Observed value                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| OS                                | Microsoft Windows 11 Pro (win32, Windows_NT), kernel 10.0.26200, x64                                                   |
| Tooling                           | Node v26.14.0, npm 11.21.3; project-locked Playwright dependencies                                                     |
| Browser                           | Chromium 156.0.8078.4, headless (`chromium.launchServer` + `connect`)                                                  |
| CPU / memory                      | 12 available parallelism, 34205921280 bytes total; free memory at start varied per run (5157441536 / 4926754816 bytes) |
| Viewport                          | 1440 × 900, dark, reduced motion; en-US, UTC; service workers blocked                                                  |
| Measured revision                 | `dc742f953a2c0f334abebf84bca58d2d129203e5` (origin/main at run time)                                                   |
| Harness / fixture / build SHA-256 | harness `b967fabc…`, fixture router `133123d1…`, build manifest `18f022f3…` (full values in each raw record)           |

This run was performed natively on Windows, not on the Linux environment used
for the #56 baseline. The two baselines are therefore not directly comparable
as hardware profiles; this document reports the Windows observation only.

## Method

Two runs are executed per invocation, each with a **fresh** static server,
fresh browser server and fresh browser context (isolated memory):

- **baseline** — 20 Store ↔ Home cycles (Dock link opens Store, WindowTitleBar
  Close returns to Home).
- **window-cycle** — 20 cycles round-robin over Store / Files / Backup
  (`i % 3`), with Home as the close anchor. Files and Backup are installable
  apps loaded as Web Components from `/app-assets/<id>/<version>/frontend/index.js`;
  AppHost caches imported modules in a module-level Map, so the custom element
  is removed on unmount but the module stays cached. This is the behavior the
  window-cycle run exercises beyond the baseline.

The benchmark spawns its own Node static server on loopback port 4310 serving
`core/frontend/dist` with SPA fallback, giving a known server PID for separate
server-memory accounting. The fixture router serves a synthetic session, app
registry (Files + Backup), catalog, notifications, system info/resources,
storage filesystems, and Files/Backup API fixtures; it counts static, fixture
and app-asset requests separately and aborts/counts any other intercepted page
request. The clock is Node's monotonic timer, started immediately before the
open/close action and ended when the named visible fixture data appears. Each
cycle samples browser process-tree and server memory; after the timing loop a
60-second idle wait is followed by 12 samples at 5-second intervals, plus a
lifetime peak reading. The 10 000 ms per-cycle bound and 1 200 000 ms suite
budget are declared before the run.

### Memory measurement and its limits

Browser memory is the **process-tree** working-set sum rooted at the launched
Chromium server process. On Windows this is built from
`Get-CimInstance Win32_Process` (`WorkingSetSize` in bytes, `PeakWorkingSetSize`
in KB) via `ParentProcessId`; on Linux it would use `/proc/<pid>/status`
(`VmRSS`/`VmHWM`) and the task children directory. **The Windows tree sum
double-counts shared pages and is an upper bound, not exact unique footprint.**
Server memory is the single static-server process working set. These readings
came from the benchmark-owned processes, not the synthetic numbers in the UI.
They exclude the OS, other applications, and do not represent total guest RAM.

## Results

Timings are means over the 20 successful cycles of each run (all cycles
succeeded; none were dropped or retried). Memory is the browser process-tree
working-set sum in MiB.

| Repetition | Run          | Mean open (ms) | Mean close (ms) | Mean total (ms) | Tree RSS first → last (MiB) | Δ over 20 cycles (MiB) |
| ---------- | ------------ | -------------: | --------------: | --------------: | --------------------------: | ---------------------: |
| rep1       | baseline     |           58.8 |            69.0 |           127.8 |               285.6 → 322.0 |                  +36.3 |
| rep1       | window-cycle |           95.4 |            70.0 |           165.5 |               293.5 → 358.6 |                  +65.0 |
| rep2       | baseline     |           59.8 |            68.9 |           128.7 |               285.5 → 318.5 |                  +33.0 |
| rep2       | window-cycle |           92.2 |            67.3 |           159.4 |               288.2 → 352.4 |                  +64.1 |
| rep3       | baseline     |           59.6 |            68.4 |           128.0 |               282.0 → 319.6 |                  +37.6 |
| rep3       | window-cycle |           91.6 |            68.8 |           160.5 |               290.6 → 354.4 |                  +63.8 |

| Repetition | Run          | Server RSS first → last (MiB) | Idle tree RSS first → last (MiB) | Idle min (MiB) | Lifetime tree peak (MiB) |
| ---------- | ------------ | ----------------------------: | -------------------------------: | -------------: | -----------------------: |
| rep1       | baseline     |                   67.7 → 67.7 |                    284.2 → 282.7 |          281.6 |                    326.3 |
| rep1       | window-cycle |                   68.0 → 68.0 |                    303.1 → 301.3 |          300.8 |                    363.6 |
| rep2       | baseline     |                   67.7 → 67.8 |                    277.8 → 277.3 |          276.3 |                    322.1 |
| rep2       | window-cycle |                   68.1 → 68.2 |                    295.1 → 295.0 |          294.4 |                    357.5 |
| rep3       | baseline     |                   65.9 → 65.9 |                    280.9 → 280.0 |          279.9 |                    323.2 |
| rep3       | window-cycle |                   65.8 → 66.0 |                    298.3 → 297.5 |          297.0 |                    360.4 |

Request accounting was identical in all three repetitions: 32 static, 76
fixture, 21 app-asset requests, 0 unexpected.

## Growth versus noise

- **Cycle-time growth is not present.** Baseline mean total is 127.8 / 128.7 /
  128.0 ms and window-cycle 165.5 / 159.4 / 160.5 ms across repetitions — the
  spread is within a few milliseconds, i.e. noise, not a trend.
- **Memory growth during active cycles is systematic, not noise.** The
  baseline tree rises +33.0 to +37.6 MiB and the window-cycle tree rises +63.8
  to +65.0 MiB over 20 cycles in every repetition. The window-cycle increase is
  consistently about twice the baseline, consistent with the installable-app
  module cache (Files/Backup modules retained in AppHost's module-level Map)
  plus browser caches, rather than random variation.
- **Idle samples show reclamation, not monotonic growth.** After the timing
  loop, idle tree RSS is _lower_ than the final cycle value and stays flat
  across 12 samples (baseline ~277–284 MiB, window-cycle ~295–303 MiB, spread
  within ~2 MiB). This indicates the browser reclaims memory when idle.
- **Server memory is flat** (~66–68 MiB) in every run and repetition.

## Interpretation limits

This is **not** a leak claim and **not** a real-NAS or production result. The
consistent in-cycle increase is observed under synthetic fixtures with a
module-caching app host; the idle reclamation shows the browser frees memory
when not actively cycling. The Windows process-tree sum double-counts shared
pages (upper bound). No hardware profile was configured or changed; CPU and
memory were not reconfigured. This cannot establish minimum hardware, native
Debian/Core resource use, end-to-end backend latency, real application startup,
database/daemon RSS, physical device behavior, energy use, ARM64 performance,
or release readiness. Background load and browser process reuse may affect the
results. Do not infer overall platform RAM from these process readings. The
#56 Linux baseline and this Windows observation are separate measurements on
different hosts and are not a controlled comparison.

## Reproduce

Do not run against a real server. These commands assume the locked project
dependencies and Chromium are already present; they install nothing. Run from
`core/frontend` with a fresh output path per repetition (the harness refuses to
open an existing file).

```cmd
npm run build -w @usecloud/core-frontend
set "USECLOUD_WINDOW_CYCLE_OUTPUT=<abs path>\2026-12-10-window-cycle-repN.json"
set "USECLOUD_WINDOW_CYCLE_REVISION=dc742f953a2c0f334abebf84bca58d2d129203e5"
set "USECLOUD_WINDOW_CYCLE_NPM_VERSION=11.21.3"
npx playwright test --config playwright.window-cycle.config.ts
```

The [isolated config](../../../core/frontend/playwright.window-cycle.config.ts)
uses one worker, no retries, and no `webServer` (the benchmark spawns its own
static server). The [benchmark harness](../../../core/frontend/tests/benchmarks/window-cycle.benchmark.ts),
[fixture router](../../../core/frontend/tests/benchmarks/windowCycleFixtureRouter.ts),
[static server](../../../core/frontend/tests/benchmarks/staticServer.mjs),
[process-memory sampler](../../../core/frontend/tests/benchmarks/processMemory.ts)
and [runtime helpers](../../../core/frontend/tests/benchmarks/benchmarkRuntime.ts)
record the measurements in JSON, including the environment and failures. The
benchmark is opt-in (gated on `USECLOUD_WINDOW_CYCLE_OUTPUT`) and does not run
automatically in CI. Set the measured application revision to the actual built
source revision. On a host where process-tree memory is unsupported, the
sampler reports the limitation rather than substituting a different metric.
