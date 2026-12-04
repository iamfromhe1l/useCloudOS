# System Updates

Settings → About identifies the running Core build. This is separate from the
Linux host version in Settings → System and from application versions in Store.
It reads the existing `GET /api/v1/version` endpoint when About is opened; no
update lookup, installation or background polling is performed.

The release or development version comes from the running backend. Unrecorded
commit and build time remain explicitly unrecorded, not inferred. On a read error
the rest of About stays usable and Retry only reads that endpoint again.

Before introducing a Core updater, define supported Debian deployments and
release verification, and show that a disposable host can update and report its
health after restarting Core. Keep application updates separate. Recovery
claims must match what the supported deployment layout and data migrations
actually allow. No test should update the owner's server.

## Disposable host verification

Use a Debian test guest with its own PostgreSQL database and test data. After a
separately executed service restart, check that the loopback Core listener is
healthy and serving the requested build, not merely that any build responded:

```sh
python3 scripts/core-build-check.py v0.4.0-rc.1 299a433e11d5
```

The version and commit above are examples; obtain both expected values from the
test build metadata before starting the service. An optional third argument
selects a different loopback port. A nonzero exit means the probe did not
confirm the expected build; it does not restart the service or retry.

This read-only check is neither artifact verification nor proof that schema
migrations can be rolled back. A real update test must also verify persistent
test data, the application registry and the appropriate recovery path. Exercise
the probe without a service install using the loopback fixture:

```sh
python3 scripts/core-build-check-test.py
```

## Verified runtime baseline

On a disposable Debian 13.8 amd64 guest (systemd 257, PostgreSQL 17.12), two
Core binaries built from the same commit, `0c5d4da`, with different version
labels demonstrated the restart boundary: replacing the file alone still
served A; restart and a second restart both served B. Comparing against B
while A was running failed the version check. With the test database
unavailable Core exited and the probe failed. Restoring database connectivity
brought B back. A synthetic notification read via API matched before and
after; the three migration records were unchanged, and the registry was empty.

This test did not install a Debian package, change schemas, exercise a
nonempty app registry, or verify downgrade or crash recovery. It is not a
production update procedure.

For a separate **synthetic test tree**, inspect known layout conflicts before
installing anything in the guest:

```sh
python3 scripts/core-deb-layout-check.py --root /tmp/example-core-fixture
```

The check does not follow symlinks or read file contents. It does not declare
a live host safe for installation or authorize taking over a development unit.

## Verified package fixture

Use `scripts/core-deb-stage.py --fixture-service` only inside a dedicated
Debian test workflow. The fixture package owns only the separate binary under
`/usr/lib/usecloudos-core-fixture` and a static systemd unit. It contains no
maintainer scripts, defaults to loopback, and needs a separate operator-supplied
environment file and database. The default staging package is for archive
inspection only. Neither artifact is a supported production release.

At `a18f72d` on disposable Debian 13.8 amd64 with systemd 257 and PostgreSQL
17.12, an explicit `dpkg` install left fixture A inactive. Starting it without
the required environment file failed. After test configuration, the service
started as an unprivileged user on `127.0.0.1:8080`. Upgrading the package to B
changed the on-disk binary without replacing the process or its reported version.
Only an explicit restart advanced the runtime to B; stop/start confirmed B again.
The two fixture versions were built from the same commit, not a schema upgrade.

A synthetic notification matched byte for byte before and after the package
update and restart; all three applied migration records were unchanged, and the
application registry was empty. Archive bytes and local hashes were checked,
not signatures or repository trust. This does not establish a production update
channel, rollback after schema changes, or crash recovery.
