# First installation after a lost response

An administrator reviews a catalog package (or inspects a local package) and
confirms once. If the response is lost, choose **Check installation** in the
same Store tab. After a reload, open the same catalog entry or inspect the
same local package again. The check reads the original receipt even if a
different version is now advertised. It never uploads a package or retries
installation. Selecting a local package for inspection still uses the existing
inspection endpoint.

- Unknown, missing or inaccessible evidence cannot unlock another submission
  through that review. If the reference is lost or Core has no record, check
  Installed applications and ask the administrator to verify before starting
  a new review. Closing the tab loses the local reference.
- Recorded registration and current readiness are separate. A matched package
  can have failed to start. A missing or replaced entry does not imply rollback.
  The displayed registry observation is from the last explicit check.
- A definitive rejection only closes the reservation if no initial registration
  committed. A new installation requires another package review and consent.

## Core contract

Existing admin POST routes for local and catalog installation accept an
optional UUID v4 attempt with the reviewed package SHA-256 digest and explicit
confirmation. Omitting the attempt keeps the legacy contract. An attempt can be
reserved once. Migration 006 stores a Core-only record scoped by administrator,
account incarnation, application, package and UUID. The initial registry and
permission transaction records registration atomically. If the process stops
before that point, an unfinished reservation remains unknown. A later error
cannot replace registered with rejected. This is separate from update history.

GET /api/v1/apps/{id}/install-attempt/{attempt}?digest={sha256} requires the
same administrator. It returns only registered, rejected or unknown in the
result field with no-store. Nonmatching lookups are unknown. No account,
path, token, package bytes or runtime diagnostics are returned by this route.
The browser uses a local digest namespace for the tab reference. That namespace
is not authorization. Web Crypto is available on the documented loopback or
HTTPS origin. If local storage or the secure reference is unavailable, do not
send an untracked request.

## Reproduction

From core/frontend with the repository's locked dependencies and Chromium:

```sh
USECLOUD_RECEIPT_EVIDENCE="$PWD/../../docs/design/evidence/store-install-receipt" \
  npm run visual:test -- tests/store-oci-install.spec.ts --grep 'lost first-install|held registry|denied session' \
  --project=desktop --project=compact --workers=2
```

The four original PNGs show synthetic registration with failed startup after a lost
response, account switch, held lookup, unavailable record and registry recovery.
The fixture checks one POST, exact read scope, keyboard focus and axe. No Engine
or real package installation is involved.

The deadline-desktop-dark.png capture shows a held registry read after the
shared 15-second deadline. The tab retains the attempt reference. A late
response cannot resolve it. An explicit check repeats only the reads.

The PostgreSQL tests use disposable schemas on a test database only. With
USECLOUD_TEST_DATABASE_URL set to that isolated database, run from core/backend:

```sh
go test -race -count=1 ./internal/database ./internal/platform ./internal/gateway ./internal/appmanager ./internal/auth
```
