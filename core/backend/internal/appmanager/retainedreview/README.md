# Retained data lifecycle evidence (Linux, offline)

This package compares observations in a serialized, isolated rehearsal. It
has no production caller, runtime, install API, persistence or mount authority.
The caller must independently review the expected publisher, archive hash,
signed content hash, ID, version and image pin. A signature on the package
does not establish the origin of an image.

1. Call Begin before the first fixture install. Both the row and data
   directory must be absent. Keep the review open until the end. The caller
   exclusively controls the scratch root and all lifecycle transitions.
2. Observe the running registration and each reviewed release using its
   current snapshot. The data grant, signed manifest, key, installation
   generation and private directory must still agree. Seal the final
   observation immediately before default uninstall.
3. After removal, reopen the registry and call CheckRetained against the
   sealed revision and candidate bytes. Compare the absent registration,
   current trust and directory identity. Unknown or closed reviews fail.
4. Observe the same release under a new installation generation. A missing
   row is never sufficient to infer ownership. No application files are read
   by the reviewer. Only the test checks its own sentinel.

The fixture uses a synthetic Memos-like single container on the existing
/data profile. Real Memos remains blocked. It requires different placement
and startup capabilities. There is no Engine connection or image pull.
A failed update exercises service/package rollback only. Unchanged sentinel
bytes do not establish database consistency, recovery, or data compatibility.

## Limits

Directory handles survive a database reconnect in this process. They do not
survive process restart. Observations are not atomic with manager actions.
This cannot establish the history of an existing directory. The current
manager deletes the app row on uninstall and app_versions cascades with it.
Its separate reinstall path has no prior publisher record to compare. A
production gate needs a decision on durable ownership and what to do with
legacy or unmatched state. This review does not change those semantics.

## Reproduction

From core/backend run the ordinary test with
`go test -race ./internal/appmanager/retainedreview`.
The integration test requires a fresh isolated PostgreSQL cluster owned by
the test harness, local fixture role, empty postgres database, no TCP and
a private Unix socket directory named /dev/shm/review.XXXXXX. It creates
synthetic records and must never point to an existing deployment.

```sh
RETAINED_FIXTURE_SOCKET="$scratch" go test -race -count=1 -tags retainedfixture \
  -v ./internal/appmanager/retainedreview
```

The test uses Login and Protect in process with current admin generation
checks, then calls the manager directly. It does not register a Store route.
The recording transport rejects unexpected calls and checks the data bind,
network mode, exact create pins and start sequence.
