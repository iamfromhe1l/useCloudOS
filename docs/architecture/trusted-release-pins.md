# Local release approvals

Migration 008 starts empty. The database methods require an authenticated
admin context from Auth.Protect and check that the same account incarnation
is still an enabled administrator. No endpoint, background import, signer
enrollment or install permission is introduced. All decisions are local.

| Internal call | Contract |
| --- | --- |
| ApproveReleasePin(ctx, pin) | Explicit, independent administrator decision. Supply the exact app ID, strict SemVer (including build metadata), lowercase SHA-256 of the ZIP bytes, canonical signed content digest, signer fingerprint and absolute expiry at microsecond precision. Never construct these expectations from the package under review, a recipe, or a lookup response. |
| RevokeReleasePin(ctx, pin) | Compare the complete original tuple and append the administrator's revocation. Publisher loss and expiry do not prevent revocation. |
| CurrentReleasePin(ctx, app, version) | Require one unexpired, unrevoked approval and a currently trusted, unrevoked signing key with matching fingerprint. Missing, ambiguous, malformed or unavailable evidence returns no pin. |

Approval and revocation record the acting account incarnation and database
time. V1 reserves each exact app/version permanently, including after expiry
or revocation. No replacement, renewal or purge operation exists. Keep the
original approval for explicit revocation. Approving a pin cannot make an
unknown publisher trusted. Never serialize decisions, errors or actor IDs
to Store or logs.

## Future archive-only StoreReviewer integration

1. Under the serialized review boundary, StoreAuthority.Current must recheck
   the exact active session and admin role and call CurrentReleasePin before
   and after the read. Bind the same immutable tuple to this request. Return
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
