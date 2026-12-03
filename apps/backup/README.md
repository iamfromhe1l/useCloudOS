# Backup

Backup is an independently packaged native app. It protects one regular file
from shared storage, keeps encrypted versions in a local restic repository, and
downloads a selected historical version without writing to shared storage.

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
go run ./core/backend/cmd/usecloud app pack "$staging" artifacts/backup-0.1.0.usecloud
```

Install through Store → Install from file under the platform trust policy.
Use explicit development trust settings for an unsigned test package or sign
it using a trusted publisher key for production.

## Use and recover

1. Place a test file in Files and open Backup. Enter its relative path and save.
2. Choose **Back up now**. Edit the file and run a second backup.
3. In **Restore**, select the earlier date and download the restored file.
4. In **Settings**, run an integrity check or export the recovery password.

The repository is `repository/` under the app's persistent data directory.
Copy it to independent storage while no operations are running. Keep the export
separately and protect it as a credential. The generic uninstall retains the app
data by default.

With the copied repository and exported password, recover without useCloudOS:

```sh
restic -r /path/to/repository --password-file /path/to/backup-recovery.txt snapshots
restic -r /path/to/repository --password-file /path/to/backup-recovery.txt dump SNAPSHOT /protected-file > recovered-file
```

## Implementation boundaries

The backend uses the configured shared root in read-only mode and opens regular
files with Linux `openat2`, blocking symlinks and mount crossings. Backup stages
at most 1 GiB before sending file contents to restic. Restore stages a verified
dump before serving it as an attachment. The browser downloads into its own
download location. The service runs backup and check outside the request
lifetime, serializes them with restore, supports cancellation, and reconciles
an operation left running after a restart as interrupted.

This slice has one fixed manual plan and a local app-data repository. Directory
plans, plan editing and multiple plans, destination selection/capacity
preflight, scheduling, folder browsing, selective folder restore, retention,
notifications and detailed progress are deferred. The repository can share
the source's physical disk. A separate copy is needed for disk-loss recovery.
Restore staging has a 35-second time limit to fit the Core gateway response
timeout. File permissions and timestamps are outside this byte-recovery slice.

Run the engine integration test using a verified restic binary:

```sh
USECLOUD_TEST_RESTIC=/absolute/path/to/restic go test -race -v ./apps/backup/backend/...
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
  USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.1.0.usecloud" \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop backup-lifecycle.spec.ts
```

Use the installed Playwright browser, or set `USECLOUD_CHROMIUM` to the
absolute path of a compatible Chromium. The scenario sideloads in Store,
creates a snapshot in Backup, and uninstalls through Settings with the
data deletion checkbox clear. It verifies the registry, gateway and Core
health, then reinstalls and compares the downloaded historical file's bytes.
It removes the app again and leaves the test repository in the disposable
VM. Start with a fresh app-data directory on every run.
