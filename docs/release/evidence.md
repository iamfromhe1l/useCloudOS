# Thesis and release evidence: accepted baseline

This inventory describes accepted main at
[`2237946abcd0286d9057ed81406da613386f00e5`](https://github.com/iamfromhe1l/useCloudOS/commit/2237946abcd0286d9057ed81406da613386f00e5).
It is an evidence index and demonstration plan, not a release certification.
It separates historical results from proposed repeatable experiments. No new
installation, runtime acceptance, network test or benchmark was performed for
the original inventory; subsequent measurement evidence is linked separately.

## Architecture being demonstrated

```text
Browser: desktop / Store / Settings / application window
                   |
               Core platform / authenticated gateway
                   |
     +-------------+-------------+
     |                           |
 Core platform state      App-owned business logic
 PostgreSQL registry      native service / private socket
 accounts, grants         or OCI runtime (external UI separate)
     |                           |
     +------- separate persistent data -------+
```

Core is a modular monolith, not one service per entity. It owns sessions,
registry, package validation, lifecycle orchestration and the authenticated
browser gateway. Native apps have independent versioned artifacts and optional
systemd-supervised services; Containers, Files and Backup are not bundled
business domains of Core. Trusted embedded modules load when opened; the
browser does not connect directly to native application sockets. External web
applications retain their own interfaces. See [Core](../architecture/core.md),
[applications](../architecture/apps.md), [networking](../architecture/networking.md)
and [data ownership](../architecture/data.md).

This is single-node architecture, not a claim of multi-node availability or
isolation of arbitrary embedded code. Native privileges and deployment
hardening remain explicit limitations in the [security contract](../security/README.md).
The development environment supports native Debian 13 Lima configurations for
amd64 and arm64; documented Intel runtime evidence and historical static/cross
checks are not equivalent to a physical ARM64 release qualification. See the
[development baseline](../ai/usecloudos-project-context.md#current-validation-baseline).

## Accepted milestone evidence

All six linked PRs were confirmed merged, and their merge commits are ancestors
of the pinned baseline. Historical results below are **reported by the cited
PRs and retained evidence**, not newly run tests. The linked Files frontend/backend and OCI frontend Actions
runs were also checked against their exact head commits and reported success.

| Accepted PR                                                               | User-facing result                                                              | Browser/unit evidence                                                                                                                                                                                                                                                                                            | Historical native evidence and limits                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#41](https://github.com/iamfromhe1l/useCloudOS/pull/41), merge `1471eec` | Backup 0.15 offline recovery instruction distinct from separate password export | [Recovery screenshots](../../apps/backup/review/recovery-kit/), reported Core unit tests; real Restic tests separately                                                                                                                                                                                           | On candidate `b4501089`, Debian 13.8/systemd 257/Restic 0.20.0: Store 0.14 → 0.15, retained plans/history, recovered bytes and resumed schedule. The test VM used Store development mode; production signing, physical external media and recovery on a different physical machine were not qualified.          |
| [#42](https://github.com/iamfromhe1l/useCloudOS/pull/42), merge `8abf011` | Files 0.4 drag-and-drop, queue, cancellation, existing data                     | Final `40604bb`: 50 Vitest, 28 Chromium scenarios with test gateway, [frontend run](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47180527889), [backend run](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47180527942), [desktop PNG](../design/evidence/files-drop-upload/desktop-dark.png) | Earlier `4c4c0faa` signed Store 0.3 → 0.4 on Debian 13.8/systemd verified bytes, access and private socket. Full signed upgrade not repeated on final head; ZIP/group operations fixture-only in this cycle.                                                                                                    |
| [#43](https://github.com/iamfromhe1l/useCloudOS/pull/43), merge `299a433` | Catalog search/filter, retained search, focus, stale feedback                   | `84b2ffd`: 18 Vitest, 12 Chromium fixture scenarios; [search](../design/evidence/store-discovery/desktop-dark.png), [refresh error](../design/evidence/store-discovery/refresh-error-compact-light.png)                                                                                                          | No real package installation in this slice.                                                                                                                                                                                                                                                                     |
| [#44](https://github.com/iamfromhe1l/useCloudOS/pull/44), merge `de8f81d` | Application update consent, rollback visibility and history                     | `5c2bd3b`: 21 Vitest, 8 fixture browser runs, [64 PNGs](../design/evidence/application-updates/README.md)                                                                                                                                                                                                        | `bd0ef6b`: signed v1/v2 update and failed health check with rollback on Debian 13.8/systemd/PostgreSQL; checked data, grants and history. Lost response and some error states fixture-only; no crash recovery qualification.                                                                                    |
| [#45](https://github.com/iamfromhe1l/useCloudOS/pull/45), merge `f415857` | Backup plan-scoped Activity and Store progress/history                          | Reported 39 Vitest across UI/Backup/Core; [144 PNGs](../design/evidence/background-operations/README.md) from 36 fixture states in four presentation configurations                                                                                                                                              | Disposable Debian 13.8: signed Backup 0.15 → test 0.16.0-rc.1, restored bytes and trial result retained on Backup restart. Final Core restart not confirmed after console disconnect; earlier server-equivalent build confirmed separately. Real scheduled failure not induced. RC not published.               |
| [#47](https://github.com/iamfromhe1l/useCloudOS/pull/47), merge `2237946` | OCI Store and Settings lifecycle/status, update and removal review              | Final `954c1c5`: 28 Vitest, 20 OCI + 14 adjacent Store Chromium fixture scenarios, [60 PNGs](../design/evidence/oci-store/README.md), [exact frontend CI](https://github.com/iamfromhe1l/useCloudOS/actions/runs/48334814616)                                                                                    | Historical disposable Debian 13 amd64 Engine results on earlier revisions include signed fixture lifecycle, retained data and limited preflight. No new real runtime check at final head; [record with exact runs](../architecture/oci-installation-boundary.md#executed-debian-13-graceful-fixture-lifecycle). |

A screenshot from Chromium with synthetic HTTP responses is actual UI
evidence, not proof that a native operation happened. A real Debian run using
synthetic files or images is an actual runtime experiment on non-user data,
not production acceptance. Unit/race tests, build checks and accessibility
assertions have separate scopes; passing one does not imply the others.

On the inventory date (2026-12-09, UTC), [#48](https://github.com/iamfromhe1l/useCloudOS/pull/48)
(Store UX), [#49](https://github.com/iamfromhe1l/useCloudOS/pull/49)
(Compose preview), [#50](https://github.com/iamfromhe1l/useCloudOS/pull/50)
(Storage overview) and [#51](https://github.com/iamfromhe1l/useCloudOS/pull/51)
(onboarding guide) were open and unmerged. They are **not** accepted features
of this baseline. Recheck merge state before updating this inventory.

## Demonstration sequence

Use an already prepared, isolated test installation or the existing local
browser fixtures. Keep the same pinned revision and disposable sample data.
Do not use production apps, real personal files, live publisher credentials or
external accounts. The demonstration below is proposed; individual historical
evidence is linked above. No package or system changes are required for an
evidence-only presentation using the fixture recordings.

| Scene         | What to show in the supported interface                                                                                                     | Expected observable evidence                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Modular shell | Open Home, Store and Settings; compare a clean registry with a fixture registry containing optional apps                                    | Shell remains independent; optional application icons come from registration                   |
| Discover      | In Store filter All/Installed, enter a sample app name, open details, return with keyboard                                                  | Search retained and focus restored; fixture refresh error has explicit feedback                |
| Files         | Open the installed Files fixture and drag two small synthetic text files into the displayed folder; inspect queue and cancel a pending file | Queue state and no implicit overwrite; browser fixture cannot prove real writes                |
| Backup        | Open a prepared test plan, Activity and Restore; select an existing fixture snapshot, review recovery instruction download                  | Per-plan history, known vs unknown status, separate instruction; no credentials displayed      |
| App updates   | Open an update review, compare versions/access, cancel; in a preconfigured synthetic result show success or rollback and history            | Pending and confirmed outcomes differ; rollback does not promise data migration rollback       |
| OCI           | Open a headless app in Store, then Settings → Apps; inspect status and management actions, open removal review and cancel                   | Headless or failed app has Manage application instead of Open; deletion not preselected        |
| Presentation  | Repeat key views at desktop 1440 × 900 and compact 390 × 844, light/dark and keyboard-only navigation                                       | Geometry, focus and scoped accessibility checks; not certification of all assistive technology |

Fixture test entry points include
[Store discovery](../../core/frontend/tests/store-discovery.spec.ts),
[Files fixture scenarios](../../core/frontend/tests/files.spec.ts),
[Files drop queue](../../apps/files/frontend/e2e/drop-upload.spec.ts),
[Backup restore availability](../../apps/backup/frontend/tests/restore-availability.mjs),
[application updates](../../core/frontend/tests/store-updates.spec.ts),
and [OCI management](../../core/frontend/tests/store-oci-management.spec.ts).
Use the repository's [frontend test workflow](../development/frontend.md)
and [Playwright configuration](../../core/frontend/playwright.config.ts).
The separate [Backup recovery kit](../../core/frontend/tests/backup-recovery-kit.spec.ts)
and [Backup progress](../../core/frontend/tests/backup-progress.spec.ts) specs
are live integration tests, not fixture-only browser tests.
Do not run the live integration suites on an existing server. For runtime
requalification, maintainers should use the separate disposable-stand
acceptance records in [Files](../../apps/files/RELEASE-CHECKLIST.md),
[Backup](../../apps/backup/RELEASE-CHECKLIST.md) and the OCI boundary document;
this presentation does not change their prerequisites.

## Low-resource measurement protocol (proposed, not measured)

A later [first measured frontend reference](performance/README.md) records an
actual local synthetic-HTTP run on the available 4-CPU quota / 16-GiB-limit
cloud environment. The full two-profile/native protocol below remains unmeasured.

The hypothesis is that clean Core remains responsive with constrained resources
and that independent app loading avoids paying all UI costs at initial boot.
Existing [bundle budgets](../design/performance.md#enforced-bundle-budgets) are
150 KiB initial JS, 40 KiB initial CSS, 150 KiB required font subsets and
200 KiB per JS chunk. PR #47 reports 144.1 KiB initial JS, 12.1 KiB CSS and
73.0 KiB fonts at its tested head. Transfer sizes are **not** RAM, CPU, or
latency measurements.

Use a separately prepared Debian test instance with non-production fixtures
and a fixed local browser. Compare the documented 4 vCPU / 8 GiB configuration
with a proposed constrained 2 vCPU / 4 GiB profile. The latter is a test
condition, not a supported minimum. Keep disk type, architecture, kernel,
browser version, app versions, production build, dataset and background
workload fixed across profiles. Test architecture separately, not by pooling
amd64 and arm64 results. No provisioning, system adjustment or measurement
commands are part of this document.

1. Record a clean Core-only profile and a second profile with the same
   prepared optional app set. Use a fresh browser context for cold loads; use
   the same context for warm navigation. Keep display mode and viewport fixed.
2. After the shell is ready and idle for 60 seconds, collect 12 observations
   at 5-second intervals using the test stand's existing read-only metrics.
   Record guest used/available memory, swap and CPU; separate Core, database,
   daemon and optional app memory where accounting is available. Use process
   RSS or PSS consistently and label it; do not sum shared pages as unique RAM.
   Report browser memory separately on its actual host.
3. Measure from local UI navigation/action to a named visible ready state:
   Home rendered, Store catalog visible, Files list visible, Backup plan
   visible. Measure only existing fixture/read-only view transitions and
   record cold and warm samples separately. Keep a monotonic timer, exclude
   manual think time, and record timeouts as failures rather than deleting them.
4. Use 20 attempts per profile and scenario, with a fixed timeout bound chosen
   before testing. Report median and nearest-rank p95 in milliseconds **conditional
   on successful completions**, explicitly giving the successful sample count out
   of 20, failure count, timeout count and timeout bound. Retain unsuccessful runs
   and their elapsed time or censoring bound in the raw record; do not replace
   them with successes or silently exclude them. If none complete, both latency
   statistics are unavailable; compare completion rates alongside latency to
   avoid treating a fast but unreliable profile as an improvement. For memory,
   report median and maximum in MiB, accounting method and sample interval.
   If a metric is unavailable, mark it unavailable.
5. Compare fixed-condition results, not just the fastest run. Note swap,
   saturation, browser/guest separation and sources of noise. Reproduce a
   regression before attributing it to a specific component. Set explicit
   acceptance thresholds only after a baseline is measured and reviewed.

Suggested record (blank intentionally):

| Revision / architecture / profile | Scenario / cold or warm | Attempts / successes / failures / timeouts | Timeout bound ms | Successful median / p95 ms | Idle memory median / max MiB | Notes                            |
| --------------------------------- | ----------------------- | ------------------------------------------ | ---------------- | -------------------------- | ---------------------------- | -------------------------------- |
| Not measured                      | Not measured            | —                                          | —                | —                          | —                            | Record metric scope and versions |

Report each artifact with revision, fixture-vs-native classification,
environment, viewport/theme if applicable, scenario and result. Keep personal
data, private infrastructure identifiers, account details and credentials out
of logs and screenshots; retain only redacted evidence. Record failures and
unverified cases alongside successes. Do not infer an SLA, minimum hardware
requirement, production security posture or release readiness from this protocol.

## Remaining release gaps

- Repeat clean installation and ordinary runtime scenarios on the release
  candidate, including native arm64 where supported.
- Qualify production distribution, ingress, recovery and backup/restore
  separately from this evidence-only milestone.
- Check physical external storage and cross-machine recovery; do not infer
  them from local Restic fixtures.
- Complete OCI registry interoperability, broader architecture/preflight and
  runtime resilience acceptance; historical fixture lifecycle scope is finite.
- Collect the low-resource baseline above and document reproducible results.
- Recheck accepted PRs and exact CI results when the candidate revision changes.

This document is separate from installation instructions and System update
mechanics. It records evidence and how to interpret it, not new platform
features.
