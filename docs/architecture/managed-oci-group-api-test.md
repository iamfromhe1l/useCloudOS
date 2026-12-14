# Managed group lifecycle through Core HTTP

Test-only extension of the foundation merged in dd4e4877696a15edeb57ce58d124126c5d5b6073.
Run from core/backend with Go 1.27:

```sh
go test -race -count=1 -run '^Test(SignedGroupCoreLifecycle|GroupDistributionBinding)$' ./internal/apppackage
go test -race -count=1 ./internal/apppackage ./internal/appruntime ./internal/appmanager ./internal/manifest/... ./internal/platform
```

The foundation checks declaration integrity, transition planning and a simulated
OCI transport. This extension checks how HTTP.Bind and Manager.Action expose
those transitions through the registry, live list, diagnostics and event bus.
Requests use an in-process recorder with the existing loopback development
principal. Cross-origin requests remain forbidden. No listener is started.

## Offline distribution evidence

The synthetic upstream reference is the exact content of `source.txt`
(`synthetic/photo-stack@revision-1`, no newline). The separately selected
test packager signs this entry and the existing group manifest using the
package Ed25519 format. The pinned canonical content digest covers both
entries, including group-fixture 0.1.0, database and web image digests,
service dependencies, data flags and internal port. Even formatting changes
require review. A valid signature alone cannot change this selection.

The test generates an ephemeral key before signing and records the complete
ZIP SHA-256 at packaging time. This digest changes between runs. Repacking
the same signed content invalidates the original archive selection. Only the
verified ZIP manifest produces the plan. The injected runtime also checks
the seeded ID, version and archive digest on each action and status read.
Neither the synthetic source label nor these comparisons prove upstream
provenance, cached image availability or real publisher authorization.

Ordinary OCI inspection and catalog listing provide a positive control.
The signed group is excluded from the catalog. Direct inspection, install
and update reject it, as do both catalog write routes. Update checks use a
prior test revision and current snapshot and assert unchanged registry,
no runtime calls and no events. Before seeding, Start returns 404.
The test then seeds only metadata and the archive digest in
registrytest. The row has no runtime discriminator, publisher enrollment,
grants or trust elevation. Its unsigned marker describes this placeholder row.
An injected Runtime uses the plan with pre-provisioned in-memory service
observations. A different archive digest cannot drive those services.

| Request or observation | HTTP | Saved status | Live list | Bus |
| --- | --- | --- | --- | --- |
| Start with unhealthy web | 503 | failed | degraded | app.failed |
| Stop web then database | 204 | stopped | stopped | app.stopped |
| Start database then web | 204 | running | running | app.started |
| Lost web observation | GET 200 | running | unknown | none |
| Restart blocked before mutation | 503 | failed | unknown | app.failed |
| Evidence restored, full restart | 204 | running | running | app.started |
| Final stop | 204 | stopped | stopped | app.stopped |

Live status is recomputed. A failed operation and partial availability can
coexist. The mapping of ready to running and exposure of degraded or unknown
are fixture choices pending a public contract. The bus check does not test SSE
delivery or durable event ordering. No PostgreSQL, production session, Engine,
real storage, crash recovery or installation is exercised.

## Owner decisions before installation

1. Select the official upstream revision, platform-specific image digests
   and service set. Separately authorize the package signer, key rotation,
   revocation and the authority publishing reviewed release digests.
2. Approve group admission, resource limits, private service connectivity,
   persistent storage, credential ownership and migration rollback criteria.
3. Approve a separate local origin and readiness check before Open. Keep
   publication, SSO and family grants disabled by default.
4. Assign responsibility for authorized original revision evidence and
   independent Backup evidence covering originals and consistent database
   state. Missing evidence stays unknown for each fact.
