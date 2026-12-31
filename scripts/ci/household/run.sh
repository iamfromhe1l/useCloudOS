#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../../.."
src=$PWD/scripts/ci/household
[[ $EUID != 0 ]]
build=(core apps/files apps/backup)
if (( $# )); then
  [[ $# == 1 && $1 == --reuse-app-builds ]]
  for app in files backup; do
    [[ -s apps/$app/frontend/dist/index.js ]]
  done
  build=(core)
fi
for key in ${!PG@}; do unset "$key"; done
unset USECLOUD_TEST_DATABASE_URL CLOUD_CORE_DATABASE_URL USECLOUD_TEST_RESTIC
export GOTOOLCHAIN=local
work=$(mktemp -d "${TMPDIR:-/tmp}/journey.XXXXXXXX")
[[ "$work" =~ ^/[a-zA-Z0-9_./-]+$ && ${#work} -le 65 ]]
source "$src/services.sh"
bash "$src/services-test.sh"
children=()
cleanup() {
  local rc=$?
  stop_services || rc=1
  if [[ -e $work/db/postmaster.pid ]]; then
    pg_ctl -D "$work/db" -m fast -w stop || exit 1
  fi
  rm -rf -- "$work"
  return "$rc"
}
trap cleanup EXIT
export JOURNEY=$work TMPDIR=$work
for ui in "${build[@]}"; do
  (cd "$ui/frontend" && npm run build)
done
bk=$PWD/apps/backup/backend/cmd/backup-service
core=$PWD/core/backend/internal/platform
printf '{"Replace":{"%s":"%s","%s":"%s"}}' "$bk/household_test.go" "$src/backup.go.txt" "$core/household_test.go" "$src/core.go.txt" >"$work/overlay.json"
go build -race -o "$work/files" ./apps/files/backend/cmd/files-service
go test -race -overlay "$work/overlay.json" -c -o "$work/backup" "$bk"
initdb -D "$work/db" --auth-local=peer --auth-host=reject --no-locale -E UTF8 >/dev/null
pg_ctl -D "$work/db" -o "-h '' -k $work" -l "$work/postgres.log" -w start
mkdir -p "$work"/{run/{files,backup},shared/{Album/nested,Recovered},family/{documents,metadata}}
USECLOUD_FAMILY_ROOT="$work/family" "$work/files" --prepare-family
env -i GORACE=halt_on_error=1 USECLOUD_STORAGE_ROOT="$work/shared" USECLOUD_STORAGE_WRITE=1 USECLOUD_FAMILY_ROOT="$work/family" USECLOUD_APP_SOCKET="$work/run/files/files.sock" "$work/files" >"$work/files.log" 2>&1 &
children+=("$!")
env -i GORACE=halt_on_error=1 JOURNEY="$work" TMPDIR="$work" "$work/backup" -test.run '^TestHouseholdService$' -test.v -test.timeout=3m >"$work/backup.log" 2>&1 &
children+=("$!")
for app in files backup; do
  sock="$work/run/$app/$app.sock"
  for ((i=0;i<100;i++)); do
    [[ -S $sock ]] && break
    sleep 0.05
  done
  [[ -S $sock ]]
done
export JOURNEY_REPO=$PWD
go test -race -overlay "$work/overlay.json" -count=1 -timeout=2m -v -run '^TestHouseholdJourney$' "$core" | tee "$work/log"
grep -q '^--- PASS: TestHouseholdJourney (' "$work/log"
! grep -q -- '--- SKIP:' "$work/log" || exit 1
grep -Fxq HOUSEHOLD_BROWSER_COMPLETE "$work/log"
finish_journey
