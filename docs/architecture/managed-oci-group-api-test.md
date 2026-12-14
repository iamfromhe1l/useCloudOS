# Managed group lifecycle through Core HTTP

Local test extension of foundation d6bec6df36fd14ee3d7d59a103559ee302d6f2fc.
Run from core/backend with Go 1.27:

```sh
go test -race -count=1 -run '^TestSignedGroupCoreLifecycle$' ./internal/apppackage
go test -race -count=1 ./internal/apppackage ./internal/appruntime ./internal/appmanager ./internal/manifest/... ./internal/platform
```

The foundation checks declaration integrity, transition planning and a simulated
OCI transport. This extension checks how HTTP.Bind and Manager.Action expose
those transitions through the registry, live list, diagnostics and event bus.
Requests use an in-process recorder with the existing loopback development
principal. Cross-origin requests remain forbidden. No listener is started.

The same synthetic Ed25519 archive is checked by the package verifier and
rejected by both upload handlers and the local catalog. Before seeding, Start
returns 404. The test then seeds only metadata and the archive digest in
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

## Decisions still required

- Distinguish provenance of official upstream images from authorization of
  the package signer, reviewed digest, key rotation and revocation.
- Require independently confirmed local origin isolation and readiness before
  Open. No automatic publication, SSO or inherited family access.
- Evaluate an authorized original at a specific revision independently from
  Backup coverage of that revision and consistent database state. Missing
  evidence stays unknown for each fact separately.
