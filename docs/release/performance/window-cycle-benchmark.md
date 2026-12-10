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

## Historical Windows environment

| Environment item                  | Observed value                                                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| OS                                | Microsoft Windows 11 Pro (win32, Windows_NT), kernel 10.0.26200, x64                                                |
| Tooling                           | Node v26.14.0, npm 11.21.3; project-locked Playwright dependencies                                                  |
| Browser                           | Chromium 156.0.8078.4, headless (`chromium.launchServer` + `connect`)                                               |
| CPU / memory                      | 12 available parallelism, 34205921280 bytes total; free memory at start: 5157441536 / 5656530944 / 4926754816 bytes |
| Viewport                          | 1440 × 900, dark, reduced motion; en-US, UTC; service workers blocked                                               |
| User-supplied revision label      | `dc742f953a2c0f334abebf84bca58d2d129203e5` (reported origin/main at run time)                                       |
| Harness / fixture / build SHA-256 | harness `b967fabc…`, fixture router `133123d1…`, build manifest `18f022f3…` (full values in each raw record)        |

This run was performed natively on Windows, not on the Linux environment used
for the #56 baseline. The two baselines are therefore not directly comparable
as hardware profiles; the tables below report only the three Windows observations.
The immutable schema-v1 raw records contain a user-supplied
`measuredApplicationRevision` label, the harness/fixture source-file digests
and the Core build manifest digest, not a verified harness checkout SHA or
digests of all measured Core/Files/Backup assets. The historical asset hashes
cannot be reconstructed honestly from these records. The source revision
label is not proof of the built asset revision.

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
final memory sample (called `peak` in schema v1). The 10 000 ms per-cycle bound and 1 200 000 ms suite
budget are declared before the run.

### Memory measurement and its limits

Browser memory is the **process-tree** working-set sum rooted at the launched
Chromium server process. On Windows this is built from
`Get-CimInstance Win32_Process` (`WorkingSetSize` in bytes, `PeakWorkingSetSize`
in KB) via `ParentProcessId`; on Linux it would use `/proc/<pid>/status`
(`VmRSS`/`VmHWM`) and each owned process’s thread children directories (`/proc/<pid>/task/*/children`). **The Windows tree sum
double-counts shared pages and is an upper bound, not exact unique footprint.**
Server memory is the single static-server process working set. These readings
came from the benchmark-owned processes, not the synthetic numbers in the UI.
They exclude the OS, other applications, and do not represent total guest RAM.
At a sample time, the legacy field `treePeakRssMiB` adds each currently
observed process's lifetime high-water mark; these individual maxima need not
have occurred together. Children that exited before sampling are excluded.
The `peak` object is a final sample, not a measured lifetime tree peak.
The separate **maximum observed sampled tree RSS** is the maximum RSS sum
over cycle, idle and final samples; Linux /proc readings are sequential,
not atomic, and neither quantity is a continuous or unique-memory peak.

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

| Repetition | Run          | Server RSS first → last (MiB) | Idle tree RSS first → last (MiB) | Idle min (MiB) | Final sum of present-process individual peaks (MiB) |
| ---------- | ------------ | ----------------------------: | -------------------------------: | -------------: | --------------------------------------------------: |
| rep1       | baseline     |                   67.7 → 67.7 |                    284.2 → 282.7 |          281.6 |                                               326.3 |
| rep1       | window-cycle |                   68.0 → 68.0 |                    303.1 → 301.3 |          300.8 |                                               363.6 |
| rep2       | baseline     |                   67.7 → 67.8 |                    277.8 → 277.3 |          276.3 |                                               322.1 |
| rep2       | window-cycle |                   68.1 → 68.2 |                    295.1 → 295.0 |          294.4 |                                               357.5 |
| rep3       | baseline     |                   65.9 → 65.9 |                    280.9 → 280.0 |          279.9 |                                               323.2 |
| rep3       | window-cycle |                   65.8 → 66.0 |                    298.3 → 297.5 |          297.0 |                                               360.4 |

| Repetition | Run          | Maximum observed sampled tree RSS (MiB) | First five → last five mean total (ms) |
| ---------- | ------------ | --------------------------------------: | -------------------------------------: |
| rep1       | baseline     |                                   322.0 |                          142.7 → 124.3 |
| rep1       | window-cycle |                                   359.0 |                          223.6 → 149.7 |
| rep2       | baseline     |                                   318.5 |                          148.1 → 121.3 |
| rep2       | window-cycle |                                   353.0 |                          198.0 → 148.6 |
| rep3       | baseline     |                                   319.6 |                          148.0 → 121.8 |
| rep3       | window-cycle |                                   356.7 |                          205.9 → 144.1 |

Both columns above are recomputed from the preserved schema-v1 raw samples.
Request accounting was identical in all three repetitions: 32 static, 76
fixture, 21 app-asset requests, 0 unexpected.

## Observations and uncertainty

- Across repetitions, baseline mean total was 127.8–128.7 ms and window-cycle
  159.4–165.5 ms. These run means do not establish within-run growth.
  First-five to last-five mean total timing decreased in every run (table
  above), but that is a descriptive comparison of mixed surfaces and warm-up
  conditions, not a causal cache result or a statistically established trend.
- Reported cycle-sampled browser RSS sums increased from first to last in all
  repetitions: +33.0 to +37.6 MiB baseline and +63.8 to +65.0 MiB window-cycle.
  The workload differs (one surface vs three), and these sums include shared
  pages; no memory-reclamation mechanism or cache allocation is measured.
- Idle sampled tree RSS was lower than the final cycle reading and varied
  by only a few MiB over the observed idle interval. This does not establish
  that memory was freed by a particular mechanism, nor that leaks are absent.
- Server RSS readings were around 66–68 MiB. Background load and starting
  free memory differed across repetitions.

## Interpretation limits

This is **not** a leak claim and **not** a real-NAS or production result. The
in-cycle increase and lower idle samples are observations under synthetic
fixtures; they do not establish cause, reclamation, or the absence of leaks. The Windows process-tree sum double-counts shared
pages (upper bound). No hardware profile was configured or changed; CPU and
memory were not reconfigured. This cannot establish minimum hardware, native
Debian/Core resource use, end-to-end backend latency, real application startup,
database/daemon RSS, physical device behavior, energy use, ARM64 performance,
or release readiness. Background load and browser process reuse may affect the
results. Do not infer overall platform RAM from these process readings. The
#56 Linux baseline and this Windows observation are separate measurements on
different hosts and are not a controlled comparison.

## Separate Cloud Linux validation (schema v2)

These are synthetic harness-validation runs on Debian 13 x64 in Cloud, not
additional Windows repetitions or hardware comparisons. Built Core, Files and
Backup from the clean merged checkout `3b3f6e670adfe0db7e49924ea2dc8535dbec579c`;
source label `ea29fe7557a355872ba4d156b25ec8d655441d8a`. Both runs recorded
identical built asset tree digests in their raw JSON. Chromium 156.0.8078.79
(local installed executable), Node v24.22.3, npm 11.19.1, four available
parallel CPUs, cgroup CPU quota 400000/100000 and memory limit 17179869184
bytes. These are observed limits, not a configured hardware profile.

| Raw record                                                | Harness checkout | Successful cycles | Idle samples | Unexpected requests | Mean total: baseline / window-cycle (ms) |
| --------------------------------------------------------- | ---------------- | ----------------: | -----------: | ------------------: | ---------------------------------------: |
| [Smoke](2026-12-10-window-cycle-cloud-linux-smoke.json)   | `8c6d98a`        |             40/40 |           24 |                   0 |                            191.7 / 311.1 |
| [Repeat](2026-12-10-window-cycle-cloud-linux-repeat.json) | `2eee978`        |             40/40 |           24 |                   0 |                            225.6 / 270.3 |

Both recorded complete and successful runs. **Only one browser process was
observed in every sample**, including after traversing the children of all
threads. The observed sampled RSS maximums (131.77/133.05 MiB and
131.85/132.77 MiB respectively) therefore describe the sampled root only,
not a verified complete Chromium process tree. No memory comparison with
Windows is justified, and these timings do not establish a hardware trend.

A deliberately invalid Chromium executable produced an [incomplete startup
record](2026-12-10-window-cycle-startup-failure.json) with nonzero test exit,
`complete: false`, `successful: false`, failure stage
`launch-browser-server`, and no collected cycles. The subsequent successful
run on the same loopback port independently exercised ordinary static-server
cleanup after partial startup. Neither this failure record nor the two Cloud
records replace the preserved Windows raw files.

## Reproduce (schema v2 harness)

Do not run against a real server. Use a clean checkout of the intended source
revision, locked dependencies and a supported Chromium already available.
From repository root, build all three surfaces and shared packages:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build:shared
npm run build -w @usecloud/core-frontend
npm run build -w @usecloud/files
npm run build -w @usecloud/backup
```

The fixture router requires the Files and Backup manifests and built
`frontend/dist/` directories, not just Core's dist. Use a fresh output path
per repetition; the harness refuses to overwrite an existing file.
The following is an example for a local POSIX shell from the repository root
(adapt environment variable syntax for Windows cmd/PowerShell):

```sh
export USECLOUD_WINDOW_CYCLE_OUTPUT=/absolute/path/window-cycle-new-rep.json
export USECLOUD_WINDOW_CYCLE_REVISION="$(git rev-parse HEAD)"
export USECLOUD_WINDOW_CYCLE_NPM_VERSION="$(npm --version)"
npm run visual:test -w @usecloud/core-frontend -- --config playwright.window-cycle.config.ts
```

`USECLOUD_WINDOW_CYCLE_REVISION` is a user-supplied source revision **label**;
the harness separately records the checked-out Git HEAD and hashes of harness
sources, fixture manifests, and the exact built Core, Files and Backup asset
trees (sorted relative file paths and per-file SHA-256 serialized as JSON).
Asset bytes are measured, but their source-commit provenance still relies on
the documented clean build; a revision label is not proof of those bytes'
source. Use the pinned Chromium by default; `USECLOUD_CHROMIUM` optionally
selects an installed browser and its actual version is recorded.

The [isolated config](../../../core/frontend/playwright.window-cycle.config.ts)
uses one worker, no retries, and no production server; the benchmark spawns a
loopback static server. It runs opt-in only, not automatically in CI.
The dedicated runtime checks can be run without the benchmark output setting:

```sh
npm run visual:test -w @usecloud/core-frontend -- --config playwright.window-cycle.config.ts --grep 'benchmark runtime'
```

Schema v2 separates `complete` (all scheduled rows, idle and final samples
collected) from `successful` (also all row statuses success, no unexpected
requests or recorded startup/cleanup failure). Stage labels record failures
without raw URLs or exception messages. Cleanup registers each resource at
acquisition and closes all acquired resources in reverse order, including on
partially failed startup. `finalSample`, `sumPresentProcessPeaksMiB` and
`maximumObservedSampledTreeRssMiB` use the corrected definitions above.
Unsupported/missing process readings and cgroup metadata remain missing, not
substituted with a different metric. The preserved Windows schema-v1 files
are not modified by these changes.
