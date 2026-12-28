#!/usr/bin/env bash
# Opt-in contract only. Always create a private local cluster; ignore any DSN.
set -euo pipefail
umask 077
bin=${1:-/usr/lib/postgresql/16/bin}
test -s core/frontend/dist/index.html
test -s core/frontend/tests/store-archive-contract.mjs
work=$(mktemp -d /tmp/store-contract.XXXXXXXX)
cleanup() {
  if [[ -f "$work/data/postmaster.pid" ]]; then
    "$bin/pg_ctl" -D "$work/data" -m fast -w -t 30 stop || exit 1
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
"$bin/initdb" -D "$work/data" --auth-local=peer --auth-host=reject -E UTF8 --no-locale
"$bin/pg_ctl" -D "$work/data" -l "$work/postgres.log" \
  -o "-c listen_addresses='' -k $work" -w -t 30 start
export USECLOUD_TEST_DATABASE_URL="postgres:///postgres?host=$work&sslmode=disable"
export USECLOUD_STORE_BROWSER=1
go test -tags storebrowser -race -count=1 -timeout 2m -v \
  -run '^TestStoreArchiveBrowser$' ./core/backend/internal/apppackage | tee "$work/result"
# A missing build tag, renamed test or skip must not silently pass.
grep -q '^--- PASS: TestStoreArchiveBrowser (' "$work/result"
go vet -tags storebrowser ./core/backend/internal/apppackage
