# Snapshot copy contract

On Linux, use a clean checkout with Go, Git, Node 24, tar and PostgreSQL tools.
Use a non-root account. The optional legacy probe requires that Git commit locally.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build:shared
npm run build -w @usecloud/backup
npm run build -w @usecloud/files
./node_modules/.bin/playwright install chromium
LEGACY_BASE=e65dea8b8e659bd41f1cbdcca3201acc74611a56 bash scripts/ci/snapshot-bridge/run.sh /usr/lib/postgresql/16/bin
```

Go overlays compile the two test sources into their owning packages without installing
anything. The script creates a disposable PostgreSQL cluster on a private Unix socket.
A synthetic owner logs in through Auth.Login. Auth.Protect checks requests and the
gateway consults a test registry with the two checkout manifests. AllowUntrusted is
limited to these fixture services. This does not test publisher trust or TLS delivery.

Backup stages the directory through its contentFixture engine. The source changes
after the snapshot. The test passes the returned bytes and transfer checksum to Files,
reads back the new path and verifies that the source still holds its current bytes.
The second create is an explicit conflict probe with different content.
No Restic or persistent user data is involved.

## Browser contract

Chromium mounts the built Backup and Files components. Playwright serves only local
assets and relays app requests over stdio to the authenticated Go handler. The test
injects the session cookie at that boundary. No API response is synthesized.

Backup discovers the revision from state, opens Album → nested → report.bin and
reviews a new destination. The gateway checks the entry query, bytes and transfer
checksum. The first creation succeeds. The second response is discarded after
a real 201. Backup must show uncertainty and must not resend. Withdrawing read
access or rotating the fixture revision after preview must prevent creation.
Files reopens Recovered. The test compares both copies and the current source
through protected content reads.

The PR workflow runs the current service tests and browser contract. It rejects
missing PASS records and skipped tests. LEGACY_BASE adds a local probe against
a pre-feature Git revision. That optional probe requires historical source files
outside the shallow CI checkout.
