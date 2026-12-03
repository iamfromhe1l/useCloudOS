# Backup

Backup is an independently packaged native app. It protects one file or folder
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
go run ./core/backend/cmd/usecloud app pack "$staging" artifacts/backup-0.2.0.usecloud
```

Install through Store → Install from file under the platform trust policy.
Use explicit development trust settings for an unsigned test package or sign
it using a trusted publisher key for production.

## Use and recover

1. Put a file or folder in Files. In Backup, select its type and enter the
   path relative to shared storage.
2. Select **App storage** or the **Configured backup drive** when available.
3. Choose **Back up now**. In **Restore**, select a date and download the
   file or folder archive. Extract folder archives into a fresh directory.
4. In **Settings**, run an integrity check or export the recovery password.

Existing 0.1.0 plans and snapshots continue to use app storage and restore as
individual files. A plan's source and destination are fixed for this release.
Do not downgrade a new folder or drive plan to 0.1.0. That version
interprets plans as app-storage file backups. Keep copies of the repository
and recovery password before any downgrade.

The built-in repository is `repository/` under the app's persistent data
directory. A configured drive gets one private `usecloud-*` directory when
the plan is saved. The service stores the recovery password in app data
for either destination. Export it before removing the app or moving disks.
Standard uninstall preserves the repository and app data. Even an explicit
app-data purge leaves the external directory alone and removes the app's
local password and plan, so retain the export and protect it.

With a copied repository and exported password, recover without useCloudOS:

```sh
restic -r /path/to/repository --password-file /path/to/backup-recovery.txt snapshots
restic -r /path/to/repository --password-file /path/to/backup-recovery.txt dump SNAPSHOT /protected-file > recovered-file
restic -r /path/to/repository --password-file /path/to/backup-recovery.txt dump SNAPSHOT /protected-directory.tar > recovered-folder.tar
```

## Configure a dedicated backup drive

Install Backup first so the platform creates its service account. Before saving
a plan, mount a dedicated writable filesystem at a fixed, absolute path, for example
`/mnt/usecloud-backup`. Use a mount outside shared storage and app data. The
directory at that mount must be writable by the dedicated
`usecloud-app-backup` service account. Prepare permissions on the dedicated
filesystem only. Backup rejects a path on the same filesystem as the app
data, shared storage, or the mount's parent.

Create an administrator-managed systemd drop-in at
`/etc/systemd/system/usecloud-app-backup.service.d/drive.conf`:

```ini
[Service]
Environment=USECLOUD_BACKUP_MEDIA=/mnt/usecloud-backup
ReadWritePaths=-/mnt/usecloud-backup
```

Run `systemctl daemon-reload` and restart the Backup service after mounting
the drive or changing the drop-in. The app exposes only this configured
choice. It pins an open descriptor to the dedicated repository for each
Restic operation and refuses a missing drive or a replacement without the
plan's repository. No fallback repository is created. After remounting,
restart the service before retrying so systemd reapplies the writable path.
An already configured app-storage plan continues to use its existing repository.

## Implementation boundaries

Sources use Linux `openat2` with symlink and mount-crossing restrictions.
Folder backups preserve regular-file bytes and empty directories. The app
rejects links, nested mounts, special files and unsupported archive names.
Folder restore produces a TAR attachment and leaves extraction to the user.
A staged folder archive is limited to 1 GiB including headers, 10,000 entries
and bounded nesting. This is a file-by-file read of a live directory, so
pause concurrent edits when a consistent application snapshot is needed.

Backup and restore each stage at most 1 GiB in app data. The service allows
one in-flight restore transfer, so overlapping backup and download use at
most 2 GiB of staging space. A download has a two-minute body write deadline,
and its restore preparation has 35 seconds to fit the Core gateway time limit.
A full staging filesystem fails the operation before a partial restore is sent.
Backup and integrity operations run independently of browser requests and
serialize with restore preparation. Interrupted background jobs are reconciled
on restart.

Capacity preflight, plan editing, multiple plans, folder browsing, selective
restore, scheduling, retention, notifications and quantitative progress are
deferred. The app does not manage mounts, partition disks, or discover devices.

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

## Store lifecycle integration test

Use a disposable Debian 13 VM with systemd as PID 1, PostgreSQL, Core, and
the pinned Restic binary. Use the repository's `infra/systemd/cloud-core.service`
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

Build the package as above, then point the development frontend at the VM's Core.
For example, with Core forwarded to local port 18080:

```sh
VITE_API_PROXY_TARGET=http://127.0.0.1:18080 \
  USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.2.0.usecloud" \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop backup-lifecycle.spec.ts
```

Use the installed Playwright browser, or set `USECLOUD_CHROMIUM` to the
absolute path of a compatible Chromium. The scenario sideloads in Store,
creates a snapshot in Backup, and uninstalls through Settings with the
data deletion checkbox clear. It verifies the registry, gateway and Core
health, then reinstalls and compares the downloaded historical file's bytes.
It removes the app again and leaves the test repository in the disposable
VM. Start with a fresh app-data directory on every run.
