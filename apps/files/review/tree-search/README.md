# Search including subfolders

In Shared, open a visible folder’s Actions → Details → Search including subfolders.
Enter a literal part of a file or folder name and submit. Each hit shows the
path relative to the selected folder. Show in folder rechecks the current
parent listing using the existing match viewer. Back to results restores
focus. A hit describes a name at search time, without proving content identity.

This is independent of the existing current-folder filter, Family shares
and Backup snapshot search. Only an explicit submission sends a GET to
`/api/apps/files/tree-search?path=Projects&q=notes&hidden=0&limit=100`.
Use matching Core, Files manifest and Files service. The public route uses
storage.shared.read and the protected Files gateway’s pre/post authorization.
The internal service route is private. No index, file content reads or writes.

Core validates every basename against the query. The browser repeats this
check only for ASCII names and terms because JavaScript lowercase rules can
differ (for example Greek final sigma). Both decoders allow 32 directories
below the selected root and a regular file inside the last directory.
Nonmatching parents need not appear. A returned file cannot have descendants,
and combined file sizes must not exceed 2^53 - 1 bytes.

Names use Go Unicode lowercase substring matching on each basename without
normalization, wildcards or regex. Terms must be nonblank, at most 100 UTF-8
bytes, without slashes, control or format characters. Hidden paths, including
temporary upload files, are excluded even when Files displays hidden items.

The folder-usage metadata walker shares one active slot, checks identities,
and refuses links, mount crossings and special entries. Limits are 5 seconds
of cooperative scanning, 32 nested directories, 10,000 directory entries,
2 MiB of traversed paths, 100 results and 32 KiB of result paths. An incomplete
scan discards all hits. A complete empty list alone means no matches.

## Reproduction with synthetic data

- From the repository root run
  `go test -race -run '^TestTree' ./apps/files/backend/internal/files ./core/backend/internal/gateway`.
- With USECLOUD_TEST_DATABASE_URL pointing only to an isolated disposable
  PostgreSQL database, run `bash scripts/ci/snapshot-bridge/tree-search.sh`.
  This snapshot bridge check reuses the folder-compare bridge and starts a compiled
  Files process on a Unix socket. The database fixture changes test grants.
- In apps/files/frontend run `npm test` and
  `npm run test:e2e -- tree-search.spec.ts match-reveal.spec.ts`.
  These Chromium UI checks use synthetic HTTP fixtures separately from
  the protected service check. Screenshots compare the same Projects details
  view before (fc7532a3) and after a search for отчёт. Zoom captures use
  Chromium page zoom 200% on a 320-pixel window.
