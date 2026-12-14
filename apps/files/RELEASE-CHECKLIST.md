# Files 0.4 acceptance (historical)

This milestone is a local shared-storage browser. It includes listing and
search, folder history, a direct folder path, upload and cancellation, file
operations with no replacement, plain-text and static image previews, multi-file
copy and ZIP download. Remote roots, recursive copy, Trash and folder uploads
are outside this milestone.

- Install the signed package through Store on a disposable Debian / systemd
  host. Exercise object actions, browser refresh and native service readiness.
- Upgrade from a package built from the accepted 0.3.0 baseline without changing
  storage. Verify the upgraded Store registration and browser element, and
  byte-for-byte access to a file uploaded before the upgrade.
- Confirm a standard user can read and preview files but cannot write. Check
  upload collision handling, dotfiles, pagination, cancellation and private
  native socket routing. Use only synthetic fixtures.
- Run Files Go tests with the race detector, Go vet, native gateway integration,
  Files Vitest, TypeScript/Vite, lint and browser regression at compact/light
  and desktop/dark widths. Keep screenshots from actual browser scenarios.
- Record which tests used synthetic gateway replies and which exercised native
  Core, Store and Files. Record any unverified environment or hardware separately.

## Historical Store upgrade scenario (0.3.0 → 0.4.0)

This historical procedure used the 0.3.0 baseline and 0.4.0 candidate
in an isolated Debian/systemd Core with no Files installation. Do not run this scenario
on a server holding real files. Configure Core and its development proxy as
described in the [developer documentation](../../docs/development/frontend.md).
Generate a fresh test ID with `openssl rand -hex 32`. Configure the disposable
Core's loopback proxy upstream of Vite to serve that ID as the exact plain-text
body (no newline) at `GET /api/files-acceptance-instance`. Configure that proxy
only after confirming its upstream is the fresh test Core. Pass the same ID as
`USECLOUD_FILES_INSTANCE_ID`. The harness checks the loopback URL and marker
before login, then checks the empty app registry before trusting a publisher.
Pass the disposable owner password as `USECLOUD_FILES_PASSWORD` in the local
process environment.
For signed acceptance, sign both packages with the same disposable publisher
key. Set `USECLOUD_FILES_PUBLISHER_RECORD` to its public publisher JSON to
register the key using the authenticated owner and assert verified trust on both
installed versions. Keep the signing key outside the checkout. For HTTPS,
configure the browser to trust the disposable endpoint's certificate, including
for file downloads. Set `USECLOUD_FILES_SCREENSHOT_DIR` to save screenshots
before and after the upgrade.

```sh
USECLOUD_FILES_UPGRADE=1 \
USECLOUD_FILES_INSTANCE_ID="$test_instance_id" \
USECLOUD_FILES_BASE_PACKAGE=/path/to/files-0.3.0.usecloud \
USECLOUD_FILES_PACKAGE=/path/to/files-0.4.0.usecloud \
npm run visual:test -w @usecloud/core-frontend -- --project=desktop files-upgrade.spec.ts
```


## Explicit paired QA replay (0.6.0 → 0.7.0)

Use the same historical browser entry point for the exact signed QA pair.
This is an opt-in replay, not a package build, publication or an update to the
native qualification status below. Do not substitute a current unsigned build,
choose a package from a filename alone, or use a server with real data.

Prerequisites: fresh isolated Debian/systemd Core, empty registry, synthetic
Shared storage, loopback-only proxy and matching disposable instance marker as
above. Both local packages must have been signed by the same disposable
publisher; supply its public record (not the signing key). Use the SHA-256
values from the recorded QA package provenance, not hashes guessed from
filenames. Record the full source commit for each package and Core, the
actual Core version/commit/build_time from its `/api/v1/version` endpoint,
and the unique disposable instance marker. The reported commit may be a
12-digit Git abbreviation; retain the full source SHA in the QA record.
Confirm the test proxy corresponds to that fresh instance, not another Core
running a similar version. The paired test checks the exact reported build
and instance marker before login. No package acquisition or secret handling
is part of this test.

Set the disposable owner password in the local process environment beforehand
(without shell history or logs). With the documented proxy already prepared:

```sh
USECLOUD_FILES_UPGRADE=1 \
USECLOUD_FILES_INSTANCE_ID="$test_instance_id" \
USECLOUD_FILES_BASE_VERSION=0.6.0 \
USECLOUD_FILES_TARGET_VERSION=0.7.0 \
USECLOUD_FILES_CORE_VERSION="$recorded_core_version" \
USECLOUD_FILES_CORE_COMMIT="$recorded_reported_core_commit" \
USECLOUD_FILES_CORE_BUILD_TIME="$recorded_core_build_time" \
USECLOUD_FILES_BASE_PACKAGE=/private/qa/files-0.6.0.usecloud \
USECLOUD_FILES_PACKAGE=/private/qa/files-0.7.0.usecloud \
USECLOUD_FILES_BASE_PACKAGE_SHA256="$recorded_base_sha256" \
USECLOUD_FILES_PACKAGE_SHA256="$recorded_target_sha256" \
USECLOUD_FILES_PUBLISHER_RECORD=/private/qa/publisher-public.json \
npm run visual:test -w @usecloud/core-frontend -- --project=desktop --workers=1 files-upgrade.spec.ts
```

The paired mode pins the uploaded bytes, rejects incomplete or wrong version/
digest inputs, and checks the publisher fingerprint against the public record.
It verifies Store's displayed version, verified publisher and registry digest;
then uploads a synthetic file on the base version. Cancel must submit no update,
retain version/digest, permission grants, effective permissions, update
snapshot and uploaded SHA-256. `files.family` must be absent from the base
and cancelled registry permissions, grants and effective permissions; the
target consent dialog must show it as the only NEW access with its technical
identifier. Confirm must submit exactly one update, show target-version
success, and add exactly `files.family` to requested permissions and grants
while retaining old grants and effective permissions. The new platform grant
does not establish family membership or access to any private folder: the
paired replay does not enroll members or exercise family routes. Show the
target versioned Files element with
the same bytes both through the gateway and browser download. No data purge or
cleanup of an existing installation occurs. Keep the stand disposable.

Optional screenshots use the existing directory parameter and versioned
filenames. Without explicit version/digest parameters the original 0.3.0 →
0.4.0 scenario remains the default; without opt-in it is skipped as before.
The package-free input and grant-delta regression runs independently and through the existing OCI frontend CI job:

```sh
node --test core/frontend/tests/files-upgrade-inputs-check.mjs
```

The local input regression uses opaque synthetic bytes, not signed packages; permission assertions use synthetic registry records.
Passing it or the no-package skip is not proof of a native update. Actual
paired signed Store replay requires the prepared disposable stand and must be
recorded separately.


## Family Files 0.7.0 candidate — BLOCKED

Accepted DS3 main contains Files 0.6.0. The combined Family source reserves
Files 0.7.0 and its matching versioned web component. The former Family
qualification pair 0.4.0 → 0.5.0 is historical and was not run; the 0.4
shared-storage acceptance above remains historical.

- Current candidate signed Debian/systemd clean installation — NOT RUN.
- Dedicated private-root qualification, native membership/rejoin and actual
  user end-to-end acceptance — NOT RUN.
- Future upgrade qualification, accepted DS3 0.6.0 → Family 0.7.0 —
  deferred, NOT RUN. Explicit consent/decline, exact retained versions,
  synthetic data and grants, and Shared storage retention require separate
  acceptance. No upgrade preparation or execution is part of this milestone.

The earlier local PostgreSQL 003→005 migration and actual process-restart
tests and the combined DS3 synthetic browser journeys provide separate
evidence. They do not establish native signed installation or private-root
lifecycle acceptance on this pair. See [family foundation](FAMILY-FOUNDATION.md)
for the domain contract and prerequisites. Physical devices and Backup remain
unqualified. No release or production deployment is implied.
