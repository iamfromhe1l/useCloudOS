#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
work=${BRIDGE_BIN:?}
bin=${1:?}
src=$PWD/scripts/ci/snapshot-bridge
bk=apps/backup/backend/cmd/backup-service
gw=core/backend/internal/gateway
require_test() {
  if grep -Eq '^[[:space:]]*--- SKIP:' "$1"; then
    echo "Unexpected skip in diff contract" >&2
    return 1
  fi
  grep -Fq -- "--- PASS: $2 (" "$1"
}
python3 -IB -m unittest discover -s "$src" -p test_diff_fixture.py -v 2>&1 | tee "$work/diff-oracle"
grep -qx 'Ran 3 tests in .*s' "$work/diff-oracle"
grep -qx 'OK' "$work/diff-oracle"
mkdir "$work/vectors"
python3 -IB "$src/diff_fixture.py" "$work/vectors"

# Build only test binaries. Keep the previous-release handler and Core pinned.
legacy=19f8c815ae6a26f2a03abdb951ea2144ba904542
repo=.
if [[ -d .legacy-diff/.git ]]; then repo=.legacy-diff; fi
mkdir "$work/pre"
git -C "$repo" archive "$legacy" apps/backup/backend apps/backup/manifest core/backend | tar -x -C "$work/pre"
cp "$src/diff_legacy.go.txt" "$work/pre/$bk/diff_bridge_test.go"
cp "$src/diff_core_legacy.go.txt" "$work/pre/$gw/diff_bridge_test.go"
(cd "$work/pre/$bk" && GOWORK=off go test -race -c -o "$work/legacy-backup" .)
(cd "$work/pre/$gw" && GOWORK=off DIFF_BACKUP="$work/legacy-backup" go test -race -count=1 -v -run '^TestLegacyDiffGateway$' .) | tee "$work/old-diff"
require_test "$work/old-diff" TestLegacyDiffGateway

printf '{"Replace":{"%s":"%s","%s":"%s","%s":"%s","%s":"%s"}}' \
  "$PWD/$bk/diff_bridge_test.go" "$src/diff_legacy.go.txt" \
  "$PWD/$gw/search_protected_test.go" "$src/search_gateway.go.txt" \
  "$PWD/$gw/diff_bridge_test.go" "$src/diff_core_legacy.go.txt" \
  "$PWD/$gw/diff_protected_test.go" "$src/diff_gateway.go.txt" > "$work/diff-overlay.json"
go test -race -overlay "$work/diff-overlay.json" -c -o "$work/new-backup" "./$bk"
export DIFF_BACKUP="$work/new-backup"
(cd "$work/pre/$gw" && GOWORK=off go test -race -count=1 -v -run '^TestLegacyDiffGateway$' .) | tee "$work/old-core"
require_test "$work/old-core" TestLegacyDiffGateway
"$bin/createdb" -h "$work" diff
DIFF_VECTORS="$work/vectors" go test -race -count=1 -v -overlay "$work/diff-overlay.json" \
  -run '^TestProtectedDiffBridge$' "./$gw" | tee "$work/diff"
require_test "$work/diff" TestProtectedDiffBridge
grep -Fq 'Protected snapshot diff: both directions, stale pair, separators, integrity, bounds and five late denials verified' "$work/diff"
grep -Fq 'Protected diff UI: 5 explicit comparisons, both directions, cancelled, stale, denied' "$work/diff"
grep -Fq 'Protected diff recovery: 5 previews, 4 confirmed reads, 2 creates, collision, cancel, late denial and lost response' "$work/diff"
