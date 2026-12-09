# About build info

Settings → About is a read-only surface for identifying the running Core build.
It performs no update lookup, no installation and no background polling. This
guide covers what the surface shows, how to copy build info, how to tell the
running build apart from an installed package, and how to read unrecorded data.

## What About shows

Settings → About has two sections:

- **Personal cloud operating environment** — static rows: theme engine and
  runtime.
- **Running Core build** — read from `GET /api/v1/version` when About is opened:
  - **Version** — the release or development version stamped into the running
    Core binary.
  - **Commit** — the source commit of the running binary, or `Not recorded`.
  - **Build time (UTC)** — when the running binary was built, or `Not recorded`.

These values describe the Core process currently serving the shell. They are
not the Linux host version (Settings → System) and not application versions
(Store).

## Copy build info

The Running Core build section offers one **Copy build info** action. It places
version, commit and build time on the clipboard only when you activate it;
nothing is copied automatically and no data leaves the shell. Unrecorded fields
are copied as `Not recorded`. When the running build is not confirmed current —
a failed re-read after a successful read — the action is hidden, so a stale
build cannot be copied as current. The outcome is announced in a status region:

- success — "Copied build info to the clipboard.";
- browser denied access — "Copy failed. Your browser blocked clipboard access.";
- Clipboard API absent — the action is disabled and labelled "Clipboard
  unavailable".

The success feedback is tied to the build identity that was copied: when the
displayed build identity changes, the previous feedback is hidden and is not
announced for the new build.

## Loading and error

While the version is being read, About shows "Reading the running Core build…".
On a read error with no previous successful read, About shows "Could not read
the running Core build." with a Retry button; Retry only reads the version
endpoint again. If a re-read fails after a successful read, About keeps showing
the last confirmed build, marked with a "Last confirmed build" warning and the
message "The latest read failed, so this build is not confirmed as current.",
and offers Retry. Retry reads the version endpoint once more; when it succeeds,
the newer build replaces the stale one, the warning clears and Copy build info
returns. The rest of About stays usable in both cases.

Retry is a keyboard-focusable control. When a successful Retry replaces a stale
or errored reading, focus moves to Copy build info so a keyboard user keeps
their place instead of losing it to the page; this recovery is verified in unit
tests and in a real browser run. If the Clipboard API is unavailable, Copy build
info is disabled and focus recovery falls back to the build card, so the
keyboard user still keeps their place.

## Operator recovery scenario

When About shows "Last confirmed build", the displayed build is the last
successful read of the version endpoint, not a confirmed current build. An
operator should:

1. Read the marked version, commit and build time. They describe the last
   confirmed read; treat them as unconfirmed until the next read succeeds.
2. Activate Retry. About reads `GET /api/v1/version` once more.
3. On success, the confirmed build replaces the stale one, the warning clears,
   Copy build info returns and focus moves to Copy build info.
4. On failure, the stale build stays marked and Retry remains available.

Retry only reads the version endpoint. It does not restart Core, install a
package, change the running process or retry on a timer. A stale reading means
the version endpoint could not be reached at that moment; it is not a diagnosis
of Core health and not a signal that an update is available. Check Core health
and the running build separately, as described in
[System updates](../design/system-updates.md).

## Interpreting unrecorded data

`Not recorded` means the build was not stamped with that metadata — typically a
development build, where commit and build time default to `unknown`. The shell
never infers or fabricates missing metadata: a version like `dev` with both
fields `Not recorded` indicates a development build. The frontend accepts only a
7–40 character hex commit and a strict UTC timestamp; anything else is shown as
`Not recorded`.

## Running version vs installed package version

About shows the **running** build — the in-memory process. After installing a
new package without restarting, the on-disk package can be newer than the
running process, and About keeps showing the old running build until an explicit
service restart. A disposable-guest check confirmed that replacing the binary
alone still served the old build; only an explicit restart advanced the runtime.

The installed package identity is not shown in About. It is compared locally by
version and full commit as `same-build`, `different-build` or `unknown`; the
comparison says nothing about which build is newer or whether restarting is
safe. After a restart, verify the exact running build with the read-only probe
described in [System updates](../design/system-updates.md#disposable-host-verification).

## Limits

- About is read-only identification, not an updater. It performs no update
  lookup, no installation, no restart and no rollback; this surface must not be
  presented as a finished update mechanism.
- There is no production update channel. About must not be read as an available
  update, and the UI must not claim updates from an authenticated production
  source.
- A stale or failed reading is a failed read of the version endpoint, not a
  diagnosis of Core health and not evidence that an update is available.
- There is no automatic rollback. Replacing the binary does not undo a database
  migration.
- There is no universal schema migration. Recovery from an incompatible schema
  is a manual backup/restore procedure, verified only with synthetic fixtures.
- Keyboard activation of Retry and the focus recovery after a successful Retry
  are covered by unit tests in jsdom and confirmed in a real Chromium run: the
  browser spec activates Retry with Enter and asserts `toBeFocused` on Copy build
  info. Chromium does not draw the focus-visible ring for the programmatic
  recovery focus, so the focused-state capture shows the recovered build with the
  copy action focused by assertion rather than a drawn ring.
