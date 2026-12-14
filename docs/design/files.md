# Files application

Core window → path/toolbar → efficient list → capacity/count footer.
Breadcrumbs show the current location and scroll for deep paths. Back, Forward,
Up one folder and Go to folder are keyboard-accessible. Direct paths resolve only
within shared storage and do not change the current folder on failure. History
belongs to the current window; moving folders clears search and selection. When Back, Forward or Up becomes disabled at a navigation boundary, focus follows the current breadcrumb. Search matches names across all pages in the current folder, without scanning subfolders.
Submit with Enter or Search; Clear returns to the first unfiltered page. The View menu owns layout, sort and hidden files. Sort applies a fixed direction per key with folders always first: name ascending (lexicographic, not locale collation), size descending (largest first), modified descending (newest first) and type ascending. The active column arrow and the announced `aria-describedby` description state this fixed direction; there is no direction toggle.
List is the default; Grid uses type icons and keeps the same actions, selection
and pagination. Layout stays selected while browsing and resets when Files is reopened.
New folder and Upload are real capability-gated actions. Supported file drops highlight the current folder and use the same queue; dropping does not navigate or open file contents. Select items starts a
page-local selection mode in either layout. Select all visible applies only to
the rendered entries, not the entire directory. Copy paths copies selected
paths relative to shared storage, without modifying files. Download ZIP prepares a bounded local archive of selected regular files without write access. Duplicate files previews
destination names and creates same-folder copies without replacing files. Selection
must contain only regular files; each transfer has a separate reported result. Navigating, paging,
submitting a search, changing sort or hidden files, or choosing Done clears the selection. Done restores focus to Select items. On a compact workspace, selection commands stay in a sticky footer while the list scrolls only when its measured height occupies at most one third of the actual Files scroll frame and leaves at least 18rem for browsing. Scroll clearance follows the measured footer height; the same mounted controls retain their state when resizing. Short or enlarged-text workspaces retain the flowing footer, and desktop retains its independent scrolling list.

Aligned desktop name/size/modified columns become touch-friendly compact rows.
Single file selection colors the row; folders open on one click. Long names
truncate with full text/title. Every object has ⋯ and Radix ContextMenu from one
private domain action model. Details is available in both menus, including
read-only mode. It displays metadata already in the listing: name, relative
path, kind, regular-file size and modified time. It does not open content or
follow symbolic links. Copy file creates a new file in the same folder and
requires write access. It never replaces an existing entry. Delete uses
AlertDialog; rename, move and copy use Dialog.

Initial Skeleton, retained background data, real progress and cancellation for the bounded sequential upload queue,
empty/error/read-only/permission states are mandatory. The empty state distinguishes confirmed read-only storage from unknown storage (root pending or failed): unknown storage is described neutrally and offers retry, never an upload call or a read-only claim. No literal Actions label
on every row, oversized sort selector, hover-only action or CSS leak into Core.
The server applies the search before pagination, with matching counts and a distinct empty state. Preview
text opens supported UTF-8 files up to 64 KiB as plain text in a dialog. It
cancels reading on close and never interprets markup. Small comma-separated CSV files with 2–20 columns and up to 100 rows open as a table with a plain-text toggle. Unsupported CSV stays plain text. Cells are never interpreted as markup or formulas. Preview image opens a
size-limited static PNG or JPEG without changing the existing download behavior.
No recursive copy, other media previews or trash are implied.

## First document

In confirmed writable empty folders, the empty state explains that Upload files
saves a document from the user's device in the current folder. Reading a folder
shows a visible loading label as well as its skeleton. The existing location
rail identifies the folder and the upload dialog repeats the destination as a
wrapped relative location. The full path, description, per-file status and
outcome guidance share a named, keyboard-focusable scroll region; the title
and Close/Cancel action stay outside that region. The upload count and per-file result remain
authoritative: all confirmed uploads show completion; mixed, stopped or
unconfirmed outcomes direct the user to close, check the folder and deliberately
select only missing files again. There is no automatic resubmission or changed
file operation. See [synthetic browser evidence](evidence/files-first-document/README.md).
