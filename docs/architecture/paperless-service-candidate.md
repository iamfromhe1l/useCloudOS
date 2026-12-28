# Paperless-ngx v3.6.3 · offline proposal

[Upstream Compose](https://github.com/paperless-ngx/paperless-ngx/blob/v3.6.3/docker/compose/docker-compose.postgres.yml)
defines a web application, PostgreSQL 18 and Valkey 9-alpine. The tags
(including latest) and sample credentials are unsuitable as release pins.
The synthetic package version is independent of the upstream release.
[PaperlessSnapshot](../../core/backend/internal/apppackage/upstreamlock/paperless.md)
must return ErrPaperlessProfile with v3.6.3 linux/amd64 observations.
The fixture binds web to webserver, database to db and broker to broker
by exact repository and platform manifest digest. The PostgreSQL index
is unsupported. No linked statement, signature or runtime is verified.

For a future authenticated Store adapter, expose only PaperlessPreview.
A current proposal has review.package candidate, review.production blocked,
imageProfile, placement and gui blocked, russianOCR and restore unknown.
On denial or stale authority the candidate indication disappears. Never
interpret this as install or open permission. No endpoint is added.

## Internal review

PlanPaperless checks a strict group declaration against a server selection,
complete peer inventory and registry snapshot. ReviewStart rechecks the
decision and revision at each step. The ordered private edges are web to
database TCP 5432 and web to broker TCP 6379. Port 8000 remains internal.
GUI exposure requires a separate LAN opt-in, TLS and upstream authentication.
No SSO, host publishing, inbound database or broker access, mail ingestion,
Tika or Gotenberg is proposed.

Credential slots are database login (web and database), broker login (web
and broker), and application secret (web only). Scope markers are distinct
per assignment and application. They grant no delivery. The existing managed
recipient profile cannot deliver this combination. Real custody, rotation,
bootstrap and private networking remain blocked. No default passwords.

| Ordered area | Required isolation |
| --- | --- |
| web data | Private application state and index |
| web media | Private writable originals and archives |
| web consume | Dedicated disposable intake copies only |
| web export | Separate restricted export staging |
| database | Durable PG18 /var/lib/postgresql |
| broker | Independent Valkey /data |

Web paths are fixed children of /usr/src/paperless. [Consumption removes
processed files](https://docs.paperless-ngx.com/usage/#the-consumption-directory).
Never attach Files, Shared, Family, scanner originals or Syncthing folders.
Dedicated and NoLinks are fixture assertions. No physical checks occur.
The generic DataPlan compares three logical service identities and registry
roots only. Its read-only media rule and fixed targets cannot represent
the full image layout. SameAllocation additionally compares all six slots
and credential scopes across recreation. This proves no persistence of bytes.
Physical placement, ownership, rootless startup and backups remain unknown.

## Future acceptance only

The [v3.6.3 Dockerfile](https://github.com/paperless-ngx/paperless-ngx/blob/v3.6.3/Dockerfile)
includes eng, deu, ita, spa and fra. PAPERLESS_OCR_LANGUAGE=rus cannot prove
Russian support. [Additional language installation](https://docs.paperless-ngx.com/configuration/#paperless_ocr_languages)
is forbidden for rootless containers. Do not enable startup downloads.
Require separately reviewed evidence of Russian language availability first.

After separate authorization upload two synthetic image-only documents in
the upstream UI, one with “Северный маяк” and an English control. Verify
completed processing, searchable indexed text and original SHA-256 for each.
Queue acceptance alone is insufficient. Require a complete protected
[export and isolated import](https://docs.paperless-ngx.com/administration/#backup)
on the same exact version into a fresh instance. Recheck originals, metadata
and search there. Neither exported files nor a healthy service prove recovery.
Preview always keeps restore and Russian OCR unknown.
