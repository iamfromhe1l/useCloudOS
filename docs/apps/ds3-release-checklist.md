# UC-115 · DS3 versioned app release checklist

**Plan only — NOT RUN.** Release owners choose exact versions and approve an
isolated host test after design integration is accepted. This document does
not authorize an installation, release, signing operation, permission change,
real filesystem mutation or service action. All proposed test data must be
synthetic; never target an existing user installation or use real credentials.

## Pin the release candidate

Record accepted integration SHA, artifact build environment and version matrix.
Baseline main `6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd` contains:

| App             | Baseline manifest / element          | Candidate                                                                           |
| --------------- | ------------------------------------ | ----------------------------------------------------------------------------------- |
| Files           | 0.4.0 / `usecloud-files-v0-4-0`      | TBD after accepted #100 (0.5.0 candidate) and integration; avoid version collisions |
| Backup          | 0.15.0 / `usecloud-backup-v0-15-0`   | TBD                                                                                 |
| Containers      | 0.2.0 / `usecloud-containers-v0-2-0` | TBD                                                                                 |
| Hello reference | 0.1.0 / `usecloud-hello-v0-1-0`      | TBD if repackaged for distribution                                                  |

For each supported prior version, record exact manifest/digest, publisher trust,
platform range, host contract, data format and existing grants. Do not assume
baseline is the last supported version or choose a version as part of a design
checkpoint. If #64/#75/#81/#96/#100/#101 are accepted, first integrate their
behavior/tests and recalculate the accepted version inventory.

## Artifact gate (offline build/inspect)

- [ ] Choose distinct SemVer for every changed distributable, with coherent
      app/package/manifest version, unique version-qualified Custom Element, catalog
      artifact paths and checksums. Never overwrite existing published bytes or reuse
      an old registered element name. Preserve app ID and registry identity.
- [ ] Select matching released `@usecloud/theme`/`@usecloud/ui` versions and
      workspace/lockfile dependencies; do not invent a second shared theme. Keep
      `HostContext` v1, manifest frontend entry/style declarations, independent
      bundling, Shadow DOM and portal ownership. Change minimum Core version only
      if a demonstrated incompatibility is approved and documented.
- [ ] Build and validate the complete artifact with existing tooling. Check entry,
      CSS, chunks, assets, backend executable where applicable, manifest and catalog
      agree on the same version. Preserve existing backend, permission declarations
      and data formats for this visual change. Review packaged file inventory and
      reproducibility, record hashes, and inspect package rather than guessing trust.
- [ ] Independently build the Hello external npm-tarball consumer and run its
      manifest-entry fixture smoke; app CSS inherits host roles with no private Core
      imports, additional theme runtime or competing portal implementation. Use a
      separately versioned immutable old app bundle on the new host for compatibility.
- [ ] Release-sign only under the approved publisher process by the key custodian;
      no private key in artifacts, logs or evidence. Verify the published public
      fingerprint, signature and explicit trust status; signed is not verified.
      Keep historical artifacts and their version-qualified URLs for supported history.

## Clean install acceptance (future disposable fixture environment only)

| Check                                        | Expected evidence                                                                                                                                                                                                          |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fresh registry / new Core                    | Only built-in Home/Store/Settings; no optional product app preinstalled; current theme/seed preferences work.                                                                                                              |
| Store details                                | Exact selected artifact version/digest and supported compatibility, accurate trust, requested access, cancel leaves registry unchanged.                                                                                    |
| Explicit install of each approved package    | Synthetic isolated fixture only, authorized confirmation; registry version/artifact and launcher agree, app opens expected versioned element, one local root + Shadow styles; no additional grant or default optional app. |
| App route behavior                           | Files: synthetic documents and list/grid/navigation, Backup: confirmed copy vs recovery verification, Containers: fixture list/detail/status. No host-side action outside fixture scope.                                   |
| Close/reopen / appearance                    | Core owns chrome; app owns content; no leaked portal/focus or stale root; two seed/mode combinations, desktop/compact and keyboard.                                                                                        |
| Denied/unavailable case                      | Denied or unavailable stays explicit, no false success or permission substitution; app failure leaves Core healthy.                                                                                                        |
| Default uninstall (if separately authorized) | Only the test package; fixture data retained; no real data purge; registry/launcher reflect actual state.                                                                                                                  |

Record exact candidate SHA, artifact digest, isolated fixture identity, screenshots,
registry state and applicable existing CI. Do not call fixture browser mocks an
actual installation test. Use the existing accepted runtime workflow only when
host operations are separately authorized.

## Existing supported installation update (future disposable fixture only)

For each owner-approved source→candidate pair:

1. Start from the exact supported historical package with synthetic data and
   recorded grants. Capture known fixture identity, content hashes/counts and
   application configuration before update (do not record private credentials).
2. Open the historical module in the new Core. Verify its old registered element
   still loads, inherits the new host role values and maintains behavior without
   injecting DS3 CSS into its immutable Shadow DOM. Old compiled UI may remain
   visually older until a normal package update.
3. Inspect the candidate and compare artifact/version, trust, declared permissions,
   compatibility and data format. Explicit update consent must use the currently
   valid registry snapshot and current requested access. Decline on unexplained
   grants, incompatible data format or changed publisher trust. No silent upgrade.
4. After an authorized update in the disposable fixture, verify new version in
   registry and catalog, health/state, new version-qualified element registration
   (old element may remain registered in a browser), browser refresh and reopen,
   actual app behavior and preserved fixture data/configuration/grants. Reconfirm
   only explicitly permitted actions and settings; no use of real storage or Docker.
5. Separately test an approved failure fixture: failed stage/health/update does
   not present a new successful version or lose prior data; inspect confirmed
   registry state and expected recovery. Do not promise automatic database or
   data rollback, crash recovery, or arbitrary downgrades. Preserve prior artifact
   and report any recovery path needed under its accepted contract.

Use existing backend-owned functional tests and approved isolated runtime gates;
no changes to permissions, endpoints, CI workflows or version/catalog paths in
this checklist. Full accepted integrated-head CI, actual install and update,
physical-device/NAS testing and final owner/C visual sign-off remain release
blockers until real evidence exists.

## Preparatory compatibility evidence — 2026-12-11

Accepted host `5cfc7af38c2252761e18a1bea8e3a8421ad329bb`. The baseline
manifest, package versions and version-qualified elements above agree with
the source. Official manifest entries are `frontend/index.js` plus
`frontend/style.css`, hostVersion 1 and minVersion 0.1.0. The source
packaging paths are `artifacts/files-0.4.0.usecloud`,
`artifacts/backup-0.15.0.usecloud`, and
`artifacts/containers-0.2.0.usecloud`. Catalog selection is highest strict
SemVer per app ID (not a checked-in inventory of released artifacts).

| Source → proposed candidate                           | Preparatory old-frontend/new-host evidence                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Files 0.4.0 → #100 0.5.0 candidate (not yet accepted) | PASS: baseline build, fixture route and close/reopen                                       |
| Backup 0.15.0 → TBD                                   | PASS: baseline build, fixture route and close/reopen                                       |
| Containers 0.2.0 → TBD                                | Prior synthetic old-app/new-host compatibility smoke reported PASS; not rerun in this gate |

Files and Backup frontends were independently built against baseline
`6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd` dependencies; 180 tracked
source files were byte-checked against that SHA. Their unmodified compiled
bundles were served from their version-qualified paths to the accepted host
in Chromium 156.0.8078.79, desktop 1440 × 900, using the existing Files and
Core fixture helpers and a synthetic Backup plan. Both (2/2) opened the
expected registered element with a Shadow root, showed synthetic content,
inherited `--uc-primary` equal to the host root, and unmounted/remounted on
close/reopen. The first scratch-host launch lacked copied nested workspace
dependencies; after using the already installed matching dependencies, both
cases passed. No new dependencies or host operations.

**NOT RUN:** historic signed package-byte/digest verification, actual catalog
contents, clean install, existing-install update, data/grant preservation
through an update, physical device and final integrated release CI.
There are no published historical package bytes or authorized disposable
systemd installation/upgrade operations in this gate. A source-rebuilt old
frontend fixture is not proof of an actual installed historical artifact.
