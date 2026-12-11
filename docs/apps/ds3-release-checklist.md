# UC-115 · DS3 versioned app release checklist

**Source version alignment staged — runtime qualification NOT RUN.**
Release owners approve an isolated host test only after the final integration
SHA is accepted. This document does
not authorize an installation, release, signing operation, permission change,
real filesystem mutation or service action. All proposed test data must be
synthetic; never target an existing user installation or use real credentials.

## Pin the release candidate

Record accepted integration SHA, artifact build environment and version matrix.
Baseline main `6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd` contains:

| App             | Baseline manifest / element          | Candidate                                                    |
| --------------- | ------------------------------------ | ------------------------------------------------------------ |
| Files           | 0.4.0 / `usecloud-files-v0-4-0`      | 0.6.0 / `usecloud-files-v0-6-0` (avoid #100 0.5.0 collision) |
| Backup          | 0.15.0 / `usecloud-backup-v0-15-0`   | 0.16.0 / `usecloud-backup-v0-16-0`                           |
| Containers      | 0.2.0 / `usecloud-containers-v0-2-0` | 0.3.0 / `usecloud-containers-v0-3-0`                         |
| Hello reference | 0.1.0 / `usecloud-hello-v0-1-0`      | 0.2.0 / `usecloud-hello-v0-2-0`                              |

For each supported prior version, record exact manifest/digest, publisher trust,
platform range, host contract, data format and existing grants. Do not assume
baseline is the last supported version. The staged values reserve distinct identities
without certifying or distributing any bytes. If #64/#75/#81/#96/#100/#101 are accepted, first integrate their
behavior/tests and recalculate the accepted version inventory.

Shared distributions: theme/ui 0.3.0, app-sdk 0.1.1 (README-only public
distribution revision; runtime HostContext remains v1), manifest 0.2.0
and tooling 0.1.0 unchanged. Lockfile regenerated offline. No new dependency
or platform minimum version, backend API, permission or data-format changes.

The catalog selects the highest available SemVer per app ID from local
packages; no checked-in artifact list exists. Recipe metadata points to these
versioned candidates and does not claim they are installed or signed.

## Artifact gate (offline build/inspect)

- [x] Stage distinct SemVer for every changed distributable, with coherent
      app/package/manifest version, unique version-qualified Custom Element,
      local catalog recipe and artifact path references. Preserve app ID and
      registry identity.
- [ ] Verify final artifact checksums after exact integration. Never overwrite
      existing published bytes or reuse an old registered element name.
- [x] Stage matching candidate `@usecloud/theme`/`@usecloud/ui` versions and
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

## Runtime harness boundary

The existing Files Store upgrade spec is a real, explicit isolated test but
historically expects 0.3.0 → 0.4.0; Backup expects 0.14.0 → 0.15.0 and uses
a development trust/session fixture. Keep those historical cases; adapt a
separate signed DS3 case to the final exact artifact versions and UI labels,
with verified same-publisher local test keys, loopback instance identity and
fresh registry guard. The current Containers install smoke is not an update
test. No old package byte is rewritten. Do not execute live scripts on a real
device or existing server. The Core-only unprivileged Debian fixture package
does not provide the native application lifecycle or the frontend payload.

Initial source base: 3f08e60e6619eb23201fde1ba5365007a9beace8. Final B2/C
integration, canonical CI, unsigned native package pack/inspect with the
repository Go 1.27 toolchain, actual verified clean install/update, and
release-owner review must still pass on the final SHA.

## Staged version-alignment evidence (offline only)

- Node 24.22.3 / npm 11.19.1: offline lock-only regeneration PASS; unchanged
  third-party dependency graph. All four actual manifest schemas, versioned
  compiled entries, declared CSS files and locked workspace dependency versions
  checked by `node scripts/check-release-identities.mjs` after `npm run build`.
  Compared all four parsed manifests with exact main: only metadata.version
  and frontend.element differ. Runtime, permissions, backend, navigation and
  platform range unchanged.
- `npm run build` PASS (shared, all three apps, Core and Hello); Core
  initial JS 146.8/150 KiB gzip, CSS 16.6/40, fonts 73/150.
- Five local npm tarballs packed offline, no signing/publishing. The unchanged
  manifest/tooling tarballs are dependency fixtures only. The repository's
  `node scripts/check-npm-packages.mjs` PASS using existing workspace-local
  npm cache; external standalone Hello consumer installed the tarballs offline,
  compiled with cached compatible Vite 8.4.2 and verified CSS/public package
  contents. Node's default npm cache was not writable, so used permitted local
  cache; no dependency requirement lowered, no force or legacy peer flag.
- Actual standalone Hello manifest-entry Chromium smoke PASS; Core app-host
  module failure/success + local Store recipe desktop fixture 3/3 PASS.
  Changed shell scripts syntax checked only; no invocation of guest scripts.

Local preliminary tarball fingerprints (not final release digests; regenerate
after B2/C merge):

- `usecloud-app-sdk-0.1.1.tgz`: `da4d64c5ea60c619f7d8ea5313842554f58678492c183056966b4f447dcbe1e1`
- `usecloud-manifest-0.2.0.tgz`: `7d43dfb47dd0dabbe1bb9ed19a4badeef9ce640ad92b1f62805605de646feded`
- `usecloud-theme-0.3.0.tgz`: `011c4bb574d5a897c9b71a9f0c152b4d9b32e27c4aee3dd8a5e8de5333e01e79`
- `usecloud-tooling-0.1.0.tgz`: `0e51ea9ce8b1d11c4e26fd15c5f9dd27ae9ab25c883c6eb6222b593605aa5fb3`
- `usecloud-ui-0.3.0.tgz`: `560b99b65e44cd8d6705775f3fa822dc3be731ea9d9a32810096d48dc0732b35`

Native `.usecloud` pack/inspect and signed package update/clean install:
**NOT RUN**. This workspace has no usable Go 1.27 compiler/CLI
(`/usr/bin/go version` reports "Unknown option: version"; expected
`/usr/local/go/bin/go` absent). It is not a systemd guest (PID1 tail);
Lima/QEMU/Restic/psql unavailable. Do not use the unrelated Docker socket.
Minimal subsequent environment: approved dedicated Debian 13 amd64 systemd
guest, isolated PostgreSQL and Docker, Restic 0.20.0, Go 1.27, local verified
test publisher and synthetic data, loopback proxy serving final exact Core UI.
Use repo CLI validate/pack/inspect on privately staged final manifest,
`frontend/dist` and native service binary. Keep prior immutable artifacts
and registry grants; verify old versions load on new host, then clean
installation and explicit signed old→new update with preserved file hashes,
Backup plans/repository and Docker fixture identity. Historical Core APT
fixture runs are not DS3 native app upgrade proof. No package or real system
operation executed in this checkpoint.

## Combined UI/version checkpoint (offline qualification)

Normal merge `320860ffc27a3738e809dcde4cc4c9b4f96fdc4f`: UI parent
`1208179033193c14626ab0608242a23866b2cbf4`, version parent
`834d640847627fe866b52b8e8abafdeee08b4414`. No conflicts; version-only
product delta (registration and catalog identities), not a visual change.
Subsequent fixture corrections derive Backup/Containers selectors from their
actual manifests rather than stale hardcoded tags.

- `npm run build`, `npm run lint`, `node scripts/check-release-identities.mjs`:
  PASS. Files 0.6.0, Backup 0.16.0, Containers 0.3.0, Hello 0.2.0,
  Theme/UI 0.3.0, App SDK 0.1.1; HostContext v1 preserved.
- `cd core/frontend && node scripts/check-bundle-budget.mjs`: PASS,
  JS 146.9/150 KiB gzip, CSS 16.6/40, fonts 73/150.
- Private offline `npm pack --offline --ignore-scripts --workspace @usecloud/<package>`
  for all five shared packages; four SHA256 fingerprints above unchanged,
  updated preliminary UI tarball SHA256:
  `58a058fef66fbf2b0b169858b69bcb61b5d0624ab61b16082b6a932cb0613e31`.
  Not a native archive or final publication digest.
- External `node scripts/check-npm-packages.mjs` with the existing offline
  workspace cache PASS; `HELLO_CHROMIUM=/usr/bin/chromium node examples/hello-app/test/host-smoke.mjs`
  PASS (manifest entry, both themes, host navigation, Shadow portal/focus,
  compact reflow and reconnect).
- Real Chromium production Vite preview, synthetic routes, desktop 1440×900
  and compact 390×844, dark representative cases: Backup refinement,
  Containers workspace, Files actual window, Store/Settings compositions,
  Store recipes and both app-host lifecycle/style tests: 14/14 PASS. Targeted
  manifest-derived selector rerun recorded below. No real backend; preview's
  unmocked proxy requests to absent loopback port 8080 were refused as expected,
  not a native-service validation.

Existing CI: `.github/workflows/files-backend.yml` tests/vets native Files,
builds the service and tests gateway/manifest with that binary. Files manifest
changes match its main-target PR path filter; the native job is gated on public
same-repository PRs (or its designated push branch). `core-backend.yml` has
Go race/vet API/build identity and offline Python fixtures, but its path
filter does not match this DS3-only delta. Neither workflow dispatches for this
checkpoint branch, nor packs/inspects all native .usecloud archives or performs
signed Debian qualification. No workflow was created or triggered manually.
Native packaging and signed clean installation/upgrade remain **NOT RUN**
for the infrastructure reasons above. Requalify final exact candidate after
any further visual changes; no production signing, publish or release.

Final manifest-derived Backup and Containers selectors: targeted ESLint
PASS (zero warnings); same production-preview dark desktop/compact
acceptance rerun 4/4 PASS including actual legacy surface and axe scopes.

### Mobile navigation / Files meter combined delta

Normal merge `5d8cdff7976c3092d176f1df9b769111864cd8b0` of version
checkpoint `ca33706931d6a7b6d95c1382c23abfd1c24a15f3` and B2 UI
`3aade3695329f0c9e76ea2753bd6f97549fe56a2`: no conflicts, manifests,
workspace versions and manifest-derived Backup/Containers fixtures unchanged.

- Build, release identities, changed-path ESLint and Files
  `storage-capacity-refresh.test.tsx` (1/1) PASS. Core budgets JS
  147.4/150 KiB, CSS 16.7/40, fonts 73/150.
- Production Vite preview, Chromium synthetic fixtures: compact top launcher
  at 100% and 200% (keyboard, axe, forced colors, switching/closing), Files
  actual window dark desktop and compact, desktop Dock/header geometry:
  five cases PASS. Files desktop available ratio 0.467995 vs 0.46875 expected.
  Window/Dock gap and Dock lower inset both 12px, header divider 1px.
- The separate compact-200 visual test initially failed during lazy startup
  (disabled Applications button, Loading page, inconsistent sampled bar
  geometry). A diagnostic rerun passed; fixture now awaits the actual enabled
  launcher and font readiness before identical geometry assertions. Final
  focused rerun PASS, including forced colors. This tests the ready shell;
  transient cold-loading geometry has not been certified.

Shared npm packages unchanged from previous qualification; native Go/archives
and real signed Debian clean-install/update still NOT RUN, CI applicability
unchanged. No privileged operations, external publication or signing.

### Shell switcher focus portability

On integrated `4e54833de9e8772cb3b5a47117c94c06cbaf0b4a`, only the
Dock and compact switcher menu content carries the explicit Shell ownership
marker. Existing focus recovery targets the persistent Open Home link if the
focused region disappears at the responsive breakpoint; app-owned portals
are not selected. Native menu interactions are unchanged.

Production-preview Chromium regression PASS (1/1): keyboard focus inside
the open Dock menu at 1440×900, resize to 390×844, then focus inside the open
compact menu and resize back. Each removed menu closes, focus lands on
Open Home, Containers route remains active and the actual Shadow DOM host
identity is preserved. Core build, changed-path lint and budget PASS
(JS 147.4/150 KiB). Native package and signed Debian gates remain NOT RUN.
