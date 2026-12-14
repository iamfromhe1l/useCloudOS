# First reproducible frontend performance baseline

**Scope:** two separately recorded unprivileged, local synthetic-HTTP production-frontend runs on
an existing disposable Linux environment. This is an initial implementation
of part of the [thesis measurement protocol](../evidence.md#low-resource-measurement-protocol-proposed-not-measured),
not qualification of the proposed 2-vCPU/4-GiB profile or a native Debian
installation.

> **Follow-up (UC-082):** a separate Windows-native window open/close cycle
> benchmark (three repetitions, Home/Store baseline vs Store/Files/Backup
> window cycles) is documented in
> [window-cycle-benchmark.md](window-cycle-benchmark.md). It is a different
> host and measurement, not a comparison or replacement of the Linux baseline
> below, and makes no leak or real-NAS claim.

## Original run v1 (2026-12-09 UTC)

Raw data: [2026-12-09-cloud-frontend.json](2026-12-09-cloud-frontend.json).
The run completed in 2.8 minutes, with 80 measured task attempts and 12 idle
observations. The benchmark reported zero requests reaching its lower-priority fallback guard.
Because the shared API fixture route also returned 404 for unlisted API paths,
this original counter does not establish zero unexpected API requests. The raw
v1 data is preserved unchanged. See the independently recorded v2 run below.

| Environment item                           | Observed value                                                                                            |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| OS                                         | Debian GNU/Linux 13 (trixie), x86_64, kernel 6.18.64                                                      |
| Effective CPU                              | cgroup v2: 400000 / 100000 microseconds = 4 CPUs of quota; Node reported 4 available parallelism          |
| Effective memory                           | cgroup v2 memory.max = 17179869184 bytes (16 GiB)                                                         |
| Host-visible memory (not the cgroup limit) | MemTotal 18440076 kB, MemAvailable 17072760 kB at benchmark start, SwapTotal 0 kB                         |
| Browser                                    | Chromium 156.0.8078.79, headless                                                                          |
| Tooling                                    | Node v24.22.3, npm 11.19.1; project locked Playwright dependencies                                        |
| Viewport                                   | 1440 × 900, dark, reduced motion; en-US, UTC                                                              |
| Build                                      | 144.2 KiB initial JS gzip, 12.2 KiB initial CSS gzip, 73.0 KiB locale fonts; existing bundle budgets PASS |

Neither proposed comparison profile was configured. This result is useful as an
observed **4-CPU quota / 16-GiB-limit frontend reference**, not a low-resource
comparison or a claim about physical CPU cores.

| Task       | Attempts | Success | Failures | Timeouts | Successful median (ms) | Successful p95 (ms) |
| ---------- | -------: | ------: | -------: | -------: | ---------------------: | ------------------: |
| Home cold  |       20 |      20 |        0 |        0 |                1043.90 |             1103.60 |
| Store cold |       20 |      20 |        0 |        0 |                1026.85 |             1093.20 |
| Home warm  |       20 |      20 |        0 |        0 |                 161.40 |              220.40 |
| Store warm |       20 |      20 |        0 |        0 |                 170.05 |              261.40 |

The median is the middle value (or mean of the two middle values); p95 is the
nearest-rank observation at ceil(0.95 × successful sample count). These statistics
are conditional on successful attempts. All 80 rows, including statuses and
elapsed milliseconds, are preserved; none were dropped or retried.

| Main Chromium process memory                                            | Observed MiB |
| ----------------------------------------------------------------------- | -----------: |
| Idle RSS median (12 observations)                                       |       133.96 |
| Idle RSS maximum                                                        |       134.58 |
| Main process peak RSS (VmHWM over process lifetime, before termination) |       139.58 |

The source memory values are KiB from Linux /proc converted to MiB by division by 1024. The idle-sample maximum (134.58 MiB) and lifetime high-water mark (139.58 MiB) are separate metrics, not conflicting results. These readings came from the benchmark-owned Chromium process, not the
synthetic numbers displayed in the Home UI. They exclude subprocesses and do
not represent total browser or guest RAM. Core/database/daemon/app RSS, CPU
usage over time, physical disk latency and browser child memory are unmeasured.

## Revised run v2 (2026-12-09 UTC)

[Raw v2 record](2026-12-09-cloud-frontend-v2.json), recorded from 18:27:07 to
18:29:53 UTC. The environment remained Debian 13, x86_64, kernel 6.18.64,
Chromium 156.0.8078.79, Node v24.22.3, npm 11.19.1 and the same 4-CPU quota /
16-GiB limit. MemAvailable at start was 17050988 kB. The same application
revision and viewport were used; the router and harness changed as described
below. The completed 2.8-minute run recorded 613 static requests and 260
fixture requests, with zero other intercepted page requests. No live Core API
or external service was contacted by the benchmark.

| Task       | Planned attempts | Success | Failure | Timeout | Skipped prerequisite | Successful median (ms) | Successful p95 (ms) |
| ---------- | ---------------: | ------: | ------: | ------: | -------------------: | ---------------------: | ------------------: |
| Home cold  |               20 |      20 |       0 |       0 |                    0 |                1034.50 |             1075.40 |
| Store cold |               20 |      20 |       0 |       0 |                    0 |                 806.40 |             1072.20 |
| Home warm  |               20 |      20 |       0 |       0 |                    0 |                 153.50 |              170.90 |
| Store warm |               20 |      20 |       0 |       0 |                    0 |                 162.00 |              198.60 |

| Main Chromium process memory | Observed MiB |
| ---------------------------- | -----------: |
| Idle RSS median (12 samples) |       134.10 |
| Idle RSS maximum             |       134.68 |
| Lifetime peak RSS (VmHWM)    |       139.86 |

The v2 result is a separate measurement, not a replacement or a direct claim
of improvement over v1. Different routing implementation and uncontrolled
background conditions can affect timings. No hardware profile was changed.
All values above were recomputed from the raw records before publication.

## Method common to both runs

The measured application revision is
[`50d981bbfe8b4b11863d5a588c8f7811929abd35`](https://github.com/iamfromhe1l/useCloudOS/commit/50d981bbfe8b4b11863d5a588c8f7811929abd35).
The production Vite build serves static assets on loopback. Existing browser
fixtures provide a synthetic session, Core resource and system readings; the
benchmark overrides the registry to contain only system destinations and
supplies two catalog entries from checked-in application manifests. No app
services, actual Core backend, database, Docker or installation are running
as part of this experiment. In v1 the shared fixture helper answered unknown API requests with 404, which
were not counted by the lower-priority guard; v2 uses one explicit local
fixture/static router and counts all other intercepted page requests.

The same Chromium process is retained while each cold navigation uses a new
browser context. Each warm navigation uses the same context and a Dock link:
Home → Store or Store → Home. The clock is Node's monotonic performance timer,
starting immediately before the navigation/click and ending when the named
visible fixture data appears. Home readiness requires the fixture hostname and
logical-core count in System widgets; Store readiness requires both catalog
cards. The timer includes local fixture response and browser automation overhead.
Routing disables the HTTP cache, so warm means in-app navigation in an existing
context, not a measured HTTP-cache hit or a hardware cache state. Context creation,
fixture setup and manual think time are excluded. The 10,000 ms limit is declared
before the run; recorded elapsed times include any small timeout overrun.

The loop uses 20 attempts for each of four tasks, with two fresh contexts per
iteration. It retains each status and latency. After the timing loop, a fresh
Home context waits 60 seconds after the visible ready state, then the benchmark
reads the owned browser process's RSS every five seconds, 12 observations in
all (55 seconds from first to last). It also records the process's VmHWM
(high-water RSS) before shutting down. No memory from other processes is read
or summed. This measures the main Chromium process only, not its renderer,
GPU, utility subprocesses or total browser footprint.

## Methodology revision v2

The updated harness resides under `tests/benchmarks` with a `.benchmark.ts`
filename: the existing Vitest exclusion and default Playwright test discovery
remain unchanged. The dedicated config alone selects it. A single route
serves only explicit local GET fixture paths and built static paths, counts
fixture and static requests separately, and counts and aborts all other
intercepted page requests. Service workers are blocked in the test context;
this is page-request accounting, not measurement of internal browser traffic.

The per-task bound remains 10 s, with a 1200 s suite budget covering 80
worst-case task timeouts plus the idle observation interval and overhead. A
warm task is recorded as skipped-prerequisite, with null latency, if the
paired cold task did not reach readiness. Failures and timeouts retain their
elapsed time. The exclusive fresh output file is checkpointed between pairs
and idle samples; an incomplete run is not marked complete. Unexpected
requests cause the suite to fail even if the UI reaches a ready state.
Process termination or I/O failure can still leave an incomplete artifact;
never present it as a finished experiment.

The new run records OS, npm, measured application revision, benchmark and
fixture source SHA-256, and built Vite manifest SHA-256 in the raw record.
The original run remains attached to its original harness revision
[`f6cfec9b2b0dfd88979ae727dc900a34fd4ba9be`](https://github.com/iamfromhe1l/useCloudOS/commit/f6cfec9b2b0dfd88979ae727dc900a34fd4ba9be).

## Reproduce on a prepared Linux checkout

Do not run against a real server. These commands assume the locked project
dependencies and Chromium are already present; they don't install anything.

```sh
npm run build:budget -w @usecloud/core-frontend
USECLOUD_CHROMIUM=/usr/bin/chromium \
  USECLOUD_PERFORMANCE_OUTPUT=/tmp/frontend-perf-v2.json \
  USECLOUD_PERFORMANCE_REVISION=50d981bbfe8b4b11863d5a588c8f7811929abd35 \
  USECLOUD_PERFORMANCE_NPM_VERSION="$(npm --version)" \
  npm run visual:test -w @usecloud/core-frontend -- --config playwright.performance.config.ts
```

The [isolated config](../../../core/frontend/playwright.performance.config.ts)
uses one worker, no retries and a loopback static preview, separate from default
browser regression. The [benchmark harness](../../../core/frontend/tests/benchmarks/frontend-preview.benchmark.ts)
and [explicit fixture router](../../../core/frontend/tests/benchmarks/fixtureRouter.ts)
record the measurements in JSON, including the environment and failures. The benchmark
is opt-in and does not run automatically in CI. Use a fresh output path for
each run; the harness refuses to open an existing file. Set the measured
application revision to the actual built source revision, not an unrelated SHA. On a Linux host without the
recorded cgroup files or own process accounting, report the missing metric or
unsupported environment rather than treating a different measurement as equivalent.

## Interpretation limits

This run is not a comparison of two hardware profiles: CPU and memory were not
reconfigured, and neither 2 vCPU/4 GiB nor 4 vCPU/8 GiB was provisioned. It cannot
establish minimum hardware, native Debian Core resource use, end-to-end backend
latency, real application startup, database/daemon RSS, physical device behavior,
energy use, ARM64 performance, or release readiness. Background load and browser
process reuse may affect the results. The protocol's optional app profile and
native backend measurements remain future work. Do not infer overall platform
RAM from the RSS of a single process.
