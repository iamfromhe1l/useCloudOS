# Syncthing v2.2.0 · offline service proposal

**HOLD for installation, network access and pairing.** This models one
original upstream service. No package, verified image, device identity,
folder, running service or actual authorization is supplied.

## Upstream constraints

The [v2.2.0 release](https://github.com/syncthing/syncthing/releases/tag/v2.2.0)
includes a folder separation security fix. At commit
[4c765892](https://github.com/syncthing/syncthing/commit/4c7658921531133bfcb7f73679bf4263555d5332)
the [build matrix](https://github.com/syncthing/syncthing/blob/4c7658921531133bfcb7f73679bf4263555d5332/.github/workflows/build-syncthing.yaml)
selects the syncthing image separately from relay and discovery services.
The declaration and independent selection must both match the exact
linux/amd64 leaf from [the metadata lock](../../core/backend/internal/apppackage/upstreamlock/syncthing_snapshot.go):

`ghcr.io/syncthing/syncthing@sha256:a250857548bf876094264846dc34fb3edfdb41421d84325596d16a138a21e4f5`

Only ErrDigestOnly permits this informational comparison. The linked SLSA
descriptor is unverified. No tag, index, other digest or alternative registry
is interchangeable. The fixture uses this real metadata reference inside
an unsigned synthetic declaration. Its package IDs, version, package digest,
areas and observations do not describe a real installation.

The [Dockerfile](https://github.com/syncthing/syncthing/blob/4c7658921531133bfcb7f73679bf4263555d5332/Dockerfile)
declares /var/syncthing as a volume and STHOMEDIR=/var/syncthing/config.
The [entrypoint](https://github.com/syncthing/syncthing/blob/4c7658921531133bfcb7f73679bf4263555d5332/script/docker-entrypoint.sh)
has ownership handling. The [configuration documentation](https://docs.syncthing.net/users/config.html)
describes sensitive identity files and database placement. The logical
/config and /data in the offline planner are **not a compatible mount
recipe**. The current profile cannot express this image layout or confirm
that initial setup avoids default folders. Do not mount a parent directory,
change ownership, add capabilities or substitute environment overrides.

## Two independent gates

- **Administration.** 8384 is the internal GUI/API port. The
  [container guide](https://github.com/syncthing/syncthing/blob/4c7658921531133bfcb7f73679bf4263555d5332/README-Docker.md)
  describes a wildcard GUI listener and recommends host networking.
  Neither host networking nor port publishing is proposed. Even a successful
  /rest/noauth/health response would prove no login or synchronization.
  A future private route requires separately reviewed upstream authentication,
  protected first setup, API key custody, TLS and explicit LAN consent. No SSO.
- **Peer traffic.** [TCP and QUIC on 22000 and UDP discovery on 21027](https://docs.syncthing.net/users/firewall.html)
  remain blocked by this proposal. No listener, discovery, relay, outbound
  dialing, NAT traversal, pairing or automatic acceptance is configured.
  Actual network isolation, device reachability and mobile operation are unknown.

## Contract for a future review

PlanSyncthing requires an explicit mode, two distinct platform area IDs,
a bound instance and revision, and a fresh independent SyncAuthority.
Only synthetic tests implement it. The authority must identify an exclusive
dedicated app-owned folder approved for RW in the selected mode and private
retained state for configuration, index and device identity. It must reject
home, Family, Shared, root, arbitrary paths and physical aliases, including
detached data. A complete peer inventory is mandatory. Logical comparisons
cannot establish real backing isolation. The existing app-data grant alone
never authorizes synchronization.

ReviewTransition checks only bounded synthetic start and stop sequences.
Every sample must match the placement, revision, grant, independent decision
and complete area observations. No step is executed. Removal, overwrites,
configuration changes and automatic pairing have no entry point here.

Present only Preview. Keep layout and peer policy blocked, production
blocked, LAN default off and all unobserved outcomes unknown. Forget prior
selections after denial. The [folder modes](https://docs.syncthing.net/users/foldertypes.html)
are proposals only. Receive-only still writes incoming changes and can apply
remote deletions. Send-receive can propagate local changes and deletions too.
Neither mode is a backup. Protect originals and private identity separately.
No retention, backup, restoration or rollback has been verified.
