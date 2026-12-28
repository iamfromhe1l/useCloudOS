# Store group review boundary

Offline only. StoreReviewer.Read accepts an authenticated context and an app ID
and exact version. Only the fixed ReviewProjection may leave the boundary.
A signed archive match is informational. Registration, healthy start and an
observed app exchange require their own evidence. LAN defaults off, revocation
remains explicit and production admission stays blocked. Unknown evidence
cannot authorize an action.

## Server integration requirements

- Run under the existing admin check and serialize the read with lifecycle
  transitions. StoreAuthority must independently resolve the authorized
  release digest, session generation, expiry and, for live review, installation
  generation, authorization revision, start and required review mode. Return
  the same immutable pin on both checks or invalidate the read. Never use a
  session token as the generation.
- StoreSource must bind the reply to the supplied single-read lookup. Use
  ReviewGroupEvidence with independently trusted archive, content and signer
  expectations. Supply server-held lifecycle handles and a fresh observation
  from the same trusted clock. Never restamp cached samples or accept client
  observations. The earliest expiry applies through final authorization.
- Discard prior results on session, scope or permission change. Do not persist
  pins, reply handles or source errors in catalog metadata or diagnostics.

## Missing production link

The platform catalog inspects ordinary local packages and resolves publisher
trust. Frontend recipe descriptions cannot supply trusted pins. Auth.Protect
exposes a principal but no independently recheckable session generation.
There is no server-owned binding of that generation and the selected release
to a current managed start and sample. Until those authorities exist, no
HTTP route, production adapter or Store action is wired. The in-memory tests
exercise the protected boundary and real offline projections only.
