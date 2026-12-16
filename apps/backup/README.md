# Backup

Backup is an independently packaged native app. Each plan protects a file or folder
from shared storage and keeps encrypted versions in a local restic repository.
Recovery downloads a historical file or a TAR archive of the selected folder.

## Install and package

On the Linux target, install restic **0.20.0** in `/usr/local/bin/restic` before
installing the app. Download the correct `linux_amd64` or `linux_arm64` binary
and its checksum list from the [restic 0.20.0 release](https://github.com/restic/restic/releases/tag/v0.20.0).
Verify the corresponding compressed file against `SHA256SUMS` before
decompressing it. For independent provenance verification, verify
`SHA256SUMS.asc` with the release signing key documented by restic.
Restic is licensed under BSD-2-Clause and distributed separately from the app.

From the repository root, with Go 1.27 and workspace npm dependencies installed:

```sh
npm run build:shared
npm run build -w @usecloud/backup
staging="$(mktemp -d)"
mkdir -p "$staging/frontend" "$staging/backend" artifacts
cp apps/backup/manifest/manifest.yaml "$staging/manifest.yaml"
cp -R apps/backup/frontend/dist/. "$staging/frontend/"
GOOS=linux go build -o "$staging/backend/backup-service" ./apps/backup/backend/cmd/backup-service
go run ./core/backend/cmd/usecloud app pack "$staging" artifacts/backup-0.16.0.usecloud
```

Install through Store → Install from file under the platform trust policy.
Use explicit development trust settings for an unsigned test package or sign it
using a trusted publisher key for production.

## Use and recover

1. Put a file or folder in Files. Use **Add plan** in Backup and supply
   its path relative to shared storage. A plan name is optional.
2. Select **App storage** or **Configured backup drive** when available.
3. Select the intended plan, then choose **Back up now**. In **Restore**,
   select a date and download the file or folder archive. For a folder snapshot,
   open a subfolder in **Snapshot contents** and download an individual file
   if needed. Extract full folder archives into a fresh directory.
4. In **Settings → Backup repository**, run the selected plan's integrity
   check or export its recovery password. The check reads all stored data
   packs with Restic and does not run a trial restore. The latest outcome
   and its start time come from the plan's Activity history and survive
   service restarts. Keep each password export with the matching repository.

Backup 0.3.0 lists the existing 0.1/0.2 plan automatically. It leaves that
plan's state, history, recovery password and repository at their original
paths. Previously saved points retain their original file or TAR format.
The old unscoped API continues to address this original plan. New plans use
independent private directories at `plans/<plan-id>/` under app data. A
local repository lives at `repository/` within its plan directory. A
configured drive gets a separate private `usecloud-*` repository for each
plan. Older packages cannot list or operate on the new plan directories,
although the original plan remains accessible to the release that created it.

Standard uninstall preserves plan data. Even explicit app-data purge leaves
external repositories alone and removes their local passwords and plans. Export
each password first and keep it somewhere secure.

## Portable Restic smoke runner

`scripts/backup-restore-smoke.mjs` is a tool-level smoke check, not the
backup-restore-qa acceptance and not a useCloudOS end-to-end test. It runs one
real Restic backup and restore cycle against a user-provided, explicitly
verified Restic 0.20.0 binary inside a unique temporary root that it creates
and removes itself. It never installs Restic, never uses the network, and
spawns the binary without a shell. The application-level Linux coverage remains
`TestBackupRecovery` in the Go backend.

The runner accepts only an absolute binary path and pins version 0.20.0. It
creates isolated source, repository, restore, cache and config directories and
a one-time repository secret that is never logged. It verifies the restored
file list, bytes and SHA-256 against synthetic text and nested binary fixtures,
that the source is unchanged, that a wrong password is rejected, that missing or
modified files are rejected, and that a second backup runs without conflict.

```sh
# Already verified binary:
node scripts/backup-restore-smoke.mjs --restic /absolute/path/to/restic

# Official binary with published checksum, verified before use:
node scripts/backup-restore-smoke.mjs \
  --restic /absolute/path/to/restic \
  --restic-sha256 <sha256-from-restic-SHA256SUMS>

# Unit tests with a stubbed restic (no binary required):
node --test scripts/backup-restore-smoke-test.mjs
```

Without an available verified binary, report the live run as NOT RUN; the
stubbed unit tests still apply. Repeat the live run twice when a binary is
available; each run uses its own unique temp root.

## Recover without useCloudOS

Choose a saved version in **Restore** and download its **Recovery kit**.
The guide lists the snapshot ID, backup start time and stored format. Keep
a complete copy of the plan’s repository and export its recovery password
separately from **Settings**. Keep those materials private.

Before copying, pause the selected plan's schedule, then wait for its active
backup or maintenance operation to finish. Do not start a manual backup or maintenance operation
against that repository until the copy is complete. Copy the complete
repository directory rather than just its snapshot files.

For an administrator with access to app data, use the plan ID from the
exported password filename to locate `plans/<plan-id>/state.json` for a new
plan. The original default plan uses the root `state.json`. App storage
uses the `repository/` directory beside that state file. On a configured
backup drive, the state's `mediaId` names the corresponding `usecloud-*`
directory on that drive. Keep the matching copy and password private.

Run the guide on a trusted machine with Restic in a clean working directory.
It reads the selected snapshot and writes recovered data to a new directory.
Folder guides also list and extract the TAR inside that directory. The guide
can be exported from saved history even if the repository is offline. The
full repository check is a separate diagnostic: damage in a different
snapshot does not have to block recovery of the selected version.

## Run a trial restore

In **Restore**, choose a restore point and select **Run trial restore**.
Backup stages the stored file or folder TAR within the existing restore
limits and checks the recorded size. For folders, it reads the entire
archive, including file contents and TAR framing, and checks the entry
types, paths, directory tree, and archive terminator. It reports bytes
read and the number of files and directories inside the archive.

The check uses temporary storage on this server. Backup discards the
staged file without extracting the archive or changing the source or
repository. The result applies to the current server. The usual browse
and download actions remain available.

## Review restore readiness

Backup saves the latest trial attempt for each tested snapshot. In **Restore**,
the selected version shows its own status and when the attempt started.
A trial left running when the service restarts is recorded as interrupted.
Earlier trials that ran before this version have no saved result.

Open **Restore readiness** for all plans. It shows the most recent successful
backup, the latest trial attempt and the next scheduled backup or manual mode.
The overview marks a trial for a different version explicitly. A passed trial
records what could be read on this server at the time of the test.

## Schedule a plan

In **Settings**, choose **Every 6 hours**, **Every 12 hours**, **Daily** or
**Weekly** for the selected plan and save. New and upgraded plans start in
**Manual only**. The interval begins when you save a new cadence, and runs in
elapsed hours (24 hours for Daily, 168 for Weekly). The app shows the next time
in your browser's local time. Manual backups leave the schedule in place.
Switching to **Manual only** clears the saved frequency and lets active work
finish. Use **Pause schedule** to keep the chosen frequency while stopping
new scheduled runs. Manual backups and restores are still available, and
active operations finish normally. **Resume schedule** sets the next run one
full interval from when you resume. Intervals missed during the pause are
not replayed. **Restore readiness** shows which schedules are paused.

Change **Plan name** in Settings to rename the selected plan. A blank name
uses the source path as its display name. The source, repository, recovery
password and history stay linked to the same plan.

Backup checks due plans while its service is running. A due plan waits while
another operation uses the shared repository operation slot. Once a due time
is a full interval old, Backup records a skipped run in **Activity** and resumes
at the next future boundary. Several expired intervals produce a single skip
record. Backup saves the next due time with the running job before copying,
so a service restart marks the job interrupted and does not retry that
same scheduled run. Use **Back up now** to retry sooner. Scheduled backups use
the same source, destination and capacity checks as manual backups.

## Preview retention for a plan

In **Settings → Retention preview**, select **Keep all** or **Keep latest**
with a count from 1 to 1000, then save the policy. Existing and new plans
start with **Keep all**. The preview includes each distinct successful
restore point recorded by the selected plan. It follows the order in which
Backup records successful backups, and always keeps the most recent point
when one exists. The preview uses plan history and can be viewed without
connecting the backup drive. Select **Validate retention preview** to compare
the saved preview with the snapshot IDs listed by the repository. Backup
reports which points were present or missing at the time of validation. This
check does not read or verify snapshot contents. Repeat validation after the
plan policy or Activity changes. If the repository is unavailable, treat the
preview as unverified.

Saving a policy updates the preview. All restore points remain available
through **Restore**, including points shown as eligible for removal.

## Configure a dedicated backup drive

Install Backup first so the platform creates its service account. Before saving
a plan, mount a dedicated writable filesystem at a fixed, absolute path, for example
`/mnt/usecloud-backup`. Use a mount outside shared storage and app data. The
directory at that mount must be writable by the dedicated
`usecloud-app-backup` service account. Prepare permissions on the dedicated
filesystem only. Backup rejects a path on the same filesystem as the app data,
shared storage, or the mount's parent.

Create an administrator-managed systemd drop-in at
`/etc/systemd/system/usecloud-app-backup.service.d/drive.conf`:

```ini
[Service]
Environment=USECLOUD_BACKUP_MEDIA=/mnt/usecloud-backup
ReadWritePaths=-/mnt/usecloud-backup
```

Run `systemctl daemon-reload` and restart the Backup service after mounting the
drive or changing the drop-in. The app exposes only this configured choice.
It pins an open descriptor to the dedicated repository for each Restic operation
and refuses a missing drive or a replacement without the plan's repository. No
fallback repository is created. After remounting, restart the service before
retrying so systemd reapplies the writable path. An already configured
app-storage plan continues to use its existing repository.

## Implementation boundaries

Sources use Linux `openat2` with symlink and mount-crossing restrictions.
Folder backups preserve regular-file bytes and empty directories. The app
rejects links, nested mounts, special files and unsupported archive names.
Full-folder restore produces a TAR attachment and leaves extraction to the user.
A staged folder archive is limited to 1 GiB including headers, 10,000 entries
and bounded nesting. This is a file-by-file read of a live directory, so
pause concurrent edits when a consistent application snapshot is needed.

Backup and restore each stage at most 1 GiB in app data. The service allows
one in-flight restore transfer, so overlapping backup and download use at
most 2 GiB of staging space. A download has a two-minute body write deadline,
and its restore preparation has 35 seconds to fit the Core gateway time limit.
Before staging, Backup checks available blocks on the app-data filesystem.
It measures directory TAR size without copying the source payload, and reads
the saved file or TAR size from Restic metadata for restores. For a backup,
it also checks the selected repository filesystem. If staging and repository
share a filesystem, the budget covers both writes.

The repository check budgets the uncompressed staged size plus 64 KiB of
headroom. Compression and deduplication can reduce actual usage. The estimate
does not reserve blocks or account for every filesystem's quota policy.
If another writer or a quota consumes space after the check, Backup reports
the location of the write failure. A failed backup does not advertise a new
restore point, and a failed restore preparation does not send a partial file.
Backup and integrity operations run independently of browser requests and
serialize with restore preparation across all plans. One prepared restore
may download concurrently with a backup. The app supports up to 32 fixed
plans. Interrupted background jobs are reconciled
on restart.

During a copy, Backup shows how many bytes the Restic input pump has read from
the staged file. Preparation and snapshot confirmation show activity
without an estimated percentage.

Plan deletion, changing an existing plan’s source or destination, multi-file selection, automatic cleanup,
notifications are deferred. The app does not manage mounts, partition disks, or discover devices.

Run the engine integration test using a verified restic binary:

```sh
USECLOUD_TEST_RESTIC=/absolute/path/to/restic go test -race -v ./apps/backup/backend/...
```

For the isolated drive integration test, use a disposable mount at
`USECLOUD_TEST_MEDIA` and the verified Restic binary. The test creates and
removes its own uniquely named repository. The mount must be on a different
filesystem from the test data, source, and parent. For example, from a
Linux build environment with Docker:

```sh
test_dir="$(mktemp -d)"
CGO_ENABLED=0 go test -c -o "$test_dir/backup.test" ./apps/backup/backend/cmd/backup-service
docker run --rm --network none --tmpfs /media:rw,mode=0700,size=64m \
  -v "$test_dir/backup.test:/backup-test:ro" \
  -v "/absolute/path/to/restic:/restic:ro" \
  -e USECLOUD_TEST_MEDIA=/media -e USECLOUD_TEST_RESTIC=/restic \
  debian:13-slim /backup-test -test.v -test.run TestBackupToMountedMedia
```

Folder browsing and selective downloads stage the existing TAR under the same
restore size, concurrency, cancellation and preparation-time limits. The
browser lists at most 100 entries per page. Each page or file request reads the
requested historical snapshot again and releases staging when it completes.
Selective download exposes regular files as attachments. It never writes
into the shared source or expands archive members on the server.

## Store lifecycle integration test

Use a disposable Debian 13 VM with systemd as PID 1, PostgreSQL, Core, and the
pinned Restic binary. Use the repository's `infra/systemd/cloud-core.service`
so systemd provisions the default state parent. Give Core fresh registry and
app-data directories.
For an unsigned test package, enable `CLOUD_CORE_DEV_AUTH=1` and
`CLOUD_CORE_ALLOW_UNSIGNED_EMBEDDED=1` only in that VM and expose Core through
a loopback listener or tunnel. For a forwarded VM connection, configure a
disposable owner password with `CLOUD_CORE_BOOTSTRAP_PASSWORD`, allow HTTP
cookies with `CLOUD_CORE_SECURE_COOKIE=0` on the isolated tunnel, and pass the
password to Playwright in `USECLOUD_BACKUP_PASSWORD`. The test refuses to
proceed if Backup is already installed.

Create the source in the VM's shared storage root before running the test:

```sh
printf '%s' 'Backup lifecycle fixture' > /data/shared/backup-lifecycle-fixture.txt
chmod 0644 /data/shared/backup-lifecycle-fixture.txt
```

Build the package as above, then point the development frontend at the VM's
Core. For example, with Core forwarded to local port 18080:

```sh
VITE_API_PROXY_TARGET=http://127.0.0.1:18080 \
  USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.5.0.usecloud" \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop backup-lifecycle.spec.ts
```

Use the installed Playwright browser, or set `USECLOUD_CHROMIUM` to an absolute
path to a compatible Chromium. The scenario sideloads in Store, creates a
snapshot in Backup, and uninstalls through Settings with the data deletion
checkbox clear. It verifies the registry, gateway and Core health, then
reinstalls and compares the downloaded historical file's bytes.
It removes the app again and leaves the test repository in the disposable VM.
Start with a fresh app-data directory and registry on every run.

## Multiple-plan upgrade integration test

On the same disposable systemd/Core setup, start with an empty Backup registry
and no existing app data. Use the verified Restic binary and the original
Backup 0.2.0 package alongside the newly built 0.3.0 package. Create the
fixtures in the VM's shared storage root before the browser run:

```sh
printf '%s' 'Legacy plan fixture' > /data/shared/legacy.txt
printf '%s' 'Second plan fixture' > /data/shared/second.txt
printf '%s' 'Third plan fixture' > /data/shared/third.txt
chmod 0644 /data/shared/legacy.txt /data/shared/second.txt /data/shared/third.txt
```

Set `USECLOUD_BACKUP_PASSWORD` for the disposable owner as above, then run:

```sh
VITE_API_PROXY_TARGET=http://127.0.0.1:18080 \
  USECLOUD_BACKUP_LEGACY_PACKAGE="$PWD/artifacts/backup-0.2.0.usecloud" \
  USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.3.0.usecloud" \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop backup-plans.spec.ts
```

This scenario installs and backs up with 0.2.0, upgrades in Store, restores its
original bytes, and creates and restores two distinct additional plans. It
leaves the disposable installation and its three plans available for inspection.

## Snapshot browsing integration test

Use a fresh disposable Debian/systemd and Core setup as above. Create two folder
plans inside the guest:

```sh
mkdir -p /data/shared/alpha/nested /data/shared/beta/empty
printf '%s' 'Alpha snapshot fixture' > /data/shared/alpha/nested/sample.txt
printf '%s' 'Beta snapshot fixture' > /data/shared/beta/sample.txt
```

Set `USECLOUD_BACKUP_PASSWORD` for the disposable owner as above, and point the
frontend at Core:

```sh
VITE_API_PROXY_TARGET=http://127.0.0.1:18080 \
  USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.4.0.usecloud" \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop backup-snapshot-browse.spec.ts
```

The browser installs Backup from the Store, creates two folder plans, opens a
nested folder and an empty folder, downloads same-named files with different
bytes from their respective snapshots, and confirms the full TAR download.

## Constrained-filesystem integration tests

With a verified Restic binary, Linux, and Docker, verify separate staging and
destination filesystems, plus an actual ENOSPC during restore staging:

```sh
test_dir="$(mktemp -d)"
CGO_ENABLED=0 go test -c -o "$test_dir/backup.test" ./apps/backup/backend/cmd/backup-service
docker run --rm --network none \
  --tmpfs /stage:rw,mode=0700,size=8m --tmpfs /media:rw,mode=0700,size=4m \
  -v "$test_dir/backup.test:/backup-test:ro" \
  -v "/absolute/path/to/restic:/restic:ro" \
  -e USECLOUD_TEST_STAGE=/stage -e USECLOUD_TEST_MEDIA=/media -e USECLOUD_TEST_RESTIC=/restic \
  debian:13-slim /backup-test -test.v -test.run TestBackupAndRestoreOnSmallFilesystems
```

For the browser smoke test, use only the new disposable Debian/systemd VM.
Before starting Core, mount an 8 MiB tmpfs on the VM's app data root. With the
default app data path, prepare these fixtures inside the guest:

```sh
mkdir -p /var/lib/usecloud/data /data/shared/folder
mount -t tmpfs -o size=8m,mode=0751 tmpfs /var/lib/usecloud/data
truncate -s 12M /data/shared/oversize.bin
dd if=/dev/urandom of=/data/shared/folder/sample.bin bs=1024 count=512 status=none
```

With the guest running and the disposable owner's password in
`USECLOUD_BACKUP_PASSWORD`, run the following:

```sh
VITE_API_PROXY_TARGET=http://127.0.0.1:18080 \
  USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.5.0.usecloud" \
  USECLOUD_BACKUP_SPACE_CASE=backup \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop backup-capacity.spec.ts
```

This scenario installs Backup from the Store, rejects oversized sources, and
creates a smaller folder backup. For the `restore` phase, fill the disposable
tmpfs until 128 KiB of free space remains, then run the same spec with
`USECLOUD_BACKUP_SPACE_CASE=restore`. For recovery verification, remove only
the test filler, and run the spec with `USECLOUD_BACKUP_SPACE_CASE=recovered`
and `USECLOUD_BACKUP_FIXTURE_SHA256` set to the source fixture's SHA-256.

## Schedule integration test

Use a new disposable Debian/systemd VM with Core and Restic as described above.
Create both fixtures in its shared storage:

```sh
printf '%s' 'Scheduled backup fixture' > /data/shared/scheduled.txt
printf '%s' 'Manual backup fixture' > /data/shared/manual.txt
chmod 0644 /data/shared/scheduled.txt /data/shared/manual.txt
```

Set the disposable owner's password as above, then run the setup phase:

```sh
export VITE_API_PROXY_TARGET=http://127.0.0.1:18080
export USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.6.0.usecloud"
USECLOUD_BACKUP_SCHEDULE_CASE=setup \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop backup-schedule.spec.ts
```

The setup phase installs Backup via Store, saves a 6-hour schedule, and manually
runs a second plan. Right after setup, advance only the clock of the isolated
guest by 6 hours, then run the verification phase:

```sh
USECLOUD_BACKUP_SCHEDULE_CASE=due \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop backup-schedule.spec.ts
```

Verify that there is exactly one scheduled success, compare the restored bytes,
and confirm that the second plan still has only a manual backup. Restart
`usecloud-app-backup` inside the VM, and rerun the verification phase to confirm
that completed intervals are not repeated.

## Scheduled failure reporting

Backup records scheduled failures in the selected plan's **Activity**. The saved
schedule advances at job start. Service restarts preserve failure records and do
not repeat that interval.

Delivering to Control Center requires platform integration for native background
services. HostContext v1 exposes `notifications.push` to open application web
components via [AppHost](../../core/frontend/src/widgets/app-host/AppHost.tsx).
The [Core notification handler](../../core/backend/internal/platform/http.go)
requires an authenticated user with notification permission and the app's
`notifications.send` grant. Backup requests shared storage read and background
execution. The [native runtime contract](../../docs/apps/backend.md) provides app
sockets for inbound Core requests and app data, and has no authenticated
service-to-Core notification endpoint.

The current notification endpoint inserts one row per accepted POST. Its
message-only request has no field for an idempotency key. Future background
delivery requires a supported app identity, explicit capability approval, and
persistent deduplication by job. Notification text should contain a generic
failure summary and guidance to open Backup Activity.

To exercise the current boundary, use the schedule integration setup above with
a package built from the current checkout. After setup, move the disposable
guest's `scheduled.txt` fixture outside shared storage, advance only the guest's
clock by 6 hours, and run:

```sh
USECLOUD_BACKUP_SCHEDULE_CASE=failed \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop backup-schedule.spec.ts
```

The browser confirms one scheduled failure in Activity and an empty Control
Center notification list on the new VM. A test POST using the disposable owner's
authenticated session confirms that Core rejects the request for Backup's current
grant. Restart `usecloud-app-backup` in the VM and rerun the failure phase to
confirm that one failure record remains.

## Retention validation integration test

On a new disposable systemd/Core guest with Restic. Create the fixture
`/data/shared/validation.txt` with any small readable text, then run the scenario
against the guest with the current package:

```sh
export VITE_API_PROXY_TARGET=http://127.0.0.1:18080 \
  USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.9.0.usecloud" \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop --reporter=list backup-retention-validation.spec.ts
```

Install Backup via Store, verify the offline and validated previews, change the
policy, take a second backup, and verify again. Use `USECLOUD_BACKUP_SCREENSHOTS`
to capture the desktop and compact previews.

## Integrity result integration test

On a new disposable Debian/systemd guest with Core and Restic, create
`/data/shared/integrity.txt` with small readable fixture content. Build the
current package and run the two phases through the browser:

```sh
export VITE_API_PROXY_TARGET=http://127.0.0.1:18080
export USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.10.0.usecloud"
USECLOUD_BACKUP_INTEGRITY_CASE=setup \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop --reporter=list backup-integrity.spec.ts
# Inside the guest: systemctl restart usecloud-app-backup
USECLOUD_BACKUP_INTEGRITY_CASE=restart \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop --reporter=list backup-integrity.spec.ts
```

The first phase installs through the Store, checks the repository, and creates a
second plan. The second confirms that the original result is still visible and
that the second plan remains unchecked. Set `USECLOUD_BACKUP_SCREENSHOTS` to save
both views.

## Trial restore integration test

On a new disposable Debian/systemd VM with Core and Restic, create the following
fixture in shared storage:

```sh
printf '%s' 'Trial fixture' > /data/shared/trial.txt
chmod 0644 /data/shared/trial.txt
```

Build the current package and run the Store and Restore scenario:

```sh
VITE_API_PROXY_TARGET=http://127.0.0.1:18080 \
  USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.11.0.usecloud" \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop --reporter=list backup-trial-restore.spec.ts
```

Set `USECLOUD_BACKUP_SCREENSHOTS` to capture the results in both layouts.

For the folder browser scenario, create these fixtures inside the guest and use
the current package on a new VM:

```sh
mkdir -p /data/shared/trial-folder/nested /data/shared/trial-folder/empty
printf '%s' 'Trial fixture' > /data/shared/trial-folder/nested/trial.txt
```

```sh
VITE_API_PROXY_TARGET=http://127.0.0.1:18080 \
  USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.12.0.usecloud" \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop --reporter=list backup-folder-trial.spec.ts
```

## Restore readiness integration test

On a new disposable Debian/systemd VM with Core and Restic, create
`/data/shared/readiness.txt` with a small readable fixture. Build the current
package and run these phases:

```sh
export VITE_API_PROXY_TARGET=http://127.0.0.1:18080
export USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.13.0.usecloud"
USECLOUD_BACKUP_READINESS_CASE=setup \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop --reporter=list backup-readiness.spec.ts
# Inside the guest: systemctl restart usecloud-app-backup
USECLOUD_BACKUP_READINESS_CASE=restart \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop --reporter=list backup-readiness.spec.ts
```

## Plan management integration test

On a new disposable Debian/systemd VM with Core and Restic, create
`/data/shared/management.txt` with the content exactly `Plan management fixture`
and no trailing newline. Build the current package and run:

```sh
export VITE_API_PROXY_TARGET=http://127.0.0.1:18080
export USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.14.0.usecloud"
USECLOUD_BACKUP_MANAGEMENT_CASE=setup \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop --reporter=list backup-plan-management.spec.ts
# Advance only the disposable guest's clock by eight hours, then restart usecloud-app-backup there.
USECLOUD_BACKUP_MANAGEMENT_CASE=restart \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop --reporter=list backup-plan-management.spec.ts
```

## Recovery kit integration test

On a disposable Debian/systemd VM with Core and Restic, create
`/data/shared/recovery.txt` with a small readable fixture. Build the current
package and install it through the browser scenario:

```sh
VITE_API_PROXY_TARGET=http://127.0.0.1:18080 \
  USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.15.0.usecloud" \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop --reporter=list backup-recovery-kit.spec.ts
```

The Go tests execute the exact exported instructions for a file and a folder in a
new working directory with a repository copy and separate password, without Core.
