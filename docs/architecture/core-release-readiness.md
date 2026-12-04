# Core release readiness

**Status: disposable package and local APT trust checks passed; no production channel.** The current Lima development
installer places the binary in `/usr/local/bin` and installs a systemd unit.
Core applies embedded PostgreSQL migrations before it begins serving HTTP.
This path is not a production updater.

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
