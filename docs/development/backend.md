# Backend development

`core/backend` builds Linux-only cloud-core. `apps/containers/backend` independently
builds containers-service. Root go.work includes both modules, not one giant binary.

Core platform APIs retain `/api/v1/health`, `/version`, `/system/info`,
`/system/resources` and `/storage/filesystems`. Real Linux data still uses
os-release, uname, /proc/stat interval sampling, /proc/meminfo, mountinfo and statfs.
Parsing remains separated from I/O and covered by fixtures.

Core also owns sessions, registry, package inspection/installation/update/removal,
catalog, notifications/events and application gateway. It has no Moby dependency
or container business handlers. Docker API now lives in the installable app,
browser-visible under `/api/apps/containers/...`.

```bash
make vm-start
make backend-build
make backend-test
make backend-lint
make backend-install
```

backend-install bootstraps PostgreSQL 18.6 in Lima, builds Core, installs its
systemd unit and config, runs embedded migrations and starts the native service.
Root is temporary for systemd/install orchestration; apps run as dedicated users.
For foreground debugging, stop cloud-core.service first, then make backend-run.

Development credentials/config and app packages/data persist on the separate
/data disk. Config is copied privately to /etc/usecloud/dev.env. Explicit local
auth/unsigned-embedded development policies are never production defaults.
Production requires CLOUD_CORE_DATABASE_URL, owner bootstrap password, HTTPS and
Secure cookies. See docs/architecture/security.md for hardening gaps.

Build version/commit/time still use ldflags in scripts/backend-common. HTTP remains
net/http with slog and graceful signals; app services use bounded Unix HTTP APIs.

```bash
curl http://127.0.0.1:8080/api/v1/system/info
curl http://127.0.0.1:8080/api/v1/apps
curl http://127.0.0.1:8080/api/apps/containers/docker/info
```

For Containers installation/build/smoke and permission model, read
[application development](../apps/development.md) and [backend contract](../apps/backend.md).

## Storage mount diagnostics

GET `/api/v1/storage/filesystems` retains its existing access policy, ordered
capacity rows and byte counters. Clients may also receive two optional fields:

- `mount_mode` is `read-only`, `read-write` or `unknown`. The mount and
  superblock options must each have a single ro/rw indication. Either ro
  restricts the mount. The effective mode must agree with valid Linux statfs
  flags. A read-write mount does not establish user permissions, quota,
  sufficient space or the outcome of a write.
- `root_mount_relation` on the /data row compares the resolved location to
  the reported / row within one Core mount namespace reading. `same` means
  both paths match one mount entry. `different` includes bind mounts of the
  same device. `unknown` covers missing root evidence and ambiguous stacked
  matches. The root row itself omits this comparison.

Treat absent diagnostics as unknown. Preserve existing missing-row, stale
and unavailable states. Never sum these capacities, infer hardware separation,
SMART health or independent backup placement, or authorize an operation from
these readings. Mounts and links can change between observations.

The provider resolves only the existing two candidates. It reads at most
4 MiB of mountinfo plus one overflow byte, with a 64 KiB scanner buffer limit
per line and at most 16,384 entries. A malformed or truncated table cannot
supply partial results. A failed capacity read retains FILESYSTEMS_UNAVAILABLE.
No device names, identifiers, options, mount sources or resolved alias paths
are added to responses. No disk probes or write tests are performed.

### Administrator device inventory

`GET /api/v1/storage/devices` uses the platform session and requires an administrator.
There is no path or device parameter. Responses are non-cacheable. A missing
provider or unreadable class directory yields 503. A successful response contains
`devices`, `partial` and `truncated`. An empty list is conclusive only for this
observation when both flags are false. No app grant or filesystem counter changes.

Linux reads at most 129 entries of /sys/class/block, reports at most 128, and
reads at most 257 bytes per fixed attribute under a confined /sys root. Kernel
names and model text are display hints. Size is the 512-byte sector count
converted to bytes only within the browser's safe integer range. Omitted
size, transport, model and removable flag are unknown, never a default of zero
or false. A disk is a whole device outside known virtual classes, not proof of
physical hardware. Partitions reference only observed parents.

Direct mount matches use major/minor from bounded /proc/self/mountinfo, with
optional flags only for exact, unambiguous / and /data mount points. A mixed
mode reflects distinct observed mount modes. A missing direct match does not
rule out indirect storage, a subvolume or another namespace. Duplicate device
numbers, incomplete enumeration or unavailable mount evidence suppress attribution.
These are observations across separate reads, not an atomic topology snapshot.
No raw devices, filesystem content, serial, UUID, SMART, temperature, RAID or
privileged management operations are accessed.

The optional inventory field `root_mount_relation` describes the fixed system
and data directories during this reading. Linux samples directory metadata
with statx before and after enumeration, without following the final symlink,
triggering a terminal automount or forcing synchronization. Both samples must
agree with the bounded mount table on covering mount ID and device number.
Missing directories, unsupported flags, ambiguous mounts or disagreement give
`unknown`. The only other values are `same` and `different`. Neither number
is returned. An inherited mount can be shared without a direct /data entry.

Settings compares only a complete, current inventory. It never joins it to
a separately cached capacity reading. Distinct mounts may resolve to the same
device or partitions of one reported parent. A partition needs an observed
parent to compare disks. Virtual mappings stop at the visible layer. Older
providers without the field give no placement conclusion. App data paths
are configurable and Backup selects a destination per plan. Neither is
reported by this interface. No hardware independence or backup guarantee
can be derived from these observations.

### One-shot device activity

`GET /api/v1/storage/activity` is a separate, no-store administrator read.
Opening inventory never starts a measurement. The service admits one
measurement at a time and uses a three-second context deadline. Busy, missing
provider, incomplete enumeration and unstable identity return 503. Cancellation
stops the wait and remaining work at read boundaries. There is no background
sampler, device selector or stored result.

The Linux reader confines fixed attributes to the existing sysfs root.
It lists at most 129 class entries per pass (128 devices plus overflow check),
checks class membership and identity three more times, and reads each stat
attribute at most twice, with the existing 257-byte read cap. The kernel name,
class target, directory identity, device number, attributes and parent must
remain consistent. A partition uses its parent disk sequence. A missing or
changed sequence, invalid counters, counter regression, layout change,
unsafe arithmetic, stat read over 50 ms or an interval outside 1–2 seconds
makes that device's rate null. Missing sequence support can therefore
produce all unknowns. Internal identity values never enter the response.

For the [Linux block stat ABI](https://docs.kernel.org/block/stat.html)
the third and seventh counters measure sectors of 512 bytes. Supported layouts
have 11, 15 or 17 unsigned fields. Each row uses the actual monotonic elapsed
time between reads around a one-second wait. Rates are whole bytes per
second rounded down, with elapsed milliseconds for display. The response
contains only devices with a name and a rate (null or milliseconds, read_bps
and write_bps). No totals. As the [kernel I/O notes](https://docs.kernel.org/admin-guide/iostats.html)
explain, these counters can reset. Matching samples cannot exclude changes
that leave no observable trace between the two reads.
