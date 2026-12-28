# Syncthing GUI · synthetic comparison only

**HOLD** for bootstrap, installation and ingress. The offline observation is
a hypothetical exchange, even when the layout requires NetworkDisabled.
No traffic or login is performed. The comparison never calls FinishManagedIngress,
creates a route, starts a service or changes admission.

## Contract for Store

SyncthingPlan.ReviewGUI returns a ReviewState. Its only outcomes are
`blocked` and `exchange-matched-offline`. The latter means a synthetic
comparison agreed at the final clock check. It cannot establish actual
availability, trust, readiness, successful setup or permission to connect.
No new wire fields. Keep Preview.Layout and PeerPolicy blocked, and the
Store's device, network, backup and runtime observations unknown.
Do not accept review inputs from clients or persist a positive result.

## Evidence boundary

* Only the test adapter extends SyncAuthority with CurrentGUI. An ordinary
  SyncAuthority cannot confirm the current admin session, approved layout,
  authority generation or expiry and always gets blocked. Each CurrentGUI
  read must check these together and include active, explicit LAN consent.
  Rotate Generation on changes, including withdrawal followed by renewal.
  Session identifies an opaque session generation, never a cookie or token.
  Start changes on every simulated recreate. Deadline is the earliest expiry
  across all authority facts. The clock and sample provider are trusted
  synthetic inputs. A fresh sample must fall within this review.
* Both the caller snapshot and every authority read must contain exactly
  one running record for the selected app with the same version, digest,
  revision and data grant. Reject an explicit publisher revocation on every
  read, including the caller snapshot before observation. The absence of
  revocation cannot establish publisher trust. The signed publisher and
  admission checks remain separate. Status is checked separately because Snapshot
  covers only digest and update time. The last check uses the live record
  returned alongside consent after all blocking layout reads. Recheck
  placement and retained identity locally at both boundaries. The two later registry samples
  must exactly match the detached first live sample, including all other
  applications and row order. A reordered sample conservatively blocks
  this comparison. No further authority read is made.
* The selection comes from PlanSyncthing with the exact pinned image.
  PlanManagedIngress binds the logical service and instance. ReviewImageLayout
  checks a running fixture before and after observation, including the existing
  configuration and EntrypointNonRoot. Compare the original layout against
  the final authority snapshot after the last selection read.
* Only the private Syncthing service on 8384 is modeled. Direct LAN TLS on
  the selected private listener requires its dedicated origin and a distinct
  in-subnet peer. Separately require verified upstream TLS, protected prior
  enrollment and ordinary upstream login. No SSO, credentials in URLs or
  identity forwarding. The adapter carries no password, token, login body
  or URL. A health response cannot establish login.
* Require isolation from public routes, host networking, peers, discovery,
  relay and NAT. GUI consent cannot authorize pairing. Expiry, cancellation,
  revocation or changed scope invalidates the comparison.

Upstream references: [GUI and network configuration](https://docs.syncthing.net/users/config.html)
and [unauthenticated health](https://docs.syncthing.net/rest/noauth-health-get.html).
