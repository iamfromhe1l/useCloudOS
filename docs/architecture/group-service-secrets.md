# Service credential review v1

This offline model addresses recipient isolation in the
[release review](immich-release-preview.md). Production group admission
remains closed. The model has no credential value type, provider, API,
registry field, environment mapping, host operation or Engine adapter.

## Synthetic integration

1. Start with the existing [bound lifecycle](../../core/backend/internal/appmanager/groupreview/README.md)
   and a platform-reviewed registry revision (Application.Snapshot).
   Call Lifecycle.NewSecret once per credential with a purpose and the
   complete set of declared service IDs. Keep the returned SecretRef in
   the fixture owner. Only the test adapter maps SecretVersion to a fake
   marker. A database login can be shared explicitly by server and database.
   Create separate references for independent credentials. Never derive
   recipients from a dependency edge or a shared package digest.
2. Call ref.Start(version, currentInstance) for one explicit start.
   Before a proposed start of a recipient, call session.Deliver with the
   current lifecycle, fresh Inspection, purpose, independently resolved
   member and a synchronous fake callback. The callback gets the exact
   version and member and returns only a boolean. Unknown keys must fail.
   The reference lock spans the callback. Keep it bounded and non-reentrant.
   Even a failed callback consumes the recipient's turn. Discard an
   uncertain operation without automatic replay.
3. Call session.Stop before shutdown or recreation, including after trust
   loss. It invalidates further deliveries without touching retained data.
   A new session can reuse a version only within the same reviewed scope.
   Rotate replaces the version and closes the window. Revoke permanently
   retires the reference. Neither operation recalls already delivered data.
   Changed recipients, purpose, installation generation, app version,
   digest, retained ownership or registry revision require fresh review.

The caller serializes lifecycle steps, registry changes and observations.
Delivery checks current placement, grants, publisher, member identities,
the next topological start and the persisted revision. It does not advance
the lifecycle attempt. The caller must still require a successful Advance
and honor cancellation and the attempt budget. A delivery match alone
cannot authorize a start. Handles are process-local and deliberately do
not round-trip through diagnostics or JSON.

The tests use synthetic registry rows, the four-service declaration fixture
and in-memory markers. They model two apps with identical package digests,
restart, replacement, rotation, revoked access, stale revision, wrong
recipients, failed callbacks and concurrent consumption. Run from Core
backend with cached modules:

```sh
GOPROXY=off go test -race ./internal/appmanager/groupreview -run TestSecret
```

Actual generation, persistence, secure transport, rotation coordination,
crash recovery and credential custody need separate review. Local retained
ownership gives no evidence of backup or recovery. Existing data roles,
network isolation and ingress rules are unchanged.
