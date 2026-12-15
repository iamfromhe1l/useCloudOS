# Source from a disposable signed-APT fixture that already defines psqlq.
# The caller opens the SQL before psqlq switches to the postgres account.
registry_fixture_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)

seed_apt_registry() {
    local fixture
    fixture=$(cat "$registry_fixture_dir/apt-registry-fixture.json") || return
    psqlq -X -v ON_ERROR_STOP=1 -v "registry_fixture=$fixture" \
        < "$registry_fixture_dir/apt-registry-seed.sql"
}

check_apt_registry() {
    local checkpoint=${1:?Expected checkpoint filename}
    psqlq -X -v ON_ERROR_STOP=1 -At < "$registry_fixture_dir/apt-registry-snapshot.sql" \
        > "$checkpoint" || return
    python3 -I "$registry_fixture_dir/apt-registry-check.py" "$checkpoint"
}
