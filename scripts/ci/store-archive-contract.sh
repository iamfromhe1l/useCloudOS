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
  -run '^Test(StoreArchiveBrowser|StoreSupplyEvidence|SupplyHTTP|SupplyAdapter|SupplyBrowserFixture|SupplyLeaf|SupplyProjection|MemosCandidateHTTP|MemosSnapshot|MemosCorruption|MemosDescriptorBinding)$' ./core/backend/internal/{apppackage,platform,apppackage/upstreamlock} 2>&1 |
  awk '/REDACT-ME|synthetic-private-descriptor/ { leak=1; next } { print } END { if (leak) exit 1 }' |
  tee "$work/result"
# A missing build tag, renamed test or skip must not silently pass.
for name in StoreArchiveBrowser StoreSupplyEvidence SupplyHTTP SupplyAdapter SupplyBrowserFixture SupplyLeaf SupplyProjection MemosCandidateHTTP MemosSnapshot MemosCorruption MemosDescriptorBinding; do
  grep -q "^--- PASS: Test$name (" "$work/result"
done
grep -q 'MEMOS_BROWSER_PASS$' "$work/result"
grep -q 'SUPPLY_BROWSER_PASS$' "$work/result"
if grep -q -- '--- SKIP:' "$work/result"; then exit 1; fi
go vet -tags storebrowser ./core/backend/internal/apppackage
