# Backup power observation

Explicit administrator action only. GET /api/v1/system/ups accepts no parameters
or body. Never poll or retry automatically. Discard the last result on a new
request, account change, denial or error. Responses use no-store.

    {"status":"observed","flags":["OB","LB"],"observedAt":"2026-02-01T12:00:00Z","chargePercent":0,"runtimeSeconds":90}

The optional percentage is a number in [0,100]. Optional seconds are an
integer estimate in [0,2147483647]. Missing means unknown. OL describes the
input supply only. Display OB, LB, RB, CHRG, DISCHRG, BYPASS, OFF, FSD and ALARM
individually, including warnings alongside OL. Never infer protection or
remaining uptime. WAIT, unrecognized flags and contradictory readings are
unknown. All other 200 responses have just status (unknown, stale, unavailable,
unsupported, timeout or error). Busy or changed source means unavailable.
401/403 discard all evidence. Invalid parameters give 400, wrong method 405.

Use WithUPS with one shared system.UPSReader and Bind a new opaque generation
per synthetic source epoch. A sample must carry the independent source epoch.
Rebinding invalidates pending results. Only observations made during this
read and at most three seconds old after auth revalidation are eligible.
One source operation may run at once, including after caller cancellation.
The read has a three-second budget within five seconds for the handler.
The final session and binding checks are sequential, not an atomic guarantee.

Production has no source. No NUT execution, endpoint configuration, device
access, controls or shutdown integration. The synthetic seam accepts typed
samples only. Future parser integration must use the normalized result and
never return raw output or source identifiers.
