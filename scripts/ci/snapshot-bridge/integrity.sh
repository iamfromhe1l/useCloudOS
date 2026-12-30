#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
work=${BRIDGE_BIN:?}
src=$PWD/scripts/ci/snapshot-bridge
gw=core/backend/internal/gateway
export USECLOUD_TEST_DATABASE_URL="postgres:///postgres?host=$work&sslmode=disable"
export COMPARE_MANIFEST="$PWD/apps/files/manifest/manifest.yaml"
legacy=288647bfa3723121d95eae21eefb54de79c4c6f8
repo=.
if [[ -d .legacy-integrity/.git ]]; then repo=.legacy-integrity; fi
pre=$work/pre-integrity
mkdir "$pre"
git -C "$repo" archive "$legacy" core/backend apps/files/backend | tar -x -C "$pre"
cp "$src/folder_compare.go.txt" "$pre/$gw/compare_bridge_test.go"
cp "$src/integrity.go.txt" "$pre/$gw/integrity_bridge_test.go"
(cd "$pre/apps/files/backend" && GOWORK=off go build -o "$work/old-files" ./cmd/files-service)
printf '{"Replace":{"%s":"%s","%s":"%s"}}' \
  "$PWD/$gw/compare_bridge_test.go" "$src/folder_compare.go.txt" \
  "$PWD/$gw/integrity_bridge_test.go" "$src/integrity.go.txt" > "$work/integrity.json"
export INTEGRITY_CASE USECLOUD_TEST_FILES_SERVICE
for INTEGRITY_CASE in old_core old_files current; do
  USECLOUD_TEST_FILES_SERVICE="$work/files"
  if [[ $INTEGRITY_CASE == old_files ]]; then USECLOUD_TEST_FILES_SERVICE="$work/old-files"; fi
  log="$work/integrity-$INTEGRITY_CASE"
  if [[ $INTEGRITY_CASE == old_core ]]; then
    (cd "$pre/$gw" && GOWORK=off go test -race -count=1 -v -run '^TestIntegrityBridge$' .) | tee "$log"
  else
    go test -race -overlay "$work/integrity.json" -count=1 -v -run '^TestIntegrityBridge$' "./$gw" | tee "$log"
  fi
  if grep -q -- '--- SKIP:' "$log"; then exit 1; fi
  grep -q '^--- PASS: TestIntegrityBridge (' "$log"
done
grep -Fq 'Legacy integrity: old Core 404, private denied' "$work/integrity-old_core"
grep -Fq 'Legacy integrity: old Files 503, private denied' "$work/integrity-old_files"
grep -Fq 'Protected integrity: entries, exact abc and empty digests, malformed, cancelled, stale, oversize, active mutation and read revocation' "$work/integrity-current"
go test -race -overlay "$work/integrity.json" -count=1 -timeout 90s -v -run '^TestIntegrityUI$' "./$gw" | tee "$work/integrity-ui"
if grep -q -- '--- SKIP:' "$work/integrity-ui"; then exit 1; fi
grep -q '^--- PASS: TestIntegrityUI (' "$work/integrity-ui"
grep -Fq 'Protected integrity UI: 6 explicit reads, local comparison, cancel, switch, malformed, late denial, unchanged files' "$work/integrity-ui"
