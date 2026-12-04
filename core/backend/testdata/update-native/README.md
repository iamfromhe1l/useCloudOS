# Native catalog update acceptance

Use a fresh Debian/systemd guest with disposable PostgreSQL and Core. Keep
the package signing key temporary and the guest private. Run Core with
signature trust enforcement enabled. The fixture uses only its own app-data
directory, a Unix socket and a fixed synthetic payload.

## Store and Core contract

Both update endpoints return HTTP 204 on success. HTTP 409 keeps the usual
`error.code` and `error.message` envelope:

| Code                       | State                                                                                              |
| -------------------------- | -------------------------------------------------------------------------------------------------- |
| `UPDATE_REJECTED`          | The package was not applied.                                                                       |
| `UPDATE_ROLLED_BACK`       | The old version's runtime health, current pointer and restored registry were confirmed.            |
| `UPDATE_RECOVERY_REQUIRED` | Core could not confirm recovery. Keep existing data and involve the administrator before retrying. |

A catalog update requires the reviewed digest (HTTP 400 if omitted). A
candidate that is no longer in the catalog under that digest remains HTTP 404. The sideload endpoint still accepts package bytes with explicit consent.
Core records completed update attempts in its existing `audit_events` table
as `app.update` with the app ID, actor, timestamp and safe outcome. Audit
persistence is best effort. No application-data migration is undone by a
package rollback. This fixture does not exercise external failure, crashes
or multi-process installers.

## Fixture packages

From the checkout root, with Go installed:

```bash
out=$(mktemp -d)
stage="$out/stage"
mkdir -p "$stage/backend"
go build -o "$out/usecloud" ./core/backend/cmd/usecloud
"$out/usecloud" app keygen "$out/disposable-key"
for label in v1 v2-unhealthy v2-ready; do
  version=2.0.0
  unhealthy=false
  case "$label" in
    v1) version=1.0.0 ;;
    v2-unhealthy) unhealthy=true ;;
  esac
  sed "s/version: 1.0.0/version: $version/" core/backend/testdata/update-native/manifest.yaml > "$stage/manifest.yaml"
  CGO_ENABLED=0 GOOS=linux go build -ldflags "-X main.version=$version -X main.unhealthy=$unhealthy" \
    -o "$stage/backend/service" ./core/backend/testdata/update-native
  "$out/usecloud" app pack "$stage" "$out/$label.usecloud"
  "$out/usecloud" app sign "$out/$label.usecloud" "$out/disposable-key" update-fixture 'Synthetic test publisher'
done
"$out/usecloud" app public-key "$out/disposable-key"
rm -f "$out/disposable-key"
```

1. Trust the generated public publisher in the guest as `update-fixture`
   with name `Synthetic test publisher`. Place only `v1.usecloud` in the guest
   catalog. Install it through Store and revoke `notifications.send` in
   Settings. Confirm `GET /api/apps/update-fixture/proof` returns the bytes
   `synthetic update data` and header `X-Fixture-Version: 1.0.0`.
2. Replace the catalog file with `v2-unhealthy.usecloud` and reload Store.
   Cancel once, then confirm. The candidate deliberately returns HTTP 503
   from its private health endpoint. Expect `UPDATE_ROLLED_BACK`, v1 and its
   old grants in `/api/v1/apps`, v1 in the guest's `current` symlink, and
   the same bytes through the Core gateway.
3. Replace the catalog file with `v2-ready.usecloud`, reload Store and
   review the replacement before confirming again. Expect 204 and v2 in
   the registry, the pointer and the fixture response header. Compare
   bytes and grants again. Check the guest audit history for
   `rolled_back` and `success`.

An administrator can read up to 20 recorded outcomes for a valid app ID via
`GET /api/v1/apps/{id}/update-history`. Results are ordered newest first,
including a stable tie-break for equal timestamps. The response is
`{"entries":[{"occurredAt":"2026-01-01T00:00:00Z","result":"rolled_back"}]}`.
An empty history returns `{"entries":[]}`. The API reflects best-effort audit
records and does not include package versions or actor information.

Both update routes require `expectedSnapshot` from the reviewed installed
application in `GET /api/v1/apps`. Missing or stale snapshots produce
`409 UPDATE_SNAPSHOT_CHANGED` before runtime or package changes. Review the
current version and access before sending the new token.

Clients may send a fresh UUID v4 as `attempt` with an update. The same
administrator can reconcile it through
`GET /api/v1/apps/{id}/update-attempt/{attempt}`. Only a unique audit result
for that actor, app and attempt is returned. A missing or ambiguous record
returns `{"result":"unknown"}`. Audit is best effort. An unknown result
does not authorize a retry.

If an attempt remains unknown, keep that tab's update blocked. The owner can
check the current package and service in Settings → Installed applications
and inspect Core's `app.update` audit for the specific attempt before making
any further changes. Health or a familiar version number alone cannot prove
which request ran. Coordinate recovery separately if Core cannot confirm it.
