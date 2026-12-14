# RFC: Managed OCI Service Group Foundation

Status: **synthetic foundation implemented; production admission proposed, not installable**. Review baseline:
`ec15745be39b615e97d63ac4586f599e36121077`. This is a platform lifecycle
contract, not an Immich package, Compose executor, or a networking decision.

## Why this needs a decision before implementation

- `internal/manifest/manifest.go` has one runtime image/port, strict YAML
  fields, and three runtime kinds. `packages/manifest/schema/app-v1.json`
  describes that public contract. The new type must not be interpreted by an
  old parser as an ordinary container or an external app.
- `internal/apppackage/package.go:Inspect` validates the manifest before
  verifying the canonical archive signature. Inspection distinguishes
  unsigned/signed from trusted publisher verification. Group admission needs an
  explicit mandatory verified-publisher check, not the existing conditional
  native/embedded executable trust check in `appmanager.Manager.Install`.
- `appruntime.Systemd` dispatches only `container` to `OCI`; a backend-less
  other runtime can return without starting anything. The OCI adapter assumes
  one name, one label identity, one mount and one container status. Its current
  network choices are none or existing explicitly granted LAN+Internet bridge.
- `appmanager.Manager` persists one application, starts it after registration,
  controls updates and only removes registry/install state after runtime
  cleanup; default uninstall retains the app data directory. `updateReady`
  understands existing states, not partial group observations.
- `docs/architecture/networking.md` defers host-based ingress/TLS/DNS. The
  authenticated native gateway does not provide a general external web origin.
  Compose static planning and catalog recipe metadata do not grant execution.

These are coherent existing contracts. Adding a new accepted manifest type
before admission/dispatch/registry/Store semantics are decided would create
a half-installable package. A parallel in-memory production runtime would
also not validate the real Engine adapter's ownership and lifecycle.

## Proposed signed declaration (illustrative, not valid on current Core)

Use distinct runtime discriminator `managed-oci-group`, nested
`group.schemaVersion: 1` and future reviewed platform compatibility floor.
Retain the outer signed App package and canonical signature format. No
sidecar unsigned input, Compose conversion or extra trust root. Example
**synthetic**, deliberately non-resolvable image refs; digests below are
placeholders, not a distribution artifact:

```yaml
runtime:
  type: managed-oci-group
  group:
    schemaVersion: 1
    frontendService: web
    services:
      - id: database
        image: example.invalid/fixture/database@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
        persistentData: true
      - id: web
        image: example.invalid/fixture/web@sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
        dependsOn: [database]
        internalPort: 8080
        persistentData: true
```

The outer example app ID is `group-fixture`. No top-level frontend URL,
no Native backend, no single-container image/command/port. The group
frontend designation is identity, not an active URL or a routing grant.

Proposed v1 schema:
- 1–8 services, unique canonical lowercase IDs (existing ValidID, maximum
  32 characters for service IDs); bounded dependency lists, references only
  within group; no self edge, duplicate edge, missing target or cycle.
- Each immutable image is a syntactically valid named OCI reference pinned
  to a SHA-256 digest. Existing image-platform preflight reused per service;
  digest syntax is not evidence of publisher approval or cache availability.
  No mutation before complete static validation and preflight.
- Exactly one referenced frontend service; exactly its integer internal
  port (1–65535), no host port. Other services have no published port.
- A Boolean persistentData requests only that service's platform-owned
  directory below the application's DataPath, mounted at /data. Requires
  existing storage.app-data; no user-controlled host path, shared directory,
  secret, bind source, socket, privileged option, arbitrary command or
  environment. Stable service IDs identify data across stop/restart/reinstall;
  changing IDs is a future migration decision, never an implicit rename.
- Strict bounded decoding and closed fields in Go and public JSON Schema,
  including rejection of legacy runtime fields mixed with group fields.
  Old signed v1 single containers (including their existing mutable tags)
  stay unchanged. No global pin requirement change.
- This intentionally narrow fixture does not yet represent Immich's DB mount
  target, generated configuration, credentials or inter-service transport.

## Admission, lifecycle and ownership

Initial implementation boundary: isolated `internal/manifest/groupcandidate`
package with no production imports. Its parser returns a distinct candidate
type, not an installable Manifest. The production manifest parser, public
JSON Schema, package inspection, installer, update and runtime dispatch all
remain unchanged and reject this discriminator. Signature integrity is
exercised separately in an in-memory package test using the existing canonical
digest, signature-message and verification functions. Ordinary package
inspection must reject the candidate even when this signature is valid.
No Store installation, registry mutation or new networking mode.

The current Engine adapter is not compatible with group execution: its
identity, ownership, status and mount contracts are for a single app.
Do not project service IDs into fabricated registry applications, or create
a second runtime merely to simulate group operations. A subsequent reviewed
adapter change can reuse existing injected Engine transport. No test here
demonstrates registry or real mounted-data retention.
For signed test admission, use existing archive-signature primitives with an
ephemeral in-memory test signer/trust fixture; before production admission,
strict manifest/package parsing and both signature and existing publisher
verification must accept the exact group payload. A signature in metadata or
a valid digest alone is insufficient. Revoked/unknown keys must fail closed,
even in an otherwise permissive development configuration. Permission consent
and existing manager role checks remain required.

The group is one registry application, one app owner, not independent Store
installations. Define stable, unambiguous generated container identities
derived from the pair (app ID, service ID), independent of version. Verify
ownership labels for app, service and version and image identity before any
mutation; mismatch or inability to inspect stops reconciliation. Reuse existing
OCI safe defaults. No broad listing or cleanup of unrelated containers.
Data identity is independent of container identity; derive each source from
trusted DataPath + validated service ID, never from an input path. Use a
platform-owned, root-safe implementation before real mounts.

Start in deterministic topological order; a dependency must have a confirmed
ready observation before starting its dependent. No arbitrary sleeps; bounded
deadline and cancellation. For unrelated services use lexical ID tie-break.
Preflight every service first. On failure, identify successfully started
services; retain the registration and all data, do not report success.
Stop in reverse order; an unsuccessful stop means removal is incomplete.
Restart is stop then start, preserving data; retry converges on the same
owned identities. Remove only confirmed owned stopped containers in reverse
order, never their persistent directories. If any removal/uninspection
prevents proof of completion, keep registry state for explicit recovery.
Default uninstall retains every byte; reinstall with same app/service IDs
uses the same data only under established ownership. Explicit purge and
update are **not** supported in the first group slice; no data compatibility,
rollback or automatic update promise.

## Aggregate observation (not a new public API yet)

Observations are complete snapshots of required services, not historical
health. Engine errors/missing metadata must not be replaced by cached success.
Known absent differs from unknown; running without positive readiness is
not ready. Use an ordered aggregate decision table:

| Evidence | Proposed aggregate |
|---|---|
| Any explicit failure, some service confirmed ready/running | degraded |
| Explicit failure, none confirmed running | failed |
| Proven mix of running and stopped/absent required services | degraded |
| Any unobserved service/Engine error, no stronger above result | unknown |
| All required services absent or stopped | stopped |
| All positively ready, including frontend and dependencies | ready |
| All running but readiness pending | starting |

Keep per-service state and failure reason in the internal result. A degraded
result with additional unknown services must retain that unknown detail;
no false claims about remaining services. Ready is necessary, not enough for
Open: separately confirmed local frontend endpoint required. One group entry
in Store with install disabled/unavailable until supported. No new UI in
this slice.

## Smallest implementation delta after RFC approval

| Owner/path | Change |
|---|---|
| `core/backend/internal/manifest` + `packages/manifest/schema` and types | Versioned declaration, strict validation and DAG planner; keep v1 old acceptance. Do not admit new production type ahead of the package/manager gate. |
| `core/backend/internal/apppackage` | Cover exact declaration in existing canonical signed digest, test valid/tampered/unknown publisher evidence. No second signature format. |
| `core/backend/internal/appruntime` | Reuse current Engine request, image platform and ownership primitives; single group plan executor behind injected test transport, not a second independent runtime. |
| `core/backend/internal/appmanager`, runtime selection and API/Store | Later explicit production deny-by-default gate, registry/lifecycle/status wiring and capability negotiation; all audited together before any Install/Open is offered. |
| `docs/architecture/oci-installation-boundary.md` | Amend accepted runtime decision only after review. |

The schema/plan/status candidate is an isolated analysis slice, not a
second runtime. Production signed package inspection deliberately rejects
it until the admission and dispatch decisions are approved together. The
signature test verifies the same content format without widening admission.

## Executable acceptance contract (required tests; not executed by this RFC)

Tests in the first checkpoint exercise candidate analysis and the current
production parser/package rejection boundary; the proposed later group
executor tests must use the existing Engine HTTP adapter with injected fixture
transport. No real engine, network or published package. Existing tests
continue unmodified. G04–G08 are future runtime gates, not guarantees derived
from the pure planner. G03 signature integrity does not qualify real publisher
admission.

| ID | Fixture & assertion |
|---|---|
| G01 | Single-container legacy manifest/signature round-trip with existing tag; existing start/stop/remove/status behavior unchanged. Old parser rejects group discriminator. |
| G02 | Valid bounded group canonical order database then web; YAML/JSON schema parity. Unknown version, missing/duplicate service, cycles, invalid dependency, multiple/no frontend, mixed legacy fields, out-of-range port, unpinned image, unknown fields, missing data grant rejected before requests. |
| G03 | Ephemeral test signature over package accepted as signed; tampered service/image/dependency invalid; unknown/revoked publisher or no consent rejects at group admission with no filesystem/registry/Engine mutation. |
| G04 | Bad cached platform for last service or unavailable required preflight => zero create/start; no silent downgrade to existing single runtime. |
| G05 | Fake Engine records dependency ready before web create/start; reverse stop/remove; no real socket; safe OCI request defaults and only platform-derived owned mount. Restart/repeated start use same identities. |
| G06 | Failure at second start, missing dependency, cancellation, timeout and unknown observations; no readiness claim; partial state retained for retry, no host cleanup. |
| G07 | Existing owned data sentinels in both service dirs unchanged across stop/start/default remove and same identity reinstall; failed removal keeps registry; no data delete/purge/update call. |
| G08 | Ownership mismatch or ambiguous identity causes no mutation; separate fixture group unaffected. |
| G09 | Table-driven aggregate cases above; missing health is not ready; failed/unknown/partial not Open; no group production admission or Store Install in this slice. |

Run targeted Go manifest, apppackage, appruntime and appmanager tests,
plus public schema/type tests if changed. These are synthetic evidence only.
Real Engine identity, filesystem safety, networking, database behavior and
browser availability are separate later acceptance gates.

## Decisions requested from C / owner

1. Confirm discriminator + nested schema version, service limit, compatibility
   floor and single frontend designation without a URL. Confirm no new
   production admission until compatibility and signed authorization are wired.
2. Confirm stable per-service data ownership and /data-only fixture boundary.
   Immich requires other mount targets, DB configuration and local secrets;
   these need a separately reviewed narrow runtime contract, not arbitrary YAML.
3. Confirm readiness source and bounded timeout contract: positive Engine
   health is required for the fixture; real service readiness must be defined
   before a public status promise. Confirm aggregate and API compatibility.
4. Decide inter-service connectivity and LAN root origin separately. Current
   no-network or LAN+Internet policy cannot be silently reinterpreted as a
   private service group. Until approved, the fixture demonstrates sequencing,
   not real inter-service communication.
5. Confirm initial lifecycle excludes group update, purge, backup/restore
   integration and actual Immich deployment. Preserve data; no automatic
   Family sharing, SSO or public endpoint.

No new permissions, network policy, production runtime, package, release,
Compose execution or Store Install are introduced in this RFC.

## Baseline check performed for this RFC

Python Draft7Validator checked the unchanged public schema and four cases:
existing hello-app native manifest accepted; synthetic legacy OCI mutable-tag
manifest accepted; exact proposed YAML runtime rejected; legacy container
mixed with group declaration rejected. This is static public-schema evidence,
not Go parsing/signature testing or a group lifecycle result. No production
implementation changed. Go toolchain/Engine/group execution: NOT RUN.

## Historical candidate analysis checkpoint (ab9ed23)

- New analysis-only Go package `internal/manifest/groupcandidate` implements
  strict bounded YAML declaration, shared envelope checks, explicit candidate
  permission subset (only existing storage.app-data), DAG order and reverse
  order, and status aggregation without external state. An unresolved
  readiness observation stays unknown.
- Tests cover ordinary schema acceptance/rejection, deterministic lexical
  tie-break, malformed group cases, aggregate status and in-memory exact
  signature format including tampered candidate rejection. The fixture
  uses a non-resolving domain and illustrative digests, never an image pull.
- The existing production Go parser, JSON Schema, apppackage, appmanager and
  runtime code are unchanged. No group execution path is admitted. G04–G08,
  real trust/consent, registry persistence, per-service data retention and
  all Engine/network/Immich tests remain NOT RUN. No second runtime is added.
- Local Go execution unavailable: `go test ...` returned
  `Go: Unknown option: test`; this environment lacks the repository's Go
  1.27 toolchain. Do not report newly authored Go tests as executed. The next
  checkpoint requires an existing authorized offline Go 1.27 toolchain and
  cached dependencies, then run
  `go test ./core/backend/internal/manifest/... ./core/backend/internal/apppackage ./core/backend/internal/appruntime ./core/backend/internal/appmanager`.
  No dependency download or hosted CI was attempted.

Static check repeated only against the newly added fixture: exact candidate
fails the unchanged JSON Schema solely at runtime, the identical envelope
with legacy container runtime passes, and mixed group/legacy fails solely at
runtime. Confirmed by clean diff that production parser, inspector, signer,
manager, runtime and public schema files were not changed; all external
imports of candidate package are in Go test files.

## Synthetic lifecycle foundation: verified next slice

The isolated candidate planner now proposes one transition at a time from
fresh observations: create/start in topological order, explicitly wait for
positive readiness, stop/remove in reverse order, and block on unknown
evidence. Start also blocks on unhealthy running services. Stop permits
explicitly running/unhealthy services after ownership verification; health
alone never authorizes a mutation. Removal requires every service stopped or absent before
any mutation. A restart is completed stop followed by new start. No update
or purge intent is accepted.

Existing `appruntime.OCI` extracts two shared low-level building blocks:
ownership-checked inspection (legacy callers retain the app label check)
and the existing safe HostConfig construction. The group test harness uses
these, cached-image platform preflight and the existing OCI HTTP request
transport (a test-owned RoundTripper, no socket/listener). The harness is
test-only, not a Runtime or registry application; its names/labels and
/data fixture mounting are not approved production identity or networking
policies. It requires matching app/service/version labels and exact declared
image reference before mutating any fixture service. Image-reference matching
is not resolved image-ID or distribution integrity verification.

Confirmed by synthetic tests:

- All cached platforms must be known compatible before any create/start.
  Last-service incompatible and unknown cases make zero mutations.
- Database readiness gates dependent creation; repeated ready start adds no
  mutations; reverse stop/remove, restart and same fixture identity reinstall
  have the exact recorded request ordering.
- Wrong service labels/image reference fail closed with zero further mutation;
  partial start failure yields degraded, unknown readiness blocks progress,
  and failed removal keeps the unremoved fixture container for retry.
- Fixture-specific temporary directory sentinel bytes remain unchanged across
  stop/start/remove/reinstall and failure. The fake Engine checks the intended
  mount request and does not mount or mutate the filesystem. These are
  simulated ownership/data observations, **not** actual persistence,
  registry transaction or filesystem isolation guarantees.

Verification with local scratch Go 1.27.4 (official archive SHA-256
`7226736c2339719cda28fbf3a54d71aa63bcefe376e98cef00034268dab24840`,
verified before extraction):
`go test ./internal/manifest/groupcandidate ./internal/apppackage ./internal/appruntime ./internal/appmanager`
passed all four packages, including existing legacy tests. After adding
unknown-image and image-reference negative cases, the focused
`go test ./internal/appruntime -run TestGroupFixture -v` passed both tests
and all six failure subcases using the populated scratch module cache offline.

Group production manifest parser, public JSON Schema, package inspection,
signature primitives, manager, dispatch, Store and permissions remain
unchanged. The new planner has no production caller; no real container or
Immich image was fetched or run. Real Engine/registry/data retention,
trust admission, actual mount safety, timeout/crash recovery, dependency
networking, LAN ingress, update and purge remain NOT RUN or deferred.

## Delta: recover an unhealthy owned fixture and run CI for the foundation

Execution evidence (absent/stopped/running/unknown) and health evidence
(starting/healthy/unhealthy/unknown) are independent. Known running and unhealthy
does not mean stopped or unknown execution. It blocks Start, but permits Stop
in reverse dependency order after ownership and image-reference verification.
Unknown execution or unknown health on a running service remains fail-closed;
health without known execution cannot authorize mutation. Remove still
requires all services confirmed stopped or absent.

The fixture regression exercises partial start failure with an independently
observed running/unhealthy dependent, Stop of the owned dependent then its
dependency, and Start in forward order to ready; the fixture sentinels are
unchanged. Unknown execution/health and mismatched ownership continue to block
operations. No real timeout/cancellation or crash recovery is implied.

The existing Core backend native job now runs race tests and vet for
groupcandidate, apppackage, appruntime and appmanager. Its pull-request path
filters cover those sources, the parent manifest contract and registry/
registrytest dependencies; existing jobs, triggers, permissions and steps
remain. The separate Files backend job retains its existing manifest tests;
the Core addition runs only the groupcandidate subpackage, not that suite
again. This is ordinary test qualification, not a release gate.

Local delta evidence (verified scratch Go 1.27.4, cached dependencies offline):
the new CI step's exact race-test and vet commands passed for all four
packages. After separating the failure/restart and unknown-state fixture
cases, the focused appruntime race test passed both top-level tests and
all seven negative/recovery subcases, and appruntime vet passed. YAML parsed;
the workflow diff preserves the existing job, runner, timeout, permissions,
push trigger, concurrency and previous steps. Hosted CI evidence is tracked
on the exact PR head.
