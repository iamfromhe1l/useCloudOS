# System Updates

Settings → About identifies the running Core build. This is separate from the
Linux host version in Settings → System and from application versions in Store.
It reads the existing `GET /api/v1/version` endpoint when About is opened; no
release-provider lookup or installation is performed. User and
operator guidance for this surface is in
[About build info](../operations/about-build-info.md).

The release or development version comes from the running backend. Unrecorded
commit and build time remain explicitly unrecorded, not inferred. On a read error
the rest of About stays usable and Retry only reads that endpoint again. If a
re-read fails after a successful read, the last confirmed build stays visible but
is marked "Last confirmed build" as not confirmed current, and Copy build info is
hidden so stale data cannot be copied as current. A successful Retry restores
Copy build info and moves focus to it, so a keyboard user keeps their place
instead of losing focus to the page. Retry is activated with the keyboard in a
real browser run and the focus recovery is asserted there. See
[evidence/about-stale-build](evidence/about-stale-build/README.md) for the
captured desktop/compact light/dark matrix covering the confirmed, stale,
recovered, unavailable and focused states.

## Copy build info

The Running Core build section offers one "Copy build info" action. It places
version, commit and build time on the clipboard only when the user activates it;
nothing is copied automatically and no data leaves the shell. Unrecorded fields
are copied as "Not recorded". Outcome is announced in a status region: success, a
blocked-clipboard message when the browser denies access, or a disabled action
labelled "Clipboard unavailable" when the Clipboard API is absent. The action
reuses the Design System PillButton and the same clipboard pattern as Files, so
it adds no dependency and no API change. See
[evidence/about-build-copy](evidence/about-build-copy/README.md) for the captured
desktop/compact light/dark matrix.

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

## Inspect a finished Core archive offline

Use Linux with Python 3 and the existing dpkg-deb tool. Supply the SHA-256
of the **binary**, obtained independently from the expected build. Do not
derive the expected value from the archive being checked.

```sh
python3 scripts/core-deb-inspect.py "$DEB" --version "$VERSION" \
  --architecture amd64 --binary-sha256 "$EXPECTED_CORE_SHA256"
```

The default profile requires exactly the inspection package. For a disposable
service fixture append `--fixture-service`. If built with a manifest, also
append `--fixture-build-commit "$EXPECTED_COMMIT"` (40 lower-case hex digits).
The manifest is required when requested and forbidden otherwise. The verifier
checks the exact control record, ELF64 architecture, binary digest, static
unit and declared manifest version/commit. A successful JSON report has
`signature_checked: false` and a null manifest commit if none was expected.
A mismatch exits nonzero. There is no signature verification, proof of the
binary's embedded version or commit, installation approval or runtime check.

The command snapshots a regular file (up to 130 MiB) in temporary storage,
checks the three-member Debian envelope and uses dpkg-deb only to decode
the control and filesystem TAR streams. Each pass is limited to 60 seconds
and 512 MiB address space per process. Allow temporary storage for the
snapshot and one decoded stream (1 MiB control or 129 MiB data). The binary
limit is 128 MiB. Only exact short paths, owners, modes, regular files and
required directories from staging are accepted. No extraction, maintainer
scripts, links, operator configuration or extra files are allowed. Archive
contents are never executed. This intentionally narrow profile does not
validate arbitrary Debian packages.

Run `python3 scripts/core-deb-inspect-test.py` for offline synthetic cases.
The separate layout checker still handles conflicts in a target tree.

## Verified package fixture

Use `scripts/core-deb-stage.py --fixture-service` only inside a dedicated
Debian test workflow. The fixture package owns only the separate binary under
`/usr/lib/usecloudos-core-fixture`, an optional build manifest beside it,
and a static systemd unit. It contains no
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

### Verify installed vs. running package identity

When building the disposable A and B fixtures, embed a Debian-style version
and the exact full lowercase source commit with the Core build flags. Pass
the same version and commit to the staging utility using `--version` and
`--fixture-build-commit` with `--fixture-service`. The latter flag is optional;
without it the archive does not include `package-build.json`. This manifest
records the supplied build identity; it is not a signature or verification
of the binary.

In the disposable guest, from `core/backend`, run the opt-in acceptance test
against the fixture listener on `127.0.0.1:8080`:

```sh
USECLOUDOS_DISPOSABLE_CORE_RELATIONSHIP=same-build \
  go test -mod=readonly -count=1 -run '^TestLiveFixturePackageIdentity$' ./internal/buildinfo
```

Expect `same-build` after starting A, `different-build` after installing the
separately built B while A remains running, and `same-build` after an explicit
restart into B. In every phase use the version and health probe above to
verify the precise expected running build. The opt-in comparison checks only
the two identities and does not start, install, restart or prove release trust.

The check passed on disposable Debian 13.8 amd64 at `c9719f0`. A and B were
built from the same full source commit with distinct versions, using a
separate PostgreSQL instance.

| Checkpoint                         | Installed | Running         | Comparison        |
| ---------------------------------- | --------- | --------------- | ----------------- |
| After starting A                   | A         | A               | `same-build`      |
| After installing B                 | B         | A, same process | `different-build` |
| After explicitly restarting into B | B         | B, new process  | `same-build`      |

The loopback health and exact version checks passed at each checkpoint, and
one synthetic PostgreSQL record was unchanged byte for byte. systemd warned
that the unit file on disk had changed before the restart. The warning does
not alter the observed build comparison; it belongs in the follow-up
operator procedure. This was a local dpkg fixture with no schema transition,
rollback, or signed APT upgrade. The earlier local APT trust check was a
separate test. The [subsequent signed APT A→B run](../architecture/core-release-readiness.md#signed-ab-update-in-one-debian-guest)
combined repository trust and installed/running build checks in one disposable guest.

A [separate disposable Debian run](../architecture/core-release-readiness.md#explicit-downgrade-with-an-unchanged-schema) also verified an explicit A→B→A package downgrade with same-source builds and no schema changes. The running build changed only after an operator restarted Core. This is not a recovery procedure for incompatible migrations or existing installations.

## Read-only Core update plan (backend milestone)

The authenticated, administrator-only endpoint
`GET /api/v1/system/core-update-plan` extends the existing System diagnostics
without changing About or the version endpoint. It reads the same in-process
build identity. Its current response contract is:

- `running`: the unchanged version/commit/build_time contract.
- `target: null`, `status: "unavailable"`: no verified eligible Core target
  can be established, because no production trusted Core channel exists.
- `applicability: "unknown"` and `compatibility: "unknown"`: no claim about
  version ordering, host/deployment, application or schema compatibility.
- `restart.required_after_install: true` describes a future explicit operator
  restart after successful installation; `restart.pending: "unknown"` makes
  no assertion about any installed-but-not-running build.
- `blocker`: stable code `TRUSTED_CORE_CHANNEL_UNAVAILABLE` and a readable
  explanation; `steps`: a blocked informational checklist with IDs and
  descriptions. No step is executable and no restart is requested.

This milestone deliberately stops at a truthful unavailable plan. The existing
disposable fixture package manifest records claimed installed identity only,
and neither it, APT host updates nor the app catalog is a trusted release
provider. A future supported provider must establish artifact trust, freshness,
exact target, applicability to the running build, deployment and architecture,
database and application compatibility, and recovery prerequisites before any
target is exposed. This is additional roadmap scope.

Acceptance for this backend slice: real authenticated API routing confirms
the running identity and unavailable state; ordinary or unauthenticated
accounts cannot read the administrator plan; non-GET requests cannot run
anything; public version response stays unchanged. No shell process, updater,
APT lookup, download, write to packaging state or service operation is invoked.
Signed update and recovery acceptance remain separate.

## Read-only Core update status in About

Settings → About adds a Core update status section, separate from the running
build and the Store application update workflow. A confirmed administrator
can explicitly select Check Core update status. The request reads only
`GET /api/v1/system/core-update-plan`; there is no release-provider lookup,
polling, automatic retry, APT request, installation or restart.

Before the check the status is unconfirmed. During the read or a paused
connection the UI reports that confirmation is pending. A failed or
unrecognized response shows a retryable unconfirmed status and hides any old
plan. Only the known unavailable contract above is interpreted as
Channel not configured, with the actual running version at the check and
no inferred target. This does not claim the server is up to date.

The existing SessionGate cache identifies the administrator; About does not
make a plan request for an ordinary or unconfirmed principal. While session
confirmation is pending, an existing check button stays focusable but
cannot initiate a read. The backend continues to enforce authorization.
Developer mode in Device info controls technical display only: the running
commit at the check, explicitly unknown applicability, compatibility and
pending restart, and the blocked future checklist. It does not grant access.
The check or retry button retains keyboard focus.

Acceptance is limited to this read-only user workflow, its parser, current
administrator-only backend contract and the synthetic browser cases.
A supported trusted release provider, signed native installation, deployment
compatibility, recovery and update execution are separate future work.
See [browser evidence](evidence/core-update-plan/README.md).

## Offline Core proposal and confirmation

The internal system package supports a synthetic, read-only preparation cycle.
The production About endpoint still uses PlanCoreUpdate and reports no trusted
channel. No production source, installation authority or API is introduced.

PlanCoreUpdateWithEvidence is the internal checklist entry point. Pass nil
for the reviewed proposal on the first call and supply that proposal on the
second call. Only the three preparation steps can become confirmed. Installation,
restart and post-restart verification stay blocked. PlanCoreUpdate uses this
same path without a source. No HTTP input can supply one. Wiring a real source
requires an approved channel verifier, package evidence and transition policy.

1. PrepareCoreUpdate evaluates the channel with the existing trust provider
   and explicit clock. Inspect Channel for missing, malformed, untrusted or
   expired input. A blocked proposal has a stable first Blocker.
2. The installed identity must match the running process exactly. An identical
   target needs no change and a reused version with another commit is blocked.
   Only an independent policy assessment of this exact installed/target pair
   can attest upgrade direction. Never infer ordering from DifferentBuild.
   The provider must bind verified artifact bytes to the trusted target and
   confirm deployment, schema, application compatibility and recovery.
3. Keep the reviewed proposal in trusted memory. ConfirmCorePreparation takes
   a fresh snapshot, time and running identity and repeats all reads. A changed
   channel byte digest, target or artifact digest requires fresh review.
   Confirmed describes equality at this read only. It cannot authorize an
   installation, guarantee future freshness or replace post-restart checks.

Run from the repository root with Go from go.work:

```sh
go test -race ./core/backend/internal/system ./core/backend/internal/buildinfo
go vet ./core/backend/internal/system ./core/backend/internal/buildinfo
```

The adapter tests exercise synthetic decisions only. They do not establish
a signing policy, inspect Debian packages or exercise APT or registry recovery.

## Compare a package-only copy with two offline service fixtures

Before reviewing a transition, an operator may need to establish which
previous archive still corresponds to the files in a disposable fixture.
The fresh-layout check rejects an existing installation by design. The
single-archive inspector does not compare it with another build or a copy
of package files. Use this comparison on an isolated Linux workstation
with Python 3 and the existing dpkg-deb decoder.

Supply a **static, trusted, package-only copy** in a private temporary
directory. Never point the command at a live system, mutable tree or mount
hierarchy. The absolute directory must contain exactly these staged files
and their parent directories (0755), with no extra entries or links.

- usr/lib/usecloudos-core-fixture/cloud-core (0755)
- usr/lib/usecloudos-core-fixture/package-build.json (0644)
- usr/lib/systemd/system/usecloudos-core-fixture.service (0644)

Use observed version and full commit values for the process and installed
package separately. Supply the previously retained installed archive and
the proposed archive. Both must be service fixtures with build metadata.
Obtain the two expected binary hashes independently of those archives.
Do not include environment files, keys, database contents or other operator
state. No process, package manager database or service is queried.

```sh
python3 -I scripts/core-deployment-check.py \
  --layout-root "$PACKAGE_COPY" --architecture amd64 \
  --running-version "$RUNNING_VERSION" --running-commit "$RUNNING_COMMIT" \
  --installed-version "$INSTALLED_VERSION" --installed-commit "$INSTALLED_COMMIT" \
  --installed-archive "$PREVIOUS_DEB" --installed-binary-sha256 "$PREVIOUS_BINARY_SHA256" \
  --candidate-version "$TARGET_VERSION" --candidate-commit "$TARGET_COMMIT" \
  --candidate-archive "$TARGET_DEB" --candidate-binary-sha256 "$TARGET_BINARY_SHA256"
```

The command reuses the bounded archive inspector twice. Each archive digest
covers the same temporary snapshot as both decoder passes. The installed
binary must match the independent hash. Its unit and manifest must exactly
match the staged bytes. Archive ownership is checked by the inspector.
Copy ownership, mount boundaries, host overrides, package-manager ownership
and the freshness of operator observations are outside this comparison.

An invalid identity, refused archive or unexpected layout exits nonzero
without a report. A running/installed mismatch, same version with another
commit, repeated identity with different binary bytes, or already installed
build returns a report and exits 1. Exit 0 means only that the supplied
observations agree and identify distinct versions. Either direction is
possible. The diagnostic JSON is local to this command. No Core API consumes
it. The standalone inspector keeps its existing output.

Keep the prior archive digest with the independent recovery notes. An
archive cannot establish a restorable database, matching migrations,
application records or file backups. Require separate evidence from the
[recovery acceptance checklist](../architecture/core-release-readiness.md#recovery-acceptance).
The command cannot attest signature trust, the embedded build identity,
deployment, transition direction, compatibility or recovery. It supplies
no preparation provider or approval flags. Installation stays unauthorized.

Run `python3 -I scripts/core-deployment-check-test.py` for deterministic
synthetic CLI tests. They create inert bytes in temporary directories,
decode them offline and never execute an archive member.
