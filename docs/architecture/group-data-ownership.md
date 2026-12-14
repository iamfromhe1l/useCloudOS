# Group data ownership review

This is an **analysis-only** extension to the candidate planner. No production
caller imports it. The [Immich v3.4.2 review](immich-release-preview.md)
uses the same signed content, images and service IDs. No new manifest fields,
permissions, package type, mount requests or state store are introduced.

## Existing boundary

Manager.Install chooses one app directory under DataRoot. Manager.Action
persists changes to the same application after start or stop. Manager.Update
changes the package version and preserves revocations. The existing OCI
adapter can expose the whole app directory at /data for a single container.
Repeating that operation for every group member would expose sibling data
and give PostgreSQL and ML the wrong targets. The group fixture's /data
convention remains a transport test only.

## Proposed ownership

PlanData validates the candidate DAG and its existing storage.app-data
request, then requires a one-to-one match between a reviewed three-role map
and every service marked persistentData. Media belongs to the frontend.
The release-specific mapping lives in the review, outside the manifest.
The optional upstream Compose comparison checks each target against the
hash-verified release asset. Service identity selects its own area below
the application's directory, independently of image or release version.

| Logical owner | Container target | During stop, failed start and update review |
| --- | --- | --- |
| immich-server | /data | Retain originals and app media |
| database | /var/lib/postgresql/data | Retain private local PostgreSQL data |
| immich-machine-learning | /cache | Retain model cache, even though replaceable |
| redis | none | No app volume |

CheckPlacement compares a supplied complete registry snapshot with the
platform's configured roots. It requires one matching group revision, the
existing declared and granted storage.app-data capability alone, and the
expected app directory. A missing row, an ordinary OCI row, unknown local
backing, a noncanonical path, an overlapping peer, or a shared or Family
root overlapping the app-data tree blocks placement. Empty Family requires an independent
FamilyVerifiedDisabled observation. Missing or contradictory evidence fails. A caller without configuration evidence
cannot assert local placement. There is no production group row today.

DataIdentity is an ephemeral comparison value. It cannot grant access.
CheckContinuity rejects owner changes, swapped roles, relocation and missing
identity. Check both revisions against their own registry snapshots. A
failed check leaves the old layout untouched. Revocation invalidates
placement without removing data. This check never starts, stops, restores,
moves, mounts or deletes anything. A matching comparison does not approve
schema changes, database rollback, downgrade or migration.

## Evidence and limits

Run from core/backend with cached Go dependencies:

```sh
GOPROXY=off go test -race ./internal/manifest/... ./internal/appmanager ./internal/appruntime ./internal/apppackage
GOPROXY=off go test -v -run '^TestImmichReleasePreview$' ./internal/apppackage -args -immich-assets=/path/to/release-assets
```

The manager test uses one in-memory record, its existing fake runtime
and three temporary sentinels. It checks failed start, explicit stop,
explicit retry and stop. The planner tests cover partial failure,
reverse stop order, changed versions, relocated roots and swapped roles.
Ordinary single-container lifecycle tests remain unchanged.

Placement is a lexical contradiction check. It neither discovers real roots
nor proves local backing, filesystem ownership, exclusive mounts or absence
of symlink, bind or device aliases. A future privileged executor needs
independent root-confined checks at use time and fresh grants. Until then
there is no installation path. No live update, migration, retention after
a database write, recovery, PostgreSQL, Engine or network is tested here.
