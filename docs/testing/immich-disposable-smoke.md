# Immich v3.4.2 disposable guest smoke

This development probe exercises the [reviewed CPU release](../architecture/immich-release-preview.md)
with a local Docker CLI. It has no Core, Store, production admission or CI
entry point. It cannot provision a VM, install dependencies, pull images,
publish ports or grant LAN access.

## Offline verification

From the repository root run `python3 -I -B scripts/immich-smoke-test.py`.
The fixture substitutes subprocess and Docker calls. It checks the candidate
and platform manifest bytes, command scope, startup failures, evidence and
cleanup. No live engine is required.

## Conditions for an authorized trial

Obtain explicit permission for a disposable VM and the separate staging of
the four pinned linux/amd64 manifest references. An existing socket, a free
runner allocation or the enabled LAN product model does not grant permission.
The operator must verify exclusive tenancy, no production or Family storage,
no credentials, no inbound forwarding and no outbound connectivity during
the run. Use a disposable guest with no persistent disks or shared folders.
The marker records the provisioner's assertion. Software inside the guest
cannot prove the hypervisor or storage is disposable.

Use a minimal systemd Linux VM with Python 3.10+, x86-64-v2, at least two
vCPUs, 6 GiB visible RAM, local ext4/XFS/Btrfs Docker storage and 12 GiB
free after caching. These are conservative harness gates. Require Docker
CLI and Engine 29+ at /usr/bin/docker and /run/docker.sock, a matching
local daemon with no existing containers, volumes, custom networks or swarm,
and an existing non-root test operator authorized for this disposable Engine.
Docker access is effectively root-equivalent. Do not change permissions to
make this check pass. No remote Docker context or redirected socket.

The trusted VM provisioner assigns the hostname `immich-smoke-<12 lowercase hex digits>`
and provides a root-owned regular file /run/usecloud-immich-smoke, mode
0444, containing just that hostname, the current kernel boot ID and Docker
Engine ID separated by spaces. Do not add this marker to a persistent host.
Supply an existing empty private 0700 directory directly under /tmp named
immich-smoke- followed by 6–64 alphanumeric, underscore or hyphen characters.
This directory replaces HOME and Docker config. It is never mounted or deleted.

Read-only preflight inside the approved guest, with GUEST and SCRATCH set
by the operator:

```sh
env -i PATH=/usr/bin:/bin /usr/bin/python3 -I -B scripts/immich-smoke.py \
  --guest "$GUEST" --scratch "$SCRATCH"
```

Only after separate launch authorization append `--run-disposable` to that
invocation. It repeats all gates. A missing cached child digest or mismatched
image configuration blocks execution. No tag or index fallback exists.

## Scope and acceptance

- Three internal, isolated IPv4 bridges pair each dependency with the server.
  No port is published, including on the host loopback. The only HTTP probe
  runs inside the server at http://127.0.0.1:2283/api/server/ping and requires
  HTTP 200 and pong without following redirects. No administrator is claimed.
- Distinct anonymous local volumes hold PostgreSQL, media and model cache.
  Valkey uses tmpfs. A fresh test password goes only to PostgreSQL and the
  server via CLI stdin. Docker administrators can inspect container environment
  during the trial. Never supply a real password or retain the guest.
- The probe requires observed health for all four services and checks it
  again before the final ping. A missing image health check blocks success.
  This does not test inference, uploads, backups or database migrations.
- Cleanup walks only captured full IDs in reverse order, rechecks the run
  label and removes containers with their anonymous volumes, then bridges.
  Never prune or remove by prefix. On interruption, timeout, ownership
  mismatch or unknown create outcome assume resources may remain. Discard
  the entire guest after **every** trial, even on success. Keep only the
  sanitized outcome and reviewed commit ID.
- No application host origin is created. Bridge membership alone cannot
  enforce directional TCP policy. The [LAN acceptance plan](../architecture/group-local-https.md),
  real publisher trust and Manager-owned placement still require separate
  integration and tests. A successful probe cannot enable Install or Open.
