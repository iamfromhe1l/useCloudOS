# Backup power observation

Explicit administrator action only. GET /api/v1/system/ups accepts no parameters
or body. Never poll or retry automatically. Discard the last result on a new
request, account change, denial or error. Responses use no-store.

    {"status":"observed","flags":["OB","LB"],"observedAt":"2026-02-01T12:00:00Z","chargePercent":0,"runtimeSeconds":90}

The optional percentage is a number in [0,100]. Optional seconds are an
integer estimate in [0,2678400] (31 days). Missing means unknown. An
observed sample has exactly one input OL or OB. Additional flags are FSD,
OFF, ALARM, OVER, BYPASS, LB, RB, HB, CAL, DISCHRG, CHRG, TRIM and BOOST.
OL describes input only and can coexist with OFF, BYPASS or DISCHRG.
Never infer protection or remaining uptime. Opposed pairs OL/OB, LB/HB,
TRIM/BOOST or CHRG/DISCHRG invalidate the observation.

    {"status":"unknown","flags":["RB"],"observedAt":"2026-02-01T12:00:00Z"}

A fresh complete capture with ambiguous or missing input, unknown token or
invalid metric may retain only independent FSD, OFF, ALARM, OVER, BYPASS,
LB, RB or HB warnings and their timestamp. No metrics or input in this
variant. Otherwise unknown has no flags or timestamp. Partial, stale and
untrusted captures never carry warnings. Other 200 responses have just
status (stale, unavailable, unsupported, timeout or error). Busy or changed source means unavailable.
401/403 discard all evidence. Invalid parameters give 400, wrong method 405.

Use WithUPS with one shared system.UPSReader and Bind a new opaque generation
per synthetic source epoch. A sample must carry the independent source epoch.
Rebinding invalidates pending results. Only observations made during this
read and at most three seconds old after auth revalidation are eligible.
One source operation may run at once, including after caller cancellation.
The read has a three-second budget within five seconds for the handler.
The final session and binding checks are sequential, not an atomic guarantee.

Production has no source. No NUT execution, endpoint configuration, device
access, controls or shutdown integration. BindCapture accepts only an internal synthetic callback returning UPSCapture
with independent generation, observation time, outcome and bounded stdout
(up to 65536 bytes). upshealth.Normalize handles the bytes in memory.
No client-supplied source, raw output or source identifier enters the wire.
