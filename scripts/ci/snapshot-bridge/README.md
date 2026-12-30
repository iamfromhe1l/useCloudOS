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
gateway uses the checkout manifests. Backup uses the PostgreSQL registry with a
synthetic publisher, CurrentAdminSessionDeadline and BackupComparisonSnapshot.
AllowUntrusted is limited to the ordinary Files fixture. This does not verify
real publisher identity or TLS delivery.

The three gateway journeys each run under the race detector with a separate
90-second deadline. Each uses its own database, login, working directory, sockets,
service processes and browser. The runner requires each named PASS and its markers,
rejects skips and removes the disposable cluster on exit.

| Required test | Protected checks |
| --- | --- |
| TestSnapshotGateway | Historical file and TAR selection, entry and single-file transfer, checksum, collision, late denials, lost reply, stale revision, corrupt archive and reopening Files. Four previews, four reads, two creates and no download. |
| TestSnapshotReviewGateway | Five subtree requests with exactly two downloads, six metadata comparisons and four content checks. Includes late replies, revoked access and unchanged source fingerprints. |
| TestFilesFoldersGateway | Six usage reads, seven duplicate scans, six folder comparisons and thirteen ZIP requests. Exactly three downloads and four rejected ZIP mutations. |

The runner requires TestBackupComparisonBoundary/protected-entry and its negative
controls. The compiled Backup fixture exercises 0, 6 and 8,388,608 bytes and counts
entry requests at the Unix socket. A separate fault probe corrupts only the transfer
checksum of a real fixture response. Late changes to either grant, the publisher,
installation or session must deny release before any bytes or copy headers escape.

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

## Shared folder usage

Files opens Details without scanning. A keyboard action requests Documents
with read access alone. The bridge checks both top-five lists and logical totals
(217 bytes visible, 382 including hidden entries). It holds a real reply across
cancellation and a hidden-files change. A symlink, a deep tree and revoked
access must never produce partial totals. Inotify watches Documents during each
request for file opens, reads and mutations. The fixture independently compares
metadata and content fingerprints after the journey.

The gateway also tests a manifest without the route and a revoked session.
The busy response and cancellation controls run inside Files with the race
detector so they do not depend on timing two concurrent browser scans.

## Shared folder ZIP

Python 3's standard ZIP reader compares Chromium downloads with a synthetic
tree and the original gateway response. The response CRC, length and counters
are checked separately from the SHA-256 comparison between wire and download.
The fixture checks the selected root, empty directories, same-named Unicode
entries with different bytes, hidden items and excluded upload temporaries.

The browser opens Details using the selected folder's menu. Only Prepare ZIP
may request an archive. Only Save ZIP may download it. The bridge delays or
corrupts actual replies for negative cases, revokes host access before Save,
and separately denies a request at the gateway. The service also handles a
legacy flat request. The source fingerprint must remain unchanged.

## Snapshot comparison

The temporary Album is seeded before the synthetic engine snapshots it, then
changed after the snapshot. Explicit compare requests use the protected Core
route with a PostgreSQL registry record and synthetic trusted publisher.
The test removes the read grant in the database just before the second
authority query. Only the fixed denial may reach Chromium. Separately, the
shell fixture withdraws the host permission while results are visible.

The Python oracle checks each page against known snapshot bytes and expected
metadata, including two different four-byte values. It watches current files
for reads and mutations during requests. Fingerprints are taken outside that
interval. The locked directory case requires a non-root Linux runner.

### Selected content checks

The gateway probes a single file through the same authenticated HTTP handler
and private Backup socket. The independent Album fixture has equal-length
different data, a hidden match, an empty match, a difference at the final byte
of 8 MiB, and an oversize entry. A selected regular file must be opened and,
unless empty, accessed. No other current file may be opened or read. The
original metadata-only checks still allow no file opens. Both checks monitor
mutations and compare before/after fingerprints outside the watch interval.

The synthetic server drops the verify parameter for the legacy case, so a real
metadata response must be rejected. Each grant and the session are revoked
separately after staging and before the final SQL read. A FIFO pauses the
synthetic dump after one TAR block for revision rotation. This tests archive
staging, not revocation during the current file read. An invalid archive must
also fail without returning file data. No real backup repository is involved.

Chromium checks Receipt.pdf, cancels a second check after staging the real
reply, and checks the hidden file twice. Between the last two observations
the harness temporarily moves that file out of Shared to exercise unknown.
The four explicit checks are counted separately from the six metadata calls.

### Shared folder duplicate insights

The read-only Files view sends seven explicit checks through the protected
gateway. An independent byte-by-byte fixture expects two groups, 19 logical
bytes repeated (22 with hidden files), including empty files only in the file
count. It compares the tree before and after, excluding access time. Chromium
cancels a staged reply, switches folders, checks incomplete hard-link, symlink
and depth results, then loses the read grant on a refresh. Only delivery of
the late response is delayed. The scanner runs against temporary files.

The synthetic database also supplies a regular reader via Login. After Files
returns and before the final SQL snapshot, the test changes publisher trust,
the installation row revision or the session. No results may escape. This
tests revocation while a request is outstanding, without claiming a specific
disk-read timing. The old proxy check sends the unchanged public path over
the private socket. No previous Core binary is required.

## Comparing Shared folders

The compatibility check needs pre-comparison Core commit
`d0155db8419465b17b18efdf7dfd94387dea6039` locally or in
`.legacy-folder-compare`. It exercises today's Files service and manifest.
The old gateway must return 404 for the public path and 403 for both private
path spellings. The current gateway tests use isolated database schemas and
require the reader and owner checks, cancellation and five late denials.

Chromium drives the built Files inspector through six explicit GETs. The
bridge passes browser requests to Auth.Protect over stdio and uses the
PostgreSQL-backed gateway and the actual Files Unix socket. It checks both
directions, opt-in content reads, a cancelled reply delivered after a mode
change, an unsupported hard link and revocation after the last response is
buffered. The browser checks the exact JSON and visible results. It compares
the two synthetic trees before and after, excluding access times. Observations
cover the check interval only. The runner requires the exact browser marker
and the gateway independently counts requests.

## Recovering a version from snapshot comparison

The diff browser chooses From and To versions of the same four-byte file
with different contents. It checks file-side eligibility for added, removed
and type-changed entries. The authenticated gateway verifies the eight fields
against the selected snapshot and revision. The test checks both digests and
payloads independently and reads the resulting files from temporary Shared
storage. Files runs as a compiled service with its own Unix socket.

Five destination previews include a name conflict. Four explicit confirmations
include a cancelled delivery and loss of the read grant at the final database
check. Only two creates reach Files. The browser loses the second 201 response
and must show an uncertain outcome without retrying. The original and the
pre-existing destination must remain intact. The mandatory marker is emitted
only after the browser exits and the final tree checks pass.

## Searching one snapshot

The compatibility fixture needs pre-search commit
`be548ba3e10e06338721327f285a2cc3410106ea` locally or in
`.legacy-search`. The runner exercises all four Core and Backup combinations.
Each uses Login and Protect with a separate database. The current pair also
uses live SQL authority at both ends of the staged search. The legacy Core
must reject the sentinel request with 400 after a successful file control.
Current Core with a legacy service must return 503 without an archive.

Python supplies nine deterministic TARs and 17 literal expectations. The
test pins each payload in a synthetic job and obtains its actual revision.
The second plan and previous snapshot contain separate versions. Chromium
checks both Russian paths, explicitly reviews and creates one selected copy,
then checks a complete empty response, cancellation after staging, decomposed versus composed Unicode, a stale
revision and read revocation. Only delivery of the cancelled reply is held.
The server checks the browser's eight query fields, projection, checksum,
transferred bytes and final temporary Shared files. No real Restic repository
or network listener is used.

### Explicit Files integrity

The snapshot runner also calls `integrity.sh`. It uses the existing folder comparison
fixture with a separate PostgreSQL schema and temporary Shared directory per case.
A reader signs in through Auth.Login and reads the selection from Files entries.
A Unix proxy counts requests and checks the private grant and actor. The success
oracles are the literal SHA-256 values for abc and the empty byte string.
Only the malformed-query control supplies a forbidden extra expected field.
Cancellation is observed at the private hop before forwarding. For mutation and
read-grant revocation, Linux inotify watches the selected synthetic 128 MiB file
for actual access and descriptor closure. A missed intervention fails the test.
No production data, browser credentials or external service is required.

Mixed-version controls use the current manifest and pin pre-integrity Core and
Files at `288647bfa3723121d95eae21eefb54de79c4c6f8` in local Git or
`.legacy-integrity`. The old Core must receive 404 from the public service path.
The current Core must return 503 with the old service. Neither can release a digest.

The production Files bundle runs in a read-only synthetic host. Both the Go
gateway and Chromium require exactly six explicit integrity GETs. The browser
checks the exact selection, locally compares invalid, unequal and uppercase
expected values without network traffic, and rejects delayed replies after
cancellation and switching files. Only the malformed-reply negative control
changes a response, adding an extra field after validating the genuine digest.
The final denial comes from revoking the database grant after staging. File
identities and bytes must be unchanged at the end of the scenario.
