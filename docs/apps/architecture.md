# Application architecture

`native`, `container`, and `external` are discriminated runtime types. Native services and trusted embedded frontends work now; external launchers open their original URL. The OCI adapter installs and starts platform-owned containers with a restricted Engine API configuration.

Frontend-only and backend-only native apps are valid. A serious backend is one
separate service for the application's domain. It is not compiled into Core.

First-party UI uses a versioned Custom Element host contract, not Module
Federation or shared React Context. Each app artifact can bundle its own React
runtime. Core updates must not require recompiling all installed applications.

Jellyfin, Immich and Home Assistant should keep their mature UI. Preserve the
upstream login on a separate origin when planning integration. Listing a
project in Store does not provision that origin or make the app runnable.

Core's AppWindow surrounds app content. Never recreate the SystemBar, Dock,
wallpaper or login inside an embedded first-party application.

## Single-container lifecycle

Core manages one platform-owned container through the Engine API. The optional
Containers app is independent. Core drops all Linux capabilities, sets
`no-new-privileges` and disables privileged mode. A manifest cannot bind
arbitrary host paths, mount a Docker socket or publish ports.

| Manifest | App data with a live grant | Engine network | Engine restart |
| --- | --- | --- | --- |
| Without `runtime.config` | One app directory at `/data` | `none` by default. Bridge requires both LAN and Internet grants. A single network grant blocks start. | `unless-stopped` |
| With [restricted configuration](manifest.md#single-container-options) | One nonrecursive bind at the selected target, default `/data` | Only `none`. Either network permission or grant is rejected. | `no` so Core controls re-entry |

The configured path requires a verified registry record with publisher key
and package digest. Core checks observed identity, configuration, mounts and
actual network mode before start and when reporting status. An unconfirmed
mode fails closed even if removal failed after revocation. A known cached
image platform mismatch blocks start. An unknown platform comparison alone
does not block it or establish compatibility.

[OCI status](../../core/backend/internal/appruntime/oci.go) reports a stopped
container as stopped. For a running container, any reported Engine health
other than `healthy` yields `failed`, including `starting`. Without health
metadata, `running` confirms process state only. The [native service health
endpoint](backend.md) does not apply. There is no manifest-defined OCI probe.

The [installation boundary](../architecture/oci-installation-boundary.md)
distinguishes legacy Engine acceptance from synthetic tests of the configured
profile. Neither proves a particular upstream application works.

## Offline review only

The [group reviewer](../../core/backend/internal/appmanager/groupreview/README.md)
checks signed fixture evidence, dependency order, three persistent roles and
observed lifecycle transitions. Its LAN review compares a fresh opt-in and
an anonymous HTTP/1.1 GET or HEAD at the exact HTTPS root. Even a match
creates no route. There is no production group runtime, proxy, certificate
provisioning or SSO. See [packaging evidence](packaging.md#upstream-evidence)
before proposing a package.

These are possible next checks, without approval to deploy.

| Area | Offline work within current boundaries | Decision and native evidence still needed |
| --- | --- | --- |
| Multiple data targets | Compare declared volume sets with retained owner identities. Reject overlap and missing observations. | Approve placement and retention rules. Prove mount isolation, revocation and recovery on a disposable host. |
| Service secrets | Identify missing secret requirements by role only. Keep the package blocked. | Choose the credential owner, delivery, rotation and revocation model. Check isolation and leakage on a test host. |
| Private network and HTTPS | Test stale selections, changed membership and rejected request forms with synthetic observations. | Approve enforcement and consent lifecycle. Verify service isolation, LAN boundaries, DNS, TLS, cookie separation and shutdown of active connections. |
