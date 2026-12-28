# Store archive browser contract

Linux QA only. Use a fresh disposable PostgreSQL cluster on a private Unix
socket as in scripts/ci/core-contracts.sh. Never use an application database.
Build the checked-out Store before running the test. Use the project's Node,
Go and Playwright Chromium versions, or set CHROMIUM_EXECUTABLE_PATH to the
QA Chromium executable. From the repository root with dependencies installed:

```sh
npm run build:shared
npm run build -w @usecloud/core-frontend
: "${USECLOUD_TEST_DATABASE_URL:?disposable PostgreSQL required}"
USECLOUD_STORE_BROWSER=1 go test -tags storebrowser -race -count=1 -v \
  -run '^TestStoreArchiveBrowser$' ./core/backend/internal/apppackage
go vet -tags storebrowser ./core/backend/internal/apppackage
```

Chromium loads the built Store from dist. Playwright forwards the method,
path, origin, content type and body of allowed calls through process pipes
to the Go router. Go logs in through the real synthetic owner login and
attaches that cookie inside the test. The browser receives only the actual
response status, body and content type. No HTTP listener or external fetch
is needed. This covers the UI/API contract, excluding TLS, browser cookie
transport and network behavior.

The test drops the approval reply after a real 204, checks exact readback
and write counts, then replaces the ZIP after a matching review. It restores
the original bytes before revocation, checks an expired historical record,
and verifies both the UI and API after loss of admin role. No runtime is
configured. The temporary schema and catalog are discarded.

For hosted CI, reuse the Storage frontend job's built Core and Chromium
after its browser installation step. Gate on release review UI, backend,
auth, release pins and these test files. Use the Core job's pinned Go setup
and isolated PostgreSQL bootstrap and cleanup for the tagged command only.
Keep existing checks and default Go test discovery unchanged.
