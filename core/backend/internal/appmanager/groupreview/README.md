# Offline group lifecycle review

**Installation and execution remain blocked.** This internal contract proposes
one step at a time. Only test adapters consume proposals. It adds no runtime,
dispatcher, package admission path, API, network, mount or permission.

## Evidence chain

1. Supply the expected archive digest, canonical content digest and publisher
   key from independent review. ReviewGroupEvidence checks the existing signed
   fixture layout and returns immutable declaration evidence. The ZIP is
   limited to 1 MiB and its three regular entries to 64 KiB each, with the
   existing stricter signature limit. Source bytes are pinned, never executed.
2. Begin parses that declaration again and uses the existing candidate DAG,
   data owners and installation generation. This profile requires exactly
   three persistent roles. It makes no generic storage inference for other
   applications.
3. For every observation the platform must resolve the current generation,
   each actual member and its volume owners independently. Compare every pin,
   unique container identity, restart policy, disabled network and exact set
   of volume targets. A nil volume list on an existing member means unknown.
4. Status and start also require current registry placement, grants and
   publisher trust. Status reads never advance the attempt. Ready only
   describes the supplied observations. It provides no authorization to open
   a route, no storage guarantee and no proof that a real group can run.

## Failure and recovery

Serialize each explicit operation. After create require stopped, after start
require starting or ready, after stop require stopped, after remove require
absence. The existing topological planner gates successors on readiness.
There are at most two start mutations per service and eight waiting decisions
across the whole attempt. This is an observation budget. The caller owns
wall-clock deadlines, cancellation, serialization and freshness.

Discard an operation after a transport error. Never replay an uncertain write.
A failed or exhausted attempt cannot resume. Inspect partial state, then review
an explicit reverse-order stop. Removal additionally requires every service
stopped or absent. After a revocation these two operations may compare retained
ownership without regranting access. A replacement registration, changed
placement or foreign member blocks cleanup. No data purge, migration, automatic
rollback or recovery is provided.

## Offline LAN origin review

`PlanIngress` shares the signed deployment binding and the existing private
network plan. Each `Review` takes a synthetic direct server request, an
independent clock and a fresh platform observation. The default is off.
The explicit selection must match the registry revision, LAN, listener and
exact frontend identity. A new registry revision invalidates that selection.
The platform must supply the actual Core origin and socket evidence, sample
after review starts and bound validity by the earliest evidence expiry.
Group inspection, retained storage, registry grants and publisher trust are
checked on each request. A match cannot be reused as authorization.

Only an anonymous HTTP/1.1 GET or HEAD at the literal HTTPS root is modeled.
The sole optional header is one Accept value (text/html or */*). Cookies,
Core credentials, forwarding headers, bodies and other targets are rejected.
The result contains no address or request to forward. This is a probe contract,
not a browser session. The restricted runtime still requires network mode
`none` and production group admission remains blocked.

Live use requires separate decisions on durable consent and generation,
trusted LAN boundaries and firewall enforcement, dedicated DNS and server
certificate ownership, cookie isolation, upstream login, paths, uploads,
WebSockets and revocation of active streams. These tests establish none of
those host or application properties.

## Verification

From core/backend with cached dependencies:

```sh
GOPROXY=off go test -race ./internal/manifest/... ./internal/apppackage/... ./internal/appmanager/... ./internal/appruntime/...
```

The signed four-service fixture exercises in-process Core HTTP and Manager
with synthetic platform evidence. A separate two-service fake OCI transport
exercises the same bounded transition logic and restricted host configuration.
Neither fixture establishes live Engine readiness. Real execution still needs
a platform-owned durable generation, root-confined placement, actual image
and mount inspection, isolation and separate approval for runtime integration.
