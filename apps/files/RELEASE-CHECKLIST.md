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
