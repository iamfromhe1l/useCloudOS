#!/bin/bash
set -Eeuo pipefail
umask 077
cd /run/usecloud-apt
stage=boot
report() { printf '%s\n' "$*" > /dev/ttyS1; }
fail() {
    report "USECLOUD_APT_FAILED stage=$stage status=$1 line=$2"
    case "$stage" in
      packages|apt-*) if [[ -f apt.log ]]; then tail -n 15 apt.log > /dev/ttyS0 || :; fi ;;
    esac
    sync
    systemctl --no-block poweroff || :
}
trap 'fail "$?" "$LINENO"' ERR
. /etc/os-release
[[ $ID == debian && $VERSION_ID == 13 && $(dpkg --print-architecture) == amd64 ]]
report "USECLOUD_APT_START Debian $VERSION_ID $(uname -r)"
export DEBIAN_FRONTEND=noninteractive
stage=packages
apt-get -o Acquire::Retries=2 update > apt.log 2>&1
apt-get -o Acquire::Retries=2 install -y --no-install-recommends postgresql apt-utils gnupg jq ca-certificates >> apt.log 2>&1
systemctl start postgresql
stage=database
dbpass=$(od -An -v -tx1 -N24 /dev/urandom | tr -d ' \n')
test -n "$dbpass"
printf "CREATE ROLE usecloudfixture LOGIN PASSWORD '%s';\n" "$dbpass" | runuser -u postgres -- psql -v ON_ERROR_STOP=1 -At postgres >/dev/null
runuser -u postgres -- createdb -O usecloudfixture usecloudfixture
psqlq() { runuser -u postgres -- psql -v ON_ERROR_STOP=1 -At usecloudfixture "$@"; }
psqlq -c "CREATE TABLE apt_fixture (id integer primary key, bytes bytea not null); INSERT INTO apt_fixture VALUES (1, decode('637269746963616c00ff0a','hex'))" >/dev/null
ownerpass=$(od -An -v -tx1 -N24 /dev/urandom | tr -d ' \n')
test -n "$ownerpass"
printf 'CLOUD_CORE_DATABASE_URL=postgresql://usecloudfixture:%s@127.0.0.1:5432/usecloudfixture\nCLOUD_CORE_BOOTSTRAP_PASSWORD=%s\nCLOUD_CORE_DEV_HTTP=1\n' "$dbpass" "$ownerpass" > /etc/usecloudos-core-fixture.env
chmod 0600 /etc/usecloudos-core-fixture.env
unset dbpass ownerpass
stage=signer
pkg=usecloudos-core-systemd-fixture
unit=usecloudos-core-fixture.service
v_a=0.0.0~aptfixture.1
v_b=0.0.0~aptfixture.2
exact=$(cat exact-source)
[[ $exact =~ ^[0-9a-f]{40}$ ]]
repo=/var/lib/usecloud-apt-fixture/repo
install -d -m 0755 "$repo"
install -d -m 0700 /run/usecloud-apt/gnupg
export GNUPGHOME=/run/usecloud-apt/gnupg
signer=fixture-release@example.invalid
gpg --batch --pinentry-mode loopback --passphrase '' --quick-generate-key "$signer" ed25519 sign 1d > signer.log 2>&1
gpg --batch --export "$signer" > /var/lib/usecloud-apt-fixture/fixture-release.gpg
test -s /var/lib/usecloud-apt-fixture/fixture-release.gpg
chmod 0755 /var/lib/usecloud-apt-fixture
chmod 0644 /var/lib/usecloud-apt-fixture/fixture-release.gpg
printf 'deb [arch=amd64 signed-by=/var/lib/usecloud-apt-fixture/fixture-release.gpg] file:%s ./\n' "$repo" > fixture.list
install -d -m 0755 /var/lib/usecloud-apt-fixture/lists
source_opts=(-o "Dir::Etc::sourcelist=$PWD/fixture.list" -o Dir::Etc::sourceparts=- -o Dir::State::lists=/var/lib/usecloud-apt-fixture/lists)
publish() {
    local package=$1
    (
        cd "$repo"
        if [[ -f core.deb ]]; then rm -- core.deb; fi
        install -m 0644 "$package" core.deb
        apt-ftparchive packages . > /run/usecloud-apt/Packages
        install -m 0644 /run/usecloud-apt/Packages Packages
        apt-ftparchive release . > /run/usecloud-apt/Release
        gpg --batch --yes --local-user "$signer" --output /run/usecloud-apt/InRelease --clearsign /run/usecloud-apt/Release
        install -m 0644 /run/usecloud-apt/InRelease InRelease
    )
}
apt_fixture() {
    local version=$1
    apt-get "${source_opts[@]}" -o APT::Update::Error-Mode=any update > apt.log 2>&1
    shift
    apt-get "${source_opts[@]}" -y --no-install-recommends "$@" install "$pkg=$version" >> apt.log 2>&1
    [[ $(dpkg-query -W -f '${Version}' "$pkg") == "$version" ]]
    jq -e --arg v "$version" --arg s "$exact" '.version==$v and .commit==$s' /usr/lib/usecloudos-core-fixture/package-build.json >/dev/null
}
verify_running() { python3 build-check.py "$1" "$exact" > build-check.log 2>&1; }
wait_running() {
    local version=$1
    for _ in {1..30}; do
        if verify_running "$version"; then return; fi
        sleep 1
    done
    return 1
}
main_pid() { systemctl show -p MainPID --value "$unit"; }
snapshot() {
    psqlq -c 'SELECT id, encode(bytes, '\''hex'\'') FROM apt_fixture ORDER BY id; SELECT name,applied_at FROM schema_migrations ORDER BY name; SELECT count(*) FROM installed_apps; SELECT count(*) FROM app_permissions;'
}
stage=apt-install-a
publish "$PWD/a.deb"
apt_fixture "$v_a"
if systemctl is-active --quiet "$unit"; then false; fi
systemctl daemon-reload
systemctl start "$unit"
wait_running "$v_a"
pid_a=$(main_pid)
[[ $pid_a =~ ^[1-9][0-9]*$ ]]
snapshot > state-a
test -s state-a
report 'USECLOUD_APT_CHECK signed-install-a=ok runtime-a=ok'
stage=apt-upgrade-b
publish "$PWD/b.deb"
apt_fixture "$v_b"
[[ $(main_pid) == "$pid_a" ]]
verify_running "$v_a"
if verify_running "$v_b"; then false; fi
snapshot > state-before-restart
cmp state-a state-before-restart
report 'USECLOUD_APT_CHECK signed-upgrade-b=ok runtime-a-unchanged=ok'
stage=restart-b
systemctl daemon-reload
systemctl restart "$unit"
wait_running "$v_b"
pid_b=$(main_pid)
[[ $pid_b =~ ^[1-9][0-9]*$ && $pid_b != "$pid_a" ]]
snapshot > state-b
cmp state-a state-b
report 'USECLOUD_APT_CHECK signed-upgrade-restart-b=ok state=unchanged'

# This is a package-only downgrade of same-source, same-schema fixtures.
stage=apt-downgrade-a
publish "$PWD/a.deb"
apt-get "${source_opts[@]}" -o APT::Update::Error-Mode=any update > apt.log 2>&1
if LC_ALL=C apt-get "${source_opts[@]}" -y --no-install-recommends install "$pkg=$v_a" >> apt.log 2>&1; then
    false
fi
grep -Fq 'Packages were downgraded and -y was used without --allow-downgrades.' apt.log
[[ $(dpkg-query -W -f '${Version}' "$pkg") == "$v_b" ]]
[[ $(main_pid) == "$pid_b" ]]
verify_running "$v_b"

apt_fixture "$v_a" --allow-downgrades
[[ $(main_pid) == "$pid_b" ]]
verify_running "$v_b"
if verify_running "$v_a"; then false; fi
snapshot > state-downgrade-before-restart
cmp state-a state-downgrade-before-restart
report 'USECLOUD_APT_CHECK default-downgrade-refused=ok signed-opt-in-downgrade-a=ok runtime-b-unchanged=ok'
stage=restart-a
systemctl daemon-reload
systemctl restart "$unit"
wait_running "$v_a"
pid_final=$(main_pid)
[[ $pid_final =~ ^[1-9][0-9]*$ && $pid_final != "$pid_b" && $pid_final != "$pid_a" ]]
snapshot > state-final
cmp state-a state-final
report 'USECLOUD_APT_CHECK downgrade-restart-a=ok state=unchanged'
systemctl stop "$unit"
stage=evidence
apt_version=$(apt-get --version | awk 'NR==1 {v=$2} END {print v}')
[[ $apt_version =~ ^[0-9][0-9.]+$ ]]
digest=$(sha256sum state-final)
digest=${digest%% *}
[[ $digest =~ ^[0-9a-f]{64}$ ]]
report "USECLOUD_APT_OK Debian $VERSION_ID APT $apt_version source=$exact state=$digest"
sync
systemctl --no-block poweroff
