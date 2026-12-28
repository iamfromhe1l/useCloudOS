# Storage overview

Settings → Storage is a read-only view of filesystem usage reported by Core. It
keeps the existing `GET /api/v1/storage/filesystems` query independent of the
optional administrator inventory below.

## Acceptance criteria

- Display each reported mount point and filesystem type separately, with capacity,
  used space, available space and reported usage percentage where meaningful.
- Do not aggregate capacities across mounts: they may refer to the same filesystem.
  Available space can exclude reserved blocks and need not equal capacity minus used.
- Distinguish initial loading, initial unavailable, successful empty response,
  refresh in progress, failed refresh with last known readings, and recovery.
  Refresh and Retry only request fresh readings.
- Keep the Settings entry point responsive, keyboard-operable and accessible in
  light and dark themes. Use existing Design System 3.0 components.
- Do not infer device inventory or physical disk health from capacity. No mounting, formatting,
  disk modification, installation or privileged workflow is in scope.

Capacity covers the configured candidate mount points. See [backend documentation](../development/backend.md).
No physical disk or production host was inspected for this change.

See [browser evidence](evidence/storage-overview/README.md).

## Household-friendly locations (UC-093)

Settings → Storage names the reported paths `/` and `/data` as System space
and Data space. Other reported paths retain their identity under Other space;
the raw path and filesystem type remain visible and available to assistive
technology. The names do not assert that the paths are distinct disks.
A successful nonempty, settled reading without `/data` explicitly says Data
space not reported. No other capacity substitutes for it; there is no such
assertion during a pending, paused or failed read. The successful empty reading
retains its existing separate state. Counts, percentages, order of readings,
refresh and error behavior are unchanged. No per-app limits or disk health
are inferred. See [reviewed synthetic screenshots](evidence/settings-storage-friendly-labels/README.md).

When a read is paused, the action says Waiting… and remains focusable but
inert. First reads explain that storage information is unavailable until the
read resumes; cached values are explicitly last known and unconfirmed, including
cached empty lists. A normal in-progress refresh of cached values identifies
them as last known. Successful empty responses are not labelled missing data
space, and a later successful `/data` record removes the missing-data notice.
The query contract and refetch policy are unchanged; fixture-only online/offline
tests exercise resume and focus.

## Available space and transfer estimates

In Settings → Storage, enter one proposed transfer size. The local estimate
compares it separately with each reported location. It sends no size, lists no
files, and assumes neither write access nor a particular application target.
Clear size returns keyboard focus to the input. The size is not persisted.

- As in the existing display, a GB means 1,024³ bytes. Enter a positive size
  with at most three decimal places. A fractional byte rounds up. Results use
  raw bytes before rounding for display.
- The shortfall or remaining margin uses available bytes, never capacity
  minus used. An exact fit leaves no overhead. At most 10% available triggers
  a local planning caution, including after a proposed transfer. This is a
  display threshold, not a quota or a health classification.
- A zero total, unsafe counts or inconsistent byte totals suppress the
  estimate for that row. Missing or duplicate path identities make the
  reading unusable. Refreshing, paused or failed reads retain past values
  but withhold current cautions and forecasts.
- Device info → Developer mode additionally shows exact byte counts and
  the difference between free and available (total − used − available).
  Its cause is unknown. No device IDs, disk topology, SMART readings, actual
  application placement or write probes are available through this API.

The storage-overview browser suite uses synthetic readings, including a
change from low space to unavailable and then zero available bytes. Set
USECLOUD_STORAGE_EVIDENCE to capture the desktop and compact views.

[Selected browser captures](evidence/storage-capacity/) show the synthetic 10 GB transfer, failed read and Developer mode details.

## Mount mode and location comparison

Settings → Storage uses the optional [Core mount diagnostics](../development/backend.md#storage-mount-diagnostics)
from the existing filesystem read. The access summary pairs each location with
its reported mode and valid available bytes. Read-only warns against saving,
even when a size fits. Read-write says nothing about the current account's
permissions, quotas or ability to complete a transfer. Developer mode adds
the reported mode alongside the path and byte counts without changing access.

Only the comparison on the data row is used, and only when both locations
were reported. One mount may share space. Different mounts may still use
one physical drive. Neither indicates a safe independent backup destination.
Missing, unrecognized and unknown values never become affirmative claims.
Older servers retain capacity planning. No path matching, capacity comparison
or filesystem type is used to guess the relationship.

During refresh, pause or error, the screen withdraws mount conclusions and
estimates until a successful read. Refresh and Retry remain GET-only. There
is no permission check by trial write, disk operation or health diagnosis.

[Browser evidence](evidence/storage-mounts/README.md) covers the Settings
journey on compact and desktop layouts.

## Storage devices (NAS-STORAGE-INVENTORY-V1)

Administrators can open **View devices** without leaving Settings → Storage.
The initial view reads only capacity. The device list has an independent refresh,
a last-read time, a short mount label and an expandable group for virtual devices.
A partition may be part of a listed disk. Never sum these sizes.

A failed refresh preserves last-known rows with a warning. Losing access hides
the rows and clears the cached result. An incomplete reading is distinguished
from a successful empty list. Disk names can be reused between reads.

[Chromium evidence](evidence/storage-inventory/README.md) covers synthetic devices.
The administration boundary is enforced by Core, independently of the control.

## Device layers

In **View devices**, read each row from the named device to the devices it
uses directly. For example, follow dm-0 to md0, then md0 to a partition.
The partition row identifies its parent. These links do not establish RAID
level, health, redundancy, physical independence, or suitability for formatting.

The existing administrator GET can return an optional `backing` map with an
array for every non-partition. Empty arrays mean no direct stack observed.
An older response, a partial or stale reading, or an inconsistent graph shows
**Unknown** instead. Refresh uses the existing read. Access denial removes
the inventory.

Linux checks at most 128 class entries and 256 direct backing links per pass
under the existing sysfs root. Two matching observations must agree on links,
class membership, underlying identity and device attributes. Partition edges
participate in cycle detection. This is a bounded observation, not an atomic
kernel snapshot. Identifiers used to verify links stay within the reader.

[Chromium evidence](evidence/device-layers/README.md)

## Device activity

Administrators open **View devices**, then **Measure activity** below the
device groups. Each click starts one independent sample. Read and write
rates include the per-device interval. Zero means no observed change.
Unknown means no usable measurement. Never add the rows: the same I/O may
pass through a virtual device, a partition and its disk.

Last sample is historical and separate from the inventory reading.
A new measurement replaces previous values. Closing, going offline or
refreshing inventory clears the sample. Access denial clears both lists.
There is no automatic retry, polling or inference about health or capacity.

[Browser evidence](evidence/storage-activity/README.md)
