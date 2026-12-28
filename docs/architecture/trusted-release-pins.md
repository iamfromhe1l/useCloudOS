# Local release approvals

Migration 008 starts empty. Future server wiring supplies `releasepins.Registry{Pool: db.Pool}`
from `internal/database/releasepins` alongside Auth using the same pool.
The parent database package owns migrations. Only its integration tests
import the registry. The registry methods require an authenticated
admin context from Auth.Protect and check that the same account incarnation
is still an enabled administrator. No endpoint, background import, signer
enrollment or install permission is introduced. All decisions are local.

Every operation requires CurrentAdminSession on the same pool. Reads check
the same generation again before returning. Writes hold the account lock
and lock that exact session immediately before commit, checking expiry and
the existing 12-hour idle limit after lock waits. A logout or rotation that
wins the session lock rolls the decision back. Otherwise it waits until
commit. Reopening the pool requires fresh Protect evidence. No session
generation is stored in decision history.

| Internal call | Contract |
| --- | --- |
| ApproveReleasePin(ctx, pin) | Explicit, independent administrator decision. Supply the exact app ID, strict SemVer (including build metadata), lowercase SHA-256 of the ZIP bytes, canonical signed content digest, signer fingerprint and absolute expiry at microsecond precision. Never construct these expectations from the package under review, a recipe, or a lookup response. |
| RenewReleasePin(ctx, previous, until) | Compare the exact latest revision, tuple and deadline. Extend a current or expired approval only under current signer trust. |
| RevokeReleasePin(ctx, pin) | Compare the latest revision, expiry and complete tuple and append the administrator's revocation. Publisher loss and expiry do not prevent revocation. |
| CurrentReleasePin(ctx, app, version) | Require one unexpired, unrevoked approval and a currently trusted, unrevoked signing key with matching fingerprint. Missing, ambiguous, malformed or unavailable evidence returns no pin. |
| ReleasePinCurrent(ctx, snapshot) | Recheck the whole decision including its revision against the current authorized lookup. |

The original approval is revision zero. Each explicit renewal retains the
same app, exact version, hashes and signer, with a strictly later future
deadline. The original row and every successor record the acting account
incarnation and database time. Renewal and revocation contend for one
unique successor. A loser must reload and obtain an explicit new decision,
including when a concurrent renewal beat a revoke. Never retry automatically.
Revocation is terminal. Keep the latest decision for administration after
expiry. CurrentReleasePin deliberately returns no expired grant. Approval
does not enroll a publisher. Never expose decisions or actor IDs in Store.

## Future archive-only StoreReviewer integration

1. Under the serialized review boundary, StoreAuthority.Current must use Auth.CurrentAdminSession to recheck
   the exact active session and admin role and call CurrentReleasePin before
   and after the read. Retain the first ReleasePin for this request and
   require ReleasePinCurrent on the final check. Renewal must invalidate
   the read even when an earlier session expiry masks the extension. Return
   a stable StorePin with the independent archive digest, a non-credential
   session generation, zero live scope and the earliest session/pin expiry.
   Fail on any change or expiry. Never extend a deadline during the read.
2. StoreSource.Lookup must use that same independent tuple and a bounded
   local archive. Pass archive SHA-256, content SHA-256 and signer ID to
   apppackage.ReviewGroupEvidence. Check the full signed identity using
   ResolveTrust with a fresh signature and require verified trust. The key
   fingerprint alone cannot establish publisher ID or name. Bind the reply
   to the supplied lookup and its actual capture time. StoreReviewer checks
   the exact declaration identity and version.
3. Only ReviewProjection may leave the boundary. On revocation or other
   uncertainty discard prior evidence. Keep admission blocked. A future
   caller must obtain fresh session authorization for each decision too.
   This registry does not provide session revalidation or wire the source.

See [Store group review boundary](store-group-review-boundary.md).
