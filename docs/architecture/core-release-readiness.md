# Core release readiness

**Status: disposable package and local APT trust checks passed; no production channel.** The current Lima development
installer places the binary in `/usr/local/bin` and installs a systemd unit.
Core applies embedded PostgreSQL migrations before it begins serving HTTP.
This path is not a production updater.

## Read-only About surface

Settings → About identifies the running Core build read-only: version, commit
and build time from `GET /api/v1/version`, a user-activated clipboard copy, and
a contained loading/error state with Retry. It performs no update lookup,
installation or background polling. User and operator guidance is in
[About build info](../operations/about-build-info.md).

Proven at the shell level: unit tests cover the clipboard outcomes and the
loading/error/Retry states; a browser spec covers the same states plus an axe
scan; disposable guests verified the restart boundary between installed and
running builds. These checks identify builds. They do not establish a
production update channel, automatic rollback, or a universal schema migration.

## First supported candidate

Evaluate an offline Core-only `.deb` on a disposable Debian 13 systemd guest,
starting with amd64. A cross-build is not arm64 runtime acceptance. Start with
package inspection without installing: verify architecture and version, archive
paths and ownership, and absence of operator state or install-time network calls.
Do not publish a release or install it on an existing user server at this stage.

The package would own its binary and vendor service unit. Database and application
data, configuration, secrets and local overrides remain outside those artifacts.
[Debian Policy](https://www.debian.org/doc/debian-policy/ch-opersys.html#site-specific-programs)
reserves `/usr/local` for administrator-managed files. No package should replace
the local development binary or silently take over its service override; validate
fresh package-managed installations first and specify a separate migration path.

For public distribution, a signed APT repository with repository-scoped
`Signed-By` is a candidate once the key and release policy are defined.
[apt-secure](https://manpages.debian.org/trixie/apt/apt-secure.8.en.html) verifies
repository metadata, not signatures inside individual packages. Offline release
artifacts require separately authenticated verification before installation.
Do not add a remote repository, key, automatic updates, or privileged UI to
the initial disposable test stage.

## Verified local trust boundary

A disposable Debian 13.8 amd64 guest with APT 3.0.4 used a local `file:`
APT source containing exactly one Core fixture package. APT accepted the
trusted `InRelease` and original archive, and rejected a same-size archive
whose contents did not match the advertised digest. In a separate clean APT
state, an unrelated key in `Signed-By` caused the index refresh and subsequent
install to fail. The successful install left the unit inactive. An explicit
restart and a read-only probe confirmed the fixture build.

This verifies a local chain of repository trust and package integrity, not a
public release, network distribution, signed A→B upgrade, offline package
signature, or rollback. The disposable keys have been destroyed.

For a first supported channel, prefer standard operator-managed APT with a
repository-scoped trust key. Keep publication credentials out of Core, and do
not give a browser request authority to run APT or restart the host. A release
policy still needs a package-managed install format, trusted key provisioning
and rotation, verified repository snapshots, and recovery instructions for
incompatible migrations. Until those are implemented, the UI must not claim
that updates are available from an authenticated production source.

### Signed A→B update in one Debian guest

The [reproducible Debian fixture run](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47486530512) built Core from `d04f64a4dc0d991a9e945441c48fd79e952f62cb`. In an isolated Debian 13 amd64 guest using APT 3.0.4, one repository-scoped test key signed a local APT snapshot for each of the two Core package versions. The first signed install left the service inactive. After it started, the second signed install recorded B on disk while the original A process kept running. An explicit `daemon-reload` and restart started a new process running B; the loopback health and full build-identity checks passed. The PostgreSQL fixture row, applied migration records and registry counts matched before and after the upgrade. The app registry was empty.

This test used same-source fixture builds and a disposable signing key. It does not establish a public source, a schema-changing upgrade, rollback or crash recovery.

### Explicit downgrade with an unchanged schema

The [Debian A→B→A fixture run](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47502022877) used two signed packages built from the same source, `1a052d8610c9aadce884968d10672d04350019f7`. Noninteractive APT refused the downgrade without explicit permission, leaving B installed and running. After the operator explicitly permitted the exact downgrade, A was installed while B kept running. Only a separate service restart started the exact A build. The synthetic PostgreSQL row, migration records and registry counts remained unchanged; the app registry was empty.

This confirms an explicit package downgrade in a same-schema fixture, not rollback of migrations, recovery from interrupted packaging, or a supported downgrade procedure for existing installations.

### Populated registry checkpoint for the signed APT fixtures

The A→B and A→B→A runs above compared registry counts in an empty database.
The shared checkpoint helper in [apt-registry-checkpoints.sh](../../tests/system-debian/apt-registry-checkpoints.sh)
is ready for a future disposable run. It reuses the inert Recovery Example app
shape from the [schema recovery fixture](https://github.com/iamfromhe1l/useCloudOS/blob/c7078c50e9985fc969cb1b9e84e5309cb5d8a049/tests/system-debian/recovery-registry-record.json),
with a synthetic version digest and one recorded grant. The seed requires an
empty disposable `usecloudfixture` registry. The checkpoint compares each full
app record, version identity and grant against the expected populated fixture.

Use this helper at the existing snapshot points in the historical
[signed APT driver](https://github.com/iamfromhe1l/useCloudOS/blob/a3c2ad1116b1d269a7ad99a0cd3abe1d7fae4088/tests/system-debian/signed-apt-fixture.sh#L87).
Stage the helper, both SQL files, comparator and JSON fixture together in the
guest. Source the helper after defining the driver's `psqlq`. Call
`seed_apt_registry` once after A starts and before capturing `state-a`.
Alongside the existing PostgreSQL snapshot comparisons, call
`check_apt_registry` with a distinct JSON filename at each of these points:

| Checkpoint | Expected running Core |
| --- | --- |
| Baseline after the seed | A |
| B installed before restart | A |
| After the restart into B | B |
| A reinstalled after explicit downgrade, before restart | B |
| After the restart back into A | A |

The first three checks apply to A→B. Keep the existing package, PID, build,
migration and PostgreSQL fixture assertions in both runs.

Run `python3 scripts/core-apt-registry-check-test.py` for offline checks of
the guest hook and comparator. These checks detect missing rows and same-count
substitutions of app identity, version, digest and grant. The historical
native conclusions above remain scoped to their recorded runs. **Native
populated-registry A→B and A→B→A are NOT RUN.**

### ARM64 archive inspection

A [native ARM64 runner](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47539591649) built Core from `90982190a1989fd77ad2b6b4c9d3ef68b5f271ae` on Ubuntu. The staging tool produced a disposable Debian package whose arm64 filename and control metadata matched the AArch64 ELF. The extracted binary was byte-identical to the build, the build manifest matched the source, and declaring amd64 for that binary was rejected without creating an output directory. The default amd64 packaging path is unchanged.

This confirms the build and archive layout only. It does not confirm installation, updates or service operation on Debian ARM64.

### Disposable Debian ARM64 runtime

A [separate Debian 13 ARM64 guest](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47548232563) running Linux `6.12.94+deb13-cloud-arm64` installed the same-source fixture with `dpkg` from local read-only media. The guest checked the fixture archive hash and package fields. Installation left the service inactive. An explicit start and restart both served the exact expected build, with a different process after restart. A synthetic PostgreSQL row, applied migrations and empty app registry counts were unchanged.

This confirms installation and restart of a local disposable fixture on Debian ARM64. This local installation run did not use APT.

### Signed local APT cycle on Debian ARM64

A [second Debian 13 ARM64 run](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47560133303) exercised the signed local APT A→B→A cycle on the same-source packages from `90982190a1989fd77ad2b6b4c9d3ef68b5f271ae` with APT 3.0.4. The running process changed only after explicit restart in each direction. Noninteractive APT refused the downgrade without explicit permission; opting in installed the exact earlier version. Synthetic PostgreSQL data and migration records stayed unchanged, and the app registry was empty.

This confirms the same-schema package cycle in a disposable ARM64 guest. It does not confirm updating existing servers, schema rollback, physical NAS compatibility, or public distribution.

### Recovery acceptance

The following operator-only cases use isolated Debian guests and synthetic
data. The three bounded fixture cases below cover controlled restart, a pause
after unpacking and restoration after synthetic schema divergence. An abrupt
interruption during unpack remains unverified.

| Scenario | When not to proceed | Evidence needed |
|---|---|---|
| Package installation interrupted before restart | Do not restart or declare success while package state is incomplete or inconsistent. A healthy old process is not proof of installation. | Record the interruption, package state, running build and health. After completing the intended install in the same fixture, verify package state, restart into the exact expected build, and compare the synthetic data. |
| Restart fails with unchanged schema | Failed startup, a stale build or a healthy response from the wrong process is not success. | Record the controlled failure and diagnostic outcome without credentials. Recover in the same fixture, then verify the exact running build, service health and unchanged synthetic data. |
| Update applies an incompatible schema change | Stop the downgrade path. Replacing the binary does not restore the schema. | In a separate isolated guest restore a verified pre-update database backup. Confirm that the matching pre-update Core starts and that schema, migration records and synthetic application records match the baseline. |

### Controlled same-schema restart recovery on Debian amd64

A [disposable Debian 13 fixture run](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47608618942) installed signed package B over A from the same source, `9cadf5a5d734429eeec42e7a8a24d4c76f758656`. A fixture-only systemd override intentionally failed the next start before Core ran. B remained installed, systemd reported a failed unit with no Core process, the loopback HTTP port refused connections, and the synthetic PostgreSQL snapshot matched the baseline. After removal of that override, an explicit restart in the same guest served the exact B build; the synthetic row, migration records and empty app registry were unchanged.

This verifies manual recovery from that controlled startup failure only. It does not cover interrupted package installation, an application crash during startup, incompatible schema recovery, or a production recovery procedure.

### Resuming after a deliberate package configuration pause

A [disposable Debian 13 amd64 run](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47620816094) used signed packages from `d193536997097221945b9513ff871f8b709bcb12`. APT retrieved the exact B archive from the signed local source. The fixture unpacked B with dpkg but deliberately paused before configuration. The package database showed B as unpacked, not installed, while the original A process remained healthy and the synthetic PostgreSQL snapshot matched the baseline. Configuring only B completed the package installation without changing the running process or test data. After a separate restart, the expected B build was healthy and the snapshot still matched.

This verifies a pause between unpack and configuration for this same-schema fixture. It does not cover a crash during unpack, power loss, or recovery after an incompatible migration.

### Recovery from a synthetic incompatible registry schema

A [two-guest Debian 13 amd64 fixture](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47649642253) used the same Core build from `042792de3edef94618b44cdff52c6460db97c489` throughout. The source guest started with one inert registered app and captured the registry record, column metadata, migration records and a separate test row. It verified a pre-change PostgreSQL dump. A fixture-only rename of the registry column then made that same Core build fail before serving HTTP; its structured diagnostic identified the missing column.

A second guest independently provisioned the database role and restored the verified dump into an empty database. The selected schema and migration records, full normalized application record, app version and test bytes matched the source baseline both before and after the same Core build started healthy. The affected source database was not overwritten.

This verifies a manual restore after simulated schema incompatibility, not an actual shipped migration, automatic rollback, application files, or a supported procedure for existing servers.

## Runtime acceptance

- Verify the artifact, architecture and intended version before applying an
  update. After restart, check both health and the exact running build using
  the [Core build probe](../design/system-updates.md#disposable-host-verification).
- Show a controlled startup failure as a failure, even if a different build
  returns a healthy response. Check journal diagnostics without exposing
  credentials. Establish retry behavior for interrupted packaging operations
  before claiming recovery; any hooks must follow
  [Debian Policy on maintainer scripts](https://www.debian.org/doc/debian-policy/ch-maintainerscripts.html).
- Compare synthetic registry records, application grants, configuration and
  app data before and after updates. Verify downgrade only for explicitly
  compatible schema versions; otherwise require documented backup/restore.
  Replacing the binary does not undo a database migration.

Core updates do not upgrade arbitrary Debian packages, applications or the OS.
