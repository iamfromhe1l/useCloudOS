# Private network review for a synthetic app start

This is an offline comparison after [PlanIngress](group-local-https.md).
No socket, HTTP request, Engine network, session store, DNS change or
permission is created. The runtime inspection still requires network mode
`none`. An offline match cannot authorize forwarding or installation.

## Fixture boundary

1. Use the platform's bound Ingress, current registry snapshot revision
   and reviewed LANSelection. A zero selection disables all browser flows.
   The platform owns one PrivateProfile per start. Stop the old profile
   before replacement. The opaque ID is unique even for a restart of the
   same installation. App ID, version, archive digest and globally unique
   installation generation remain part of the member identity.
2. Supply independently observed NetworkObservation and a clock on every
   comparison. Isolated requires exclusive membership and private DNS,
   no default egress, cross-app, public, host or directly published service
   access. These are synthetic premises. A network name alone proves none
   of them. Serialize registry and lifecycle changes with observation.
3. ReviewTCP reuses AllowsTCP for frontend-to-dependency flows on the
   exact reviewed ports. This profile only compares steady-state traffic
   after DAG readiness. It makes no bootstrap or reachability claim.
4. ReviewExchange compares a semantic same-origin observation at the
   exact HTTPS root with the chosen frontend. ReviewHTTPS still checks
   direct TLS, LAN, enrollment, complete membership, placement and trust.
   The original anonymous GET/HEAD root probe is unchanged.
5. RevokeLAN closes the profile's browser side. Stop ends both sides.
   Neither touches service data. Retained local ownership is no evidence
   of backup. A changed revision needs a newly reviewed profile.

## Protocol limits

The POST case represents ordinary upstream login intent with Origin only.
It never authenticates anyone. The GET case represents a verified HTTP/1.1
WebSocket upgrade with an independently verified host-only upstream app
session for this start and recipient. Session evidence must exclude Core
credentials and all other cookies. No SSO, password, token, header values
or query data are required. Only canonical header names for the modeled
case are allowed. The outcome is a fixed Finding. Never log input records.

These are synthetic root-scoped observations, not actual upstream API
paths. Arbitrary paths, query parameters, redirects, forwarded requests,
uploads, HTTP/2 upgrades, subprotocols, frames and active stream teardown
remain unsupported. Native work must separately prove network isolation,
bootstrap, certificate and DNS ownership, durable consent, upstream login,
cookie handling and immediate disconnection on withdrawal.

Run from core/backend with cached modules:

```sh
GOPROXY=off go test -race ./internal/appmanager/groupreview -run TestPrivate
```
