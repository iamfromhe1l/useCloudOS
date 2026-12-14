# Platform and application data

PostgreSQL is the platform source of truth. Migrations record users, sessions,
settings, installed apps, versions, capability grants, events, notifications and
job foundation. Registry snapshots and normalized grants are written together
in one transaction. Browser launcher lists derive from this registry.

Core does not become every application's database. An app may own SQLite,
filesystem metadata or its own PostgreSQL database/schema. Migration hooks must
belong to that app; package rollback does not automatically undo data migrations.

Filesystem contract:

| Path                                    | Owner/purpose                                      |
| --------------------------------------- | -------------------------------------------------- |
| `/usr/local/bin/cloud-core`             | Platform executable                                |
| `/etc/usecloud`                         | Platform configuration and private dev credentials |
| `/var/lib/usecloud/apps/<id>/<version>` | Installed package binaries/assets                  |
| `/var/lib/usecloud/apps/<id>/current`   | Current version pointer                            |
| `/var/lib/usecloud/data/<id>`           | Persistent application data                        |
| `/run/usecloud/apps/<id>`               | Ephemeral sockets/state                            |
| `/var/lib/usecloud/catalog`             | Local development catalog packages                 |
| `/data/platform/postgresql`             | Persistent development PostgreSQL volume           |

Uninstall retains app data unless explicit purge is requested and confirmed.
Updates stage a new version, stop/start and health-check the service, preserve the
old artifact for rollback and only then switch metadata/current pointer.
This is a foundation, not a crash-proof transactional filesystem/database updater.
Concurrent multi-process installers, power-loss recovery and app data migration
hooks need a later durable-job design.

Development overrides package/data/catalog paths to `/data/platform/apps`,
`/data/platform/app-data` and `/data/platform/catalog`. Credentials are retained
privately under `/data/platform/config` and copied to `/etc/usecloud` on bootstrap.
Lima VM reset retains this disk. After reset, rerun bootstrap/install and restart
installed apps to recreate systemd units and sockets. Production uses the FHS
defaults and must back up registry and app data.


## Conditional family document space (UC-113)

Core stores explicit household membership and a stable subject per existing
account incarnation; Files owns folder metadata, grants and document contents.
A separately prepared private `family` root, outside the app-private purge
lifecycle and independent of Shared storage, is required. There is no
automatic root preparation, migration, fallback or movement of old documents.
Normal app uninstall/purge does not own this private family contour.
Exclusion or account deletion does not erase or transfer documents.
Re-enrollment of the same existing account restores intended ownership
independently of the new membership generation; prior folder grants remain
inactive. An unrelated replacement account cannot inherit ownership.

Core migrations 004/005 require a separately authorized fresh and pre-feature
PostgreSQL upgrade qualification. Private root/systemd/package lifecycle,
actual retention and Backup coverage are not verified by synthetic browser
or native-process tests. See [family foundation](../../apps/files/FAMILY-FOUNDATION.md)
for prerequisites and limits; UC-113 runtime remains BLOCKED.
