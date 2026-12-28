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

## Existing three-role review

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

## Managed service data review

`PlanServiceData` uses the same candidate, DAG, persistence coverage and
placement checks as `PlanData`. It accepts two independent inputs outside
YAML: reviewed requirements and the platform's complete assignment for one
installation. There is no allocator here. The original three-role check
remains mandatory for the existing lifecycle and HTTPS reviewers. Their
single-target view cannot project a managed plan. Single-container
[OCI configuration](oci-installation-boundary.md) is unchanged.

| Role per service | Exact container target | Access |
| --- | --- | --- |
| Config | /config | Read/write |
| Data | /data, /app/data, /var/lib/app or /var/lib/postgresql/data | Read/write |
| Cache | /cache | Read/write, replaceable but retained |
| Media | /media or /data/media | Read-only, private app area only |

Each persistent service needs one to four distinct roles. Targets must be
disjoint within that service. Two services may both use /data with different
sources. No Shared, Family, host library or peer is an input. Writable app
originals in the historical profile use the Data role. Read-only media
does not imply any right to populate or share that area.

### Handoff to the platform owner

1. Supply a current `Instance` and one `ServiceArea` per requirement. A
   nonzero opaque area ID belongs to one app, service and role. The owner
   must establish exclusive backing independently. IDs survive release
   changes. A new installation generation cannot silently inherit them.
   Package digests and registry revisions do not name storage.
2. Compare `CheckPlacement` with the retained identity via `CheckContinuity`.
   Keep the original comparison value across retries. Never rebuild it
   from the new observation to make a mismatch pass. Compare each pair of
   managed placements with `CheckDisjoint` to detect reused IDs even when
   app roots differ. Require independent evidence against physical aliases.
3. Before each existing `Attempt.Advance`, call `CheckServiceData` with
   that intent, current roots and registry, retained identity and a fresh
   complete member snapshot. Use the same execution observations for both.
   Revision is the current registry snapshot, never a grant. Missing lists
   are unknown. Absent containers need explicitly empty attachments and
   all retained areas. Stopped containers still require exact attachments.
   After revocation only shutdown comparisons can tolerate empty grants.
4. `Volumes` exposes detached requirements for an exact member. Never use
   that output as evidence of actual mounts. A data match cannot authorize
   a step, attest publisher trust, expose an endpoint or confirm backup.
   Recheck the platform's actual rights and ownership independently.

The two-app test uses equal package digests, separate private dependencies
and in-memory sentinels. It drives create, start, unhealthy stop, restart,
revocation, container removal and recreation. There is no data removal or
automatic restore. Secrets, networking and login are outside this review.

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
