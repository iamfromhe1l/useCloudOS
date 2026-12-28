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

The same process also opens Recipes → Jellyfin before the archive journey.
The first explicit GET exercises the embedded upstreamlock snapshot and the
Store's exact decoder. The UI distinguishes a metadata match from provenance,
a package or placement. The bridge drops a second actual 200 after server
processing and revokes the synthetic session. Only explicit Retry requests
the third GET (401). A fresh login precedes the archive steps. After the
existing role downgrade and reload, the ordinary user has no evidence action
and the router denies direct access (403). The test checks for unexpected
installs, jobs and Jellyfin approvals. No Jellyfin image or registry call,
recorded response, network listener or browser cookie delivery is involved.

The pipe requires and forwards the browser's exact jellyfin-build-v1
Accept header on every check, including Retry. Chromium expands Build sources
and compares the visible pins and all four blocker groups with the protected
response. Loss and denial must remove the project section. For each Jellyfin GET
the Go test also requests the other representation directly on the same
protected router and session. Only the original reply goes to Chromium.
Both representations must agree on authorization, the official snapshot
and cache boundaries. Only the explicit jellyfin-build-v1 response may
include projectBuild. Its source pins and ordered 16 blockers are checked
against independent constants. Neither representation authorizes a build.

In Store Recipes, Chromium expands Syncthing and presses Check evidence.
Chromium must request the syncthing-review-v2 profile explicitly. Go also
probes application/json using the same session. Only the real profiled
response reaches the page. The test compares both handler successes to
independent closed expectations, including original release and digest pins.
Legacy retains the unread statement. V2 describes a historical extract with
partial claims, incomplete materials and unverified publisher signature.
Synthetic layout and GUI comparisons leave actual GUI access blocked. The second reply is lost after session
revocation. An explicit third GET must receive 401 and a later ordinary-user
probe must receive 403. Neither candidate may create a release pin, job or
installation. This process bridge does not exercise TLS,
cookie delivery, peer traffic, device pairing or upstream downloads.

Paperless uses the published closed JSON example in platform/paperless.md
only for assertions. The page receives the real protected router response.
Hold the second reply until the loading state removes the previous evidence,
then drop it after session revocation. Only explicit Retry may issue the third
GET. Require denial, fresh login for subsequent journeys and no Paperless
approval, installation, job or permission writes. Anonymous, ordinary and
expired probes use the same router directly.
