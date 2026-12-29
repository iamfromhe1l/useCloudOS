#!/usr/bin/env bash
# Run from the repository root after build:shared and the Core production build.
set -euo pipefail
umask 077
export GOTOOLCHAIN=local
bin=${1:-/usr/lib/postgresql/16/bin}
test -s core/frontend/dist/index.html
work=$(mktemp -d "${TMPDIR:-/tmp}/health.XXXXXXXX")
cleanup() {
  if [[ -f "$work/data/postmaster.pid" ]]; then
    "$bin/pg_ctl" -D "$work/data" -m fast -w -t 30 stop || exit 1
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
export USECLOUD_HEALTH_BINARY="$work/platform.test"
go test -race -c -o "$USECLOUD_HEALTH_BINARY" ./core/backend/internal/platform
"$bin/initdb" -D "$work/data" --auth-local=peer --auth-host=reject -E UTF8 --no-locale >/dev/null
"$bin/pg_ctl" -D "$work/data" -l "$work/postgres.log" \
  -o "-c listen_addresses='' -k $work" -w -t 30 start
export USECLOUD_TEST_DATABASE_URL="postgres:///postgres?host=$work&sslmode=disable"
# The parent test alone can pass without PostgreSQL. Require its live subtest.
go test -race -count=1 -timeout 1m -v -run '^TestUPSAccess$/^protected$' \
  ./core/backend/internal/api | tee "$work/ups.log"
grep -Eq '^[[:space:]]*--- PASS: TestUPSAccess/protected \(' "$work/ups.log"
if grep -q -- '--- SKIP:' "$work/ups.log"; then exit 1; fi
export PLAYWRIGHT_JSON_OUTPUT_FILE="$work/report.json"
./node_modules/.bin/playwright test --config scripts/ci/storage-health.config.ts \
  --project=compact --project=desktop --workers=2 --grep 'Protected (drive health|UPS evidence|storage backing)' \
  --output "$work/results" --reporter=list,json
python3 -I scripts/ci/storage-health-report.py "$work/report.json"
