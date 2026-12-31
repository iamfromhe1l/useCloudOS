# Household recovery journey

Run `bash scripts/ci/household/run.sh` as a non-root cloud test user with
locked workspace dependencies, Chromium for Playwright, the repository Go
toolchain and PostgreSQL tools on PATH. Use a short absolute TMPDIR on an
executable filesystem. This standalone check takes no arguments or external
database URL. Success requires both the race-enabled Go test and the exact
`HOUSEHOLD_RECOVERY_PASS` line. No retries or skipped prerequisites.

The harness builds Core, Files and Backup. One Chromium context visits the
built shell over an ephemeral loopback TLS listener. The test certificate is
accepted only in that context. There are no mocked browser API responses.
The temporary database contains two pre-registered apps, a fixture publisher,
an owner and a reader enrolled in Family. The Store inspects inert local
update offers signed with an ephemeral test key. The runtime only reports
status. Installation, real publisher trust, real system/storage telemetry,
and production deployment are outside this check.

The Files process and Backup handler use private Unix sockets and the same
temporary Shared directory. An existing unscheduled Album plan uses the
Backup package's synthetic stdin/dump engine. Only after a UI upload and an
explicit backup does the harness change one byte of the original on disk.
It checks preview, confirmation, exact snapshot selection, transfer checksum,
file bytes and the entire final Shared tree. No real Restic is required.

Owner-only and explicitly shared Family folders are separate fixtures. No
Shared file is shared implicitly. After UI sign-out, the same browser
checks anonymous denial and logs in as the reader. Core currently withholds
the Files Family switcher from ordinary users. The reader's incoming list
and allowed/denied entries are checked via the browser context's authenticated
API, independently of the read-only Shared UI.

The runner first exercises its own shutdown checks with Python 3 children.
It requires orderly shutdown and rejects either service failing, a premature
clean exit and race output even with a zero exit code. Both real services run
with race instrumentation and halt on detection. The browser completion line
is intermediate. Only after both waits and closed-log checks can the runner
print the final marker. Browser failure diagnostics use counts only.

The snapshot job runs `bash scripts/ci/household/check.sh` after its existing
checks. Only this entry point reuses the two app builds made earlier in that
job. It builds Core and starts its own disposable services. It requires the
entire runner to exit successfully and emit exactly one final marker, and
rejects skipped tests. Use the standalone command above outside the job.

The only added path trigger is this harness directory. Existing snapshot
triggers continue to apply. A Core UI-only change outside those triggers
does not start this job.
