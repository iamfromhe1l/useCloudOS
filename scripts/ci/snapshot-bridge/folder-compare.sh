#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
work=${BRIDGE_BIN:?}
src=$PWD/scripts/ci/snapshot-bridge
gw=core/backend/internal/gateway
export USECLOUD_TEST_DATABASE_URL="postgres:///postgres?host=$work&sslmode=disable"
export USECLOUD_TEST_FILES_SERVICE="$work/files"
export COMPARE_MANIFEST="$PWD/apps/files/manifest/manifest.yaml"
require_pass() {
  if grep -Eq '^[[:space:]]*--- SKIP:' "$1"; then return 1; fi
  grep -Fq -- "--- PASS: $2 (" "$1"
}
# The prior Core must route against today's manifest and today's Files binary.
legacy=d0155db8419465b17b18efdf7dfd94387dea6039
repo=.
if [[ -d .legacy-folder-compare/.git ]]; then repo=.legacy-folder-compare; fi
pre=$(mktemp -d "$work/fc.XXXXXXXX")
git -C "$repo" archive "$legacy" core/backend | tar -x -C "$pre"
cp "$src/folder_compare.go.txt" "$pre/$gw/compare_bridge_test.go"
(cd "$pre/$gw" && GOWORK=off COMPARE_CORE=legacy go test -race -count=1 -timeout 60s -v -run '^TestFolderCompareBridge$' .) | tee "$work/old-compare"
require_pass "$work/old-compare" TestFolderCompareBridge
grep -Fq 'Legacy folder compare: public 404, private 403, encoded 403' "$work/old-compare"
printf '{"Replace":{"%s":"%s"}}' "$PWD/$gw/compare_bridge_test.go" "$src/folder_compare.go.txt" > "$work/fc.json"
COMPARE_CORE=current go test -race -overlay "$work/fc.json" -count=1 -timeout 90s -v -run '^Test(ProtectedFolderCompare|FolderCompare.*)$' "./$gw" | tee "$work/new-compare"
for test in Bridge Request Projection Budgets Tree RepresentedBytes Depth; do
  require_pass "$work/new-compare" "TestFolderCompare$test"
done
require_pass "$work/new-compare" TestProtectedFolderCompare
grep -Fq 'Protected folder compare: two roles, two modes, hidden, unsupported, limit, five late denials, cancellation' "$work/new-compare"
