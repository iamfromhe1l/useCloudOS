# Account security in Settings

Open **Settings → Account & trust** and choose **Refresh sessions**.
The current browser appears first when identified. Times describe the last
successful check using the browser clock. Core records activity at intervals
of five minutes, so last seen is approximate. Passing a displayed time limit
does not establish how a session ended.

The existing GET /api/v1/sessions returns up to 100 recent, non-revoked
records for the signed-in account, excluding rows past server-side expiry.
It can include rows past the inactivity limit. An expired timestamp in the
synthetic response tests a clock discrepancy. No revocation history is
available. The UI projects only the current marker and timestamps into
the list cache. It discards identifiers and other response fields.

**Sign out other sessions** opens a confirmation. Cancel or Escape makes
no change. Confirm applies to every other session, including any absent
from this bounded list. Another read invalidates a pending confirmation.
An unavailable list, malformed entries or missing current marker prevent
confirmation. The existing **Sign out** remains separate.

## Browser evidence

[Desktop dark](desktop-dark.png) · [Desktop light](desktop-light.png) ·
[Compact dark](compact-dark.png) · [Compact light](compact-light.png) ·
[Confirmation](confirmation.png)

Chromium with synthetic HTTP fixtures in
`core/frontend/tests/account-session-readiness.spec.ts`. Tests include
keyboard focus, axe serious/critical checks, missing and partial data,
denial, cancellation and a single explicitly confirmed mock DELETE.
No real sessions were changed.
