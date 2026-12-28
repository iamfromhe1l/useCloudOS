# Offline review projection for a future Store

Only the platform reviewer calls these functions. The output is a display
snapshot, with no action, URL, credential, internal ID or policy grant.
There is no Store endpoint or production registration in this change.

| Input available to the authorized reviewer | Call | Strongest supported statement |
| --- | --- | --- |
| Expected catalog ID and version, candidate declaration | ProjectCandidate | A valid group declaration matches the entry. |
| Independent archive digest and sealed GroupEvidence | ProjectArchive | The offline signature and pinned archive match. Current publisher trust remains unproven. |
| Bound start and fresh private NetworkSample | Lifecycle.ProjectManaged | Registration, current publisher, isolation and retained areas matched during review. Start describes observed members only. |
| Managed opt-in and a combined exchange observation | ManagedIngress.ProjectExchange | This synthetic exchange matched the selected scope and healthy group. No live login or reachability was tested. |

Use one row per request. Never merge independent results or fall back to a
previous positive snapshot. Obtain ReviewScope from the platform's current
selection (app, version, digest, installation generation, registry revision
and start identity), independently of the observation. Keep it server-side.
Serialize only the returned ReviewProjection. Call under the existing
serialized lifecycle boundary with an immutable sample and its earliest
evidence expiry. Discard on scope, permission, revision or freshness change.
A future asynchronous consumer needs its own authorized request correlation
and expiry handling before exposing this model. Treat missing or unexpected
codes as unknown. Keep production blocked unconditionally.

- A retained role covers reviewed sources, including detached areas. Media
  is read-only. Unknown roles carry no promise of absence or durability.
- Required means a reviewed recipient has no delivery yet. Confirmed means
  every recipient has a live synthetic receipt and no delivery is pending.
  Partial, uncertain and retired windows cannot confirm configuration.
- Default-off is the LAN policy. Current selection remains unknown from a
  private sample. A stale or revoked selection cannot confirm an interface.
- No typed recovery point binds this release and data generation to protected
  config, library and media or a tested restore. All three backup fields and
  rollback remain unknown, even with retained sources and an older pinned
  image. No migration or recovery is proposed.
