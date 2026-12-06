#!/bin/bash
set -Eeuo pipefail
umask 077
cd /run/usecloud-apt
stage=boot
phase=${1:-}
[[ $phase == source || $phase == restore ]]
[[ $(systemd-detect-virt --vm) == qemu ]]
report() { printf '%s\n' "$*" > /dev/ttyS1; }
fail() {
    report "USECLOUD_SCHEMA_FAILED stage=$stage status=$1 line=$2"
    sync
    systemctl --no-block poweroff || :
}
trap 'fail "$?" "$LINENO"' ERR
. /etc/os-release
[[ $ID == debian && $VERSION_ID == 13 && $(dpkg --print-architecture) == amd64 ]]
report "USECLOUD_SCHEMA_START Debian $VERSION_ID $(uname -r)"
export DEBIAN_FRONTEND=noninteractive
stage=packages
apt-get -o Acquire::Retries=2 update > apt.log 2>&1
apt-get -o Acquire::Retries=2 install -y --no-install-recommends postgresql ca-certificates >> apt.log 2>&1
systemctl start postgresql
stage=database
dbpass=$(od -An -v -tx1 -N24 /dev/urandom | tr -d ' \n')
test -n "$dbpass"
printf "CREATE ROLE usecloudfixture LOGIN PASSWORD '%s';\n" "$dbpass" | runuser -u postgres -- psql -v ON_ERROR_STOP=1 -At postgres >/dev/null
runuser -u postgres -- createdb -O usecloudfixture usecloudfixture
psqlq() { runuser -u postgres -- psql -v ON_ERROR_STOP=1 -At usecloudfixture "$@"; }
ownerpass=$(od -An -v -tx1 -N24 /dev/urandom | tr -d ' \n')
test -n "$ownerpass"
printf 'CLOUD_CORE_DATABASE_URL=postgresql://usecloudfixture:%s@127.0.0.1:5432/usecloudfixture\nCLOUD_CORE_BOOTSTRAP_PASSWORD=%s\nCLOUD_CORE_DEV_HTTP=1\n' "$dbpass" "$ownerpass" > /etc/usecloudos-core-fixture.env
chmod 0600 /etc/usecloudos-core-fixture.env
unset dbpass ownerpass

stage=install-core
exact=$(cat exact-source)
[[ $exact =~ ^[0-9a-f]{40}$ ]]
sha256sum --strict -c SHA256SUMS > payload-check.log
unit=usecloudos-core-fixture.service
pkg=usecloudos-core-systemd-fixture
version=0.0.0~aptfixture.1
dpkg -i a.deb > dpkg.log 2>&1
[[ $(dpkg-query -W -f '${Version}' "$pkg") == "$version" ]]
! systemctl is-active --quiet "$unit"
verify_core() { python3 build-check.py "$version" "$exact" > build-check.log 2>&1; }
start_core() {
    systemctl daemon-reload
    systemctl start "$unit"
    for _ in {1..30}; do
        if verify_core; then return; fi
        sleep 1
    done
    return 1
}
assert_registry() {
    [[ $(psqlq -c "SELECT count(*) FROM installed_apps WHERE id = 'recovery-example'") == 1 ]]
    [[ $(psqlq -c "SELECT record->'manifest'->'metadata'->>'name' FROM installed_apps WHERE id = 'recovery-example'") == 'Recovery Example' ]]
}
snapshot() {
    psqlq <<'SQL'
SELECT table_name, ordinal_position, column_name, data_type, is_nullable, coalesce(column_default, '') FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, ordinal_position;
SELECT name, applied_at FROM schema_migrations ORDER BY name;
SELECT id, record::text FROM installed_apps ORDER BY id;
SELECT app_id, version, digest, trust FROM app_versions ORDER BY app_id, version;
SELECT id, encode(bytes, 'hex') FROM recovery_fixture ORDER BY id;
SQL
}

stage=transfer
media=/mnt/usecloud-recovery-transfer
install -d -m 0700 "$media"
if [[ $phase == source ]]; then
    mount -t ext4 -o rw,nosuid,nodev,noexec LABEL=UCRECOVERY "$media"
    test ! -e "$media/baseline.dump"
    stage=baseline
    start_core
    psqlq -v "app=$(cat registry-record.json)" <<'SQL'
CREATE TABLE recovery_fixture (id integer primary key, bytes bytea not null);
INSERT INTO recovery_fixture VALUES (1, decode('637269746963616c00ff0a','hex'));
INSERT INTO installed_apps(id, record) VALUES ('recovery-example', :'app'::jsonb);
INSERT INTO app_versions(app_id, version, digest, trust) VALUES ('recovery-example','0.1.0','','unsigned');
SQL
    systemctl stop "$unit"
    start_core
    assert_registry
    systemctl stop "$unit"
    snapshot > "$media/baseline.state"
    test -s "$media/baseline.state"
    runuser -u postgres -- pg_dump --format=custom usecloudfixture > "$media/baseline.dump"
    pg_restore --list "$media/baseline.dump" > archive-list.log
    (cd "$media"; sha256sum baseline.dump baseline.state > SHA256SUMS)
    sync

    stage=divergent-schema
    psqlq -c 'ALTER TABLE installed_apps RENAME COLUMN record TO fixture_record_after_change' > divergence.log
    [[ $(psqlq -c "SELECT count(*) FROM installed_apps WHERE fixture_record_after_change IS NOT NULL") == 1 ]]
    systemctl start "$unit" > divergent-start.log 2>&1 || :
    failed=0
    for _ in {1..20}; do
        if systemctl is-failed --quiet "$unit"; then failed=1; break; fi
        sleep 1
    done
    [[ $failed == 1 ]]
    [[ $(systemctl show -p MainPID --value "$unit") == 0 ]]
    if verify_core; then false; fi
    journalctl --no-pager -o cat -u "$unit" -b > service.log
    python3 - service.log <<'CHECK_DIAGNOSTIC'
import json
import sys

with open(sys.argv[1], encoding="utf-8", errors="replace") as log:
    for line in log:
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if not isinstance(event, dict) or event.get("msg") != "cloud-core stopped":
            continue
        error = event.get("error")
        if isinstance(error, str) and 'column "record" does not exist' in error and "SQLSTATE 42703" in error:
            break
    else:
        raise SystemExit(1)
CHECK_DIAGNOSTIC
    umount "$media"
    report "USECLOUD_SCHEMA_SOURCE_OK source=$exact same-build-refused=ok backup=verified"
else
    mount -t ext4 -o ro,noload,nosuid,nodev,noexec LABEL=UCRECOVERY "$media"
    stage=restore
    (cd "$media"; sha256sum --strict -c SHA256SUMS) > transfer-check.log
    [[ $(psqlq -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'") == 0 ]]
    runuser -u postgres -- pg_restore --exit-on-error --single-transaction --no-owner --no-acl --role=usecloudfixture --dbname=usecloudfixture < "$media/baseline.dump" > restore.log 2>&1
    assert_registry
    snapshot > restored.state
    cmp -- "$media/baseline.state" restored.state
    stage=restored-core
    start_core
    assert_registry
    snapshot > running.state
    cmp -- "$media/baseline.state" running.state
    systemctl stop "$unit"
    digest=$(sha256sum running.state)
    digest=${digest%% *}
    [[ $digest =~ ^[0-9a-f]{64}$ ]]
    umount "$media"
    report "USECLOUD_SCHEMA_RESTORE_OK source=$exact same-build-healthy=ok registry=unchanged state=$digest"
fi
sync
systemctl --no-block poweroff
