# Store archive browser contract

Linux QA only. Use a fresh disposable PostgreSQL cluster on a private Unix
socket as in scripts/ci/core-contracts.sh. Never use an application database.
Build the checked-out Store before running the test. Use the project's Node,
Go and Playwright Chromium versions, or set CHROMIUM_EXECUTABLE_PATH to the
QA Chromium executable. From the repository root with dependencies installed:

```sh
npm run build:shared
npm run build -w @usecloud/core-frontend
bash scripts/ci/store-archive-contract.sh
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

The dedicated Store archive contract workflow runs only on matching
same-repository PRs to main in the public repository. It uses PostgreSQL 16
on Ubuntu 24.04. For local QA pass the absolute PostgreSQL bin directory as
the script's first argument. The script creates its own private cluster,
overrides the database URL, runs the tagged race test and vet, and stops
the cluster on exit. A skipped or undiscovered test fails the job.
Storage frontend and the default Core test suite remain independent.

The filter follows database.Open and all embedded migrations (including
session generation), package inspection, Go workspace and module locks,
npm install inputs (including a future root .npmrc), and the shared and
Core frontend build inputs. Shared source, schema and build configuration
are included. Unrelated stories, manifest test data and other apps do not
trigger this contract by themselves. Keep the workflow paths and SHA-256
in scripts/ci/checks.json synchronized when these inputs change.
