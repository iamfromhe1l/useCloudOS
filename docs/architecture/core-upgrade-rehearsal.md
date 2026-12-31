# Core database upgrade and recovery rehearsal

Run from the repository root as an unprivileged local user on Linux:

```sh
PATH="/usr/lib/postgresql/16/bin:$PATH" bash scripts/core-upgrade-rehearsal.sh
```

Use one matching PostgreSQL server and client toolchain with peer authentication,
a short absolute private temporary path and a race-capable Go toolchain.
No arguments, database service, app packages or input dumps are required.
The dedicated build tag keeps this separate from ordinary package tests.
Missing tools, missing test execution, skipped tests and any discrepancy fail the command.

The test owns a fresh Unix-socket-only cluster. It ignores inherited database
connection settings. Nothing connects to a running Core. A custom-format dump
of synthetic 001–006 records stays in memory. It is decoded before migration
and checked against its original SHA-256 before restore. This checksum detects
changes during the run and does not establish provenance.

1. Force a late 008 table collision. Verify that the normal Open transaction
   leaves the original rows, column metadata and six journal entries intact.
2. Release two Open calls waiting on the actual migration lock. Require exactly
   001–008, distinct session generations, pin constraints and stable registry,
   grants, publisher trust, Family membership and install attempts after reopen.
3. Create the recovery database from `template0` immediately before a
   single-transaction restore. Reject damaged input, the source and any
   existing target, including an empty database, a non-public schema with a
   table or a standalone public function. Preserve both test sentinels. Compare the original column metadata,
   ordered journal and seeded rows. Confirm the restored membership trigger,
   detect deliberately altered grants and check the upgraded source again.

A pass covers this embedded SQL transition and synthetic database recovery only.
It does not qualify a package downgrade, previous binary startup, filesystem
or app data recovery, power loss or deployment. On a new migration, review
the explicit schema boundary before extending the rehearsal.
