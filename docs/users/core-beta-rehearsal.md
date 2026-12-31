# Check a Core Debian bundle offline

This is a distribution rehearsal for a disposable Debian 13 systemd target.
It builds the existing non-enabled Core fixture, with an empty optional app
set. It does not ship the web desktop, configure accounts or PostgreSQL,
install packages, run Core, apply migrations, sign artifacts or update APT.

## Build and verify

Use a trusted local checkout, Python 3.12+, Git, dpkg tools and the Go
toolchain required by core/backend with its module cache already populated.
Work as an ordinary user. Choose a new output directory on a local filesystem
supporting hard links. Keep temporary space available for the build and the
archive inspector.

```sh
python3 scripts/core-beta.py build out-a --version '0.1.0~beta1' --architecture amd64
python3 scripts/core-beta.py build out-b --version '0.1.0~beta1' --architecture amd64
cmp out-a/manifest.json out-b/manifest.json
cmp out-a/*.deb out-b/*.deb
```

The source is committed HEAD, excluding uncommitted edits. Repeat with
the same Git commit, toolchain, environment and package version. The builder
uses Linux with CGO disabled, stamps the commit time into Core and normalizes
package timestamps. The arm64 option is a cross-build only.

Retain manifest_sha256 from trusted build output separately. Use the verifier
from the trusted checkout, never a script supplied by a bundle. Replace PIN
below with that 64-character value.

```sh
python3 scripts/core-beta.py verify out-a --manifest-sha256 PIN
python3 scripts/core-beta.py preflight out-a --manifest-sha256 PIN
```

The second command is for an explicitly selected disposable target only.
Both verify the exact manifest and the inspected package snapshot, including
ELF architecture, binary digest, package version, commit metadata, unit,
ownership and allowed files. A checksum from the same untrusted source cannot
establish origin. The metadata alone does not prove the running build.

## Read the plan

Preflight reads local evidence without invoking APT, systemctl or a network
probe. It prints blocker codes without file contents, addresses or environment
values. Exit 0 means the requested checks completed without detected blockers,
2 means a blocked plan, 1 means incomplete verification. On 1 check the
manifest pin, offline dependencies and readable system inventory. Never use
this result as install authorization.

- Fresh and upgrade describe the fixture package record only. Equal or older
  candidates, incomplete records, overrides, development installs and
  unmanaged state require separate review. Do not delete or replace data.
- The local rehearsal profile looks for Debian 13, matching systemd and
  PostgreSQL 17 packages, systemd PID 1 and the external fixture environment
  file. It does not read that file, validate database access or infer
  readiness of an external database. Missing configuration blocks startup.
- The probe checks each package destination and its nearest existing
  ancestor if missing, using directory descriptors without following links.
  For DynamicUser it recognizes only the exact absolute or relative link
  from /var/lib/usecloudos-core-fixture to /var/lib/private/usecloudos-core-fixture.
  It checks the target separately. A missing or inaccessible target produces
  private-state-unconfirmed. Do not change permissions to clear this blocker.
- Read-only or redirected package/state parents and less than 258 MiB free
  on any checked filesystem block the plan. This conservative staging budget
  covers the inspector archive and binary maxima only. It cannot size database
  migrations, backups, application data or rollback space.
- Any observed TCP listener on port 8080 blocks the plan, including a running
  previous fixture. The tool does not stop it or assume ownership. Incomplete
  or malformed IPv4 or IPv6 socket inventory fails closed. Host state can change after observation.

Outstanding release gates include authenticated distribution, native boot
and upgrade tests, verified data preservation and recovery, configuration
and migration review. See [Core release readiness](../architecture/core-release-readiness.md).
