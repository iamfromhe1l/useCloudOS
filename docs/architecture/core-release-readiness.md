# Core release readiness

**Status: proposed packaging and acceptance scope.** The current Lima development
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
