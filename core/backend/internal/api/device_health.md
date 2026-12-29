# Explicit disk health observation

An administrator requests `GET /api/v1/storage/devices/health?device=sda`.
Replace the inventory with the complete response. Never join historical results
by name. Ordinary inventory and capacity reads do not trigger this operation.
The selected disk alone has a `health` object. A new inventory, logout, denial,
or failed refresh invalidates previous evidence. Responses use `no-store`.

| status | Optional evidence |
| --- | --- |
| passed or failed | Matching current_verdict and observed_at. history_warning true only for recorded history. temperature_c may include zero. |
| partial | Only on a complete, stable inventory, a fresh incomplete SMART report with independently confirmed failure retains current_verdict failed and observed_at. Otherwise status alone. |
| standby | Independently confirmed low-power skip with observed_at only. |
| stale, unknown, unsupported, denied, timeout, unavailable | Status only. |

An incomplete report never establishes a pass. Missing history means unknown.
A truncated capture is discarded even if its prefix is valid JSON. A partial
or truncated inventory suppresses all verdicts. Timestamps are UTC observations
during this request, at most three seconds old at the final session check.
They describe a sample, without an atomic guarantee across later device changes.

The adapter consumes supplied captures up to 64 KiB. Only the trusted source
can establish identity, process outcome and standby evidence. Core configures
no production source. No command, device access or additional privilege is
enabled. The admin session is rechecked after the read. A revoked session
returns HTTP 403 without inventory. Malformed selection returns 400, absent
disk 404 and ambiguous, over-limit or unavailable inventory 503.
