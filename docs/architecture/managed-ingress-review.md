# Managed LAN review adapter

This opt-in is a synthetic observation contract only. BeginManaged and
ordinary Advance still take private-only observations. Production admission,
network mode none and the anonymous root probe remain unchanged.

## Integration point for the signed pair

1. BeginManaged with independently reviewed areas, revision, recipients
   and clock. Drive delivery and private start as usual. Observe both
   services ready. Without an explicit owner selection use Advance(done)
   as before. There is no LAN handle by default.
2. With explicit consent call FinishManagedIngress(ctx, selection, sample)
   **instead of** that terminal Advance. Use the same private-only sample.
   It consumes the final step once. Discard failed attempts. An already
   closed attempt cannot be retrofitted. Persisted authorization and
   re-enrollment are outside this model.
3. For each ReviewExchange(ctx, exchange, sample), the platform supplies
   one fresh combined sample. Keep the original ManagedID, complete
   Inspection and service areas, plus the exact owner LANSelection, Core
   origin and independent LocalHTTPS observations. The registry must
   report running with the reviewed revision. A changed revision requires
   fresh review. Never strip fields from a failed sample to retry.
4. Use the [private profile](group-private-profile.md) login or WebSocket
   semantics. The dedicated listener, frontend identity and port come from
   the approved scope and signed declaration. A dependency has no endpoint
   here. Managed service data must match its retained identity and live
   attachments on every comparison. The legacy three-role entry point
   cannot validate a managed route. Volume ownership never selects a URL.
5. RevokeLAN closes this handle and its copies. StopManaged closes the
   underlying start. The caller serializes lifecycle and evidence changes.
   Neither action deletes retained data or proves backup.

Tests in managed_ingress_test.go exercise the signed synthetic pair. No
proxy, sockets, upstream credentials, public exposure or live session
termination are implemented. There is no real application integration.
