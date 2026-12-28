# Files

Second independently installable useCloudOS application. Core owns the outer
AppWindow; Files owns listing, paths and file operations. React/Tailwind frontend
registers usecloud-files-v0-7-0, uses only public UI/theme/SDK/manifest packages,
and follows inherited shell theme inside Shadow DOM. No Core source imports.

Native Go files-service uses the same private Unix HTTP/systemd contract as
Containers: /run/usecloud/apps/files/files.sock (the existing platform layout,
not a second socket convention). No TCP port and no Files-specific Core routes.

| Service path                                                | Operation                                          |
| ----------------------------------------------------------- | -------------------------------------------------- |
| GET /health                                                 | lightweight readiness                              |
| GET /root                                                   | friendly storage root, writable/size/limit context |
| GET /entries?path=&sort=name&hidden=0&offset=0&limit=100&q= | paged listing                                      |
| POST /directories {path}                                    | create folder                                      |
| PUT /content?path=relative                                  | raw streaming upload                               |
| GET /content?path=relative                                  | attachment download                                |
| POST /restore-copy?mode=preview/create&source=…&target=…     | check or create a separate Shared file             |
| POST /archive {files: [{path,size}]}                        | read-only Shared ZIP attachment                    |
| POST /move {source,target}                                  | atomic no-overwrite rename/move                    |
| POST /copy {source,folder}                                  | copy to another Shared folder, keeping the name    |
| POST /copy {source,name}                                    | copy one regular file in its current directory     |
| DELETE /entries?path=&recursive=1                           | permanent explicit deletion                        |

Browser prefixes all paths with /api/apps/files through Core. Shared read/write
and notifications/background capabilities are declared in manifest. The service
checks Core identity and granted headers as defence in depth; private socket
ownership is the trusted transport boundary. Standard users are read-only in Shared storage; family operations below are a separate conditional contract.

The [Backup copy flow](../backup/README.md#restore-one-file-as-a-new-shared-copy)
uses the existing Shared write permission. POST /restore-copy takes one
source and one different target path. Preview checks for an existing parent
and absent target. Create rechecks these conditions, available space, and the
smaller of the service upload limit and 8 MiB. It requires a known length and
`X-Usecloud-Copy-SHA256` transfer checksum. Only a complete matching stream
reaches the ordinary atomic no-replace upload commit. Preview reserves nothing.

Default shared user files live under /data/shared, never mixed with app-private
metadata or /data/platform secrets. Uninstall, including app-data purge, does not
delete shared files. Files has no database. See [filesystem security](../../docs/security/filesystem.md).

See [Shared folder favorites](review/shared-favorites/README.md) to pin paths while browsing Shared storage.

See [Review a temporary inbox](review/session-inbox/README.md) for session-only collection and filing in Shared storage.

## Family in Files 0.7.0 (UC-113)

Family is an optional, separate integration; standard Shared storage
behavior and contents are unchanged. Core's Family settings explicitly
enroll/exclude existing accounts, not individual folder grants. The Files
package requires a Core build supporting the family contract and explicit
normal consent to the new `files.family` request. The accepted DS3 source
baseline is Files 0.6.0; the merged Family source uses 0.7.0. The
former 0.4.0 → 0.5.0 qualification pair is historical and was not run.
Do not republish an immutable version with changed code. The
existing platform minimum version is the host-contract floor, not proof
that an earlier Core implements family support.

My files lists personal folders; Shared with me lists explicitly granted
folders. View permits attachment download; Edit adds new files and folders
without overwrite, deletion or onward sharing. Only the folder owner may
change/revoke individual grants. Pending/unavailable is not empty. Files
area navigation waits for the active family change to settle and refresh
before allowing the next area; no unsupported cancellation is promised.
Enrollment does not share documents, exclusion does not erase them, and
re-enrolling the same existing account restores intended own documents
but not previous shared grants. No new account inherits old documents.

The dedicated family root must be independently qualified outside app-data
purge and Shared storage. No Backup coverage of this root is confirmed.
The earlier Family PostgreSQL migration and process-restart tests and the
combined DS3 synthetic browser journeys are separate evidence. Manual signed
Store upgrade from 0.6.0 to 0.7.0 was confirmed on Debian. Automated replay,
signed Debian/systemd clean installation, dedicated private-root qualification
and native membership/rejoin end-to-end acceptance are NOT RUN.
See the [release checklist](RELEASE-CHECKLIST.md) for these separate gates.
[Foundation](FAMILY-FOUNDATION.md).

```bash
make app-files-build
make app-files-test
make app-files-pack
make app-files-install-dev
# Fresh-install integration refuses an existing app:
make files-check
# General developer workflow:
AUTH=required APPS=containers,files make dev
```

Build/pack/sign/install are the ordinary platform contracts. The local signing
key is private and not committed. Core initial JS never includes Files. Directory
lists page incrementally. Search matches names in the current folder across every page,
without scanning subfolders. It is case-insensitive, uses plain text, and honours
Show hidden files and the current sort. Uploads accept up to 20 selected files,
one at a time, with per-file progress, results and cancellation. Existing files
are never replaced. On supported browsers, drop regular files into the open
folder to use the same upload queue. Folder drops and drops without write access
are not accepted. The Upload files button remains available as a fallback. Entry menus and dialogs use Radix with keyboard focus and
touch-friendly controls.
List and grid layouts support selecting visible entries and copying selected paths
relative to shared storage, without write permission or changes to files.

With Shared write access, use **Select items → Move to…** for files and
folders on the current page. Browse existing visible folders, go up to the
Shared root if needed, then review the destination and names before confirming.
Selected folders cannot be destinations. Links and Family spaces are excluded.
The existing per-item move endpoint enforces access and never replaces entries.
A name collision skips that item. Stop after current leaves earlier moves in place.
On lost confirmation, check both folders before starting a new selection.
The batch stops without retrying or rolling back completed moves.

The Details action displays metadata already available from the listing; it
does not read the file contents, resolve symbolic links or require write access.

Preview text supports small UTF-8 .txt, .md, .log, .csv, .json, .yaml and .yml
files up to 64 KiB. It uses the existing gateway and displays only plain text,
including for Markdown. Ordinary downloads are unchanged. Small comma-separated CSV files with 2–20 columns and up to 100 rows open as a table with a plain-text toggle. Unsupported CSV stays plain text. Cells are never interpreted as markup or formulas.

Use Back and Forward to revisit folders in the current Files window or Up one
folder to open its parent. Go to folder opens an explicit path relative to
shared storage and keeps your current folder if the destination cannot be opened.
The window keeps at most 50 visits and does not persist them after it closes.

### Browser regression

From the repository root, install the locked dependencies and run:

```bash
npm ci
npm run build:shared
npx playwright install chromium
npm run test:e2e -w @usecloud/files
```

The test mounts the real Files custom element in Chromium at compact/light
and desktop/dark widths. It supplies synthetic gateway responses: no Core,
VM, credentials or user files are required. The fixture is a test-only Vite
page and is not included in the Files production bundle. The browser test
complements rather than replaces the Debian `make files-check` integration.

The Files frontend check runs these tests on the Files feature branch and on relevant pull requests from this public repository. It uses a standard GitHub-hosted runner
without repository secrets, persistent credentials, caches or artifact uploads.
Fork pull requests can run the local commands above.

The Files backend check also builds the native service and verifies copying
through the Core gateway over a real Unix socket on Linux. It uses a temporary
storage directory and an in-memory registry, without systemd, a signed app
installation or real storage. On Linux this check can be reproduced from the
repository root:

```bash
binary_dir="$(mktemp -d)"
go build -o "$binary_dir/files-service" ./apps/files/backend/cmd/files-service
USECLOUD_TEST_FILES_SERVICE="$binary_dir/files-service" go test -race -v ./core/backend/internal/gateway ./core/backend/internal/manifest
rm -f "$binary_dir/files-service"
rmdir "$binary_dir"
```

Copy file creates a new file in the same folder and never replaces an existing
entry. The original is unchanged. Read and write access are required. The
configured upload size limit and transfer concurrency also apply to copies.

**Download ZIP** combines up to ten selected regular Shared files (32 MiB
total) into one uncompressed archive. The default prepares it in the browser.
Choose **Prepare on the server in one request** to send only the selected
Shared paths and expected byte counts to Files. Both modes use read access.
After preparation, choose **Save ZIP** to download. Cancellation, an unavailable
route or an incomplete response never triggers a fallback or automatic download.
On an older service, clear the checkbox to prepare in the browser.

The manifest registers POST /archive under `storage.shared.read`. Its bounded
64 KiB JSON body keeps the selection out of the URL. The server allows one
archive at a time, stages it in memory (32 MiB plus 8 KiB for ZIP records),
and never creates files in Shared. It opens regular files beneath the existing
Shared root, rejects unsafe or colliding flat names (including Unicode NFC and
case-fold collisions), checks size and modification time during each read and
finishes the ZIP before sending headers. This is a live read, not a consistent
snapshot across files. The client checks length and archive CRC-32 for transfer
errors. CRC-32 does not establish authenticity.

Duplicate files reviews and copies up to ten selected regular files in the current
folder, with a 100 MiB combined selection limit and the existing per-file limit.
Choose **Copy to another folder…** inside that dialog to browse existing Shared
folders. Review each full source and destination before creating the copies.
The server keeps the original basename. An empty folder string selects the
Shared root. Supply either a folder or a new name, never both. This action
does not copy folders, follow links, create parents or enter Family storage.
It runs the standard no-replace copy one file at a time and reports each result.
A reconnect stops the batch without automatically repeating an uncertain write.
Known name conflicts are skipped; if a connection is lost, check the folder
before trying again. Stop after current prevents the next copy from starting.

Preview image opens supported static PNG and JPEG files up to 2 MiB and 4096 pixels per
side (at most 12 million pixels) through the same download route. JPEG preview
supports 8-bit baseline and progressive grayscale or three-component JPEGs. Animated
PNG, SVG, other formats and PNGs with unsupported metadata are not previewed.
Closing the preview releases
its browser-local image URL.

Deferred: recursive copy, other media previews, Trash, bulk move/delete, complex ACL
editing and remote/S3 roots. Delete is permanent and requires confirmation.
