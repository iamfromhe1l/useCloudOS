# Local application networking

Browser → Core `/api/apps/<id>/<path>` → authenticated principal → installed
registry entry → declared method/path permission → granted capability → Unix
HTTP socket → application service.

Sockets live at `/run/usecloud/apps/<id>/<id>.sock`, in private systemd runtime
directories owned by the application account. Core derives paths from validated
IDs, never accepts an arbitrary upstream URL/socket from a browser. Cookie and
Authorization headers are removed upstream; trusted user identity is set by Core.

App assets use `/app-assets/<id>/<version>/frontend/...`, load only on open, and
cache privately/immutably. Every release uses a version-qualified Custom Element
name so an already-registered old implementation cannot mask an update.

Lima's existing localhost:8080 forwarding remains unchanged. Vite proxies both
`/api` and `/app-assets` to Core; there are no additional app TCP ports.

Mature external UIs should use their own origin, ideally generated subdomains.
Arbitrary path-prefix rewriting is not a universal reverse-proxy solution.
Host-based ingress/TLS/DNS provisioning is deferred; explicit external URLs work
now and are not restyled or injected into Core React.

## Store public repository metadata

Store uses the authenticated Core route `POST /api/v1/catalog/github/preview`.
The request requires an administrator, a same-origin Origin header and a
JSON string containing only owner/repository (160 bytes maximum). The body
keeps the name out of the query string. No application permission is added.

Core constructs one anonymous GET to `https://api.github.com/repos/{owner}/{repo}`.
The transport uses standard TLS verification, resolves only the fixed host
and dials a checked public IPv4 address directly. No caller headers, cookies,
proxy settings, tokens, redirect targets or response URLs are reused.
Deployments requiring an outbound proxy or IPv6-only access will see
unavailable. No system network policy is changed.

Each handler allows two simultaneous lookups. A third returns HTTP 429
with GITHUB_BUSY before contacting GitHub. Completion, cancellation or
failure releases a slot. Core imposes no time-window quota. GITHUB_LIMIT
indicates an upstream rate limit. Each request has a seven-second deadline,
a 16 KiB header limit, no compression and a 64 KiB JSON limit.
Duplicate top-level keys, including equivalent JSON escapes, and case
aliases of recognized fields invalidate the response. Fields inside
unrelated nested objects cannot supply repository facts.
Only an exact case-insensitive public repository match with complete flags
and a bounded branch label produces a four-field response. Disabled, private,
renamed, malformed and oversized results fail closed. Remote error text is
never forwarded. No retries, caching, content routes or binary downloads.
See [Store behavior and test scope](../design/github-importer-preview.md).
