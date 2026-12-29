#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
work=${BRIDGE_BIN:?}
bin=${1:?}
src=$PWD/scripts/ci/snapshot-bridge
bk=apps/backup/backend/cmd/backup-service
gw=core/backend/internal/gateway
legacy=be548ba3e10e06338721327f285a2cc3410106ea
repo=.
if [[ -d .legacy-search/.git ]]; then repo=.legacy-search; fi
pre=$work/pre-search
mkdir "$pre"
git -C "$repo" archive "$legacy" apps/backup/backend apps/backup/manifest core/backend | tar -x -C "$pre"
cp "$src/diff_legacy.go.txt" "$pre/$bk/diff_bridge_test.go"
for name in diff_gateway diff_core_legacy search_legacy; do
  cp "$src/$name.go.txt" "$pre/$gw/${name}_test.go"
done
(cd "$pre/$bk" && GOWORK=off go test -race -c -o "$work/pre-search-backup" .)
for SEARCH_CASE in old_old old_new; do
  service=$work/new-backup
  if [[ $SEARCH_CASE == old_old ]]; then service=$work/pre-search-backup; fi
  "$bin/createdb" -h "$work" "$SEARCH_CASE"
  (cd "$pre/$gw" && GOWORK=off SEARCH_CASE="$SEARCH_CASE" DIFF_BACKUP="$service" go test -race -count=1 -v -run '^TestOldSearchCore$' .) | tee "$work/$SEARCH_CASE"
  grep -Fq "Old Core search rejected 400 without archive $SEARCH_CASE" "$work/$SEARCH_CASE"
  grep -q '^--- PASS: TestOldSearchCore (' "$work/$SEARCH_CASE"
  if grep -q -- '--- SKIP:' "$work/$SEARCH_CASE"; then exit 1; fi
done
python3 -IB -m unittest discover -s "$src" -p test_search_fixture.py -v 2>&1 | tee "$work/search-oracle"
grep -qx 'Ran 4 tests in .*s' "$work/search-oracle"
grep -qx 'OK' "$work/search-oracle"
export SEARCH_VECTORS=$work/search-vectors DIFF_VECTORS=$work/search-vectors
python3 -IB "$src/search_fixture.py" "$SEARCH_VECTORS"
for tar in "$SEARCH_VECTORS"/*.tar; do
  mkdir "${tar%.tar}"
  cp "$tar" "${tar%.tar}/after"
  cp "$SEARCH_VECTORS/previous.tar" "${tar%.tar}/before"
done
for SEARCH_CASE in old_service current_search; do
  service=$work/new-backup
  if [[ $SEARCH_CASE == old_service ]]; then service=$work/pre-search-backup; fi
  "$bin/createdb" -h "$work" "$SEARCH_CASE"
  SEARCH_CASE="$SEARCH_CASE" DIFF_BACKUP="$service" go test -race -count=1 -v -overlay "$work/diff-overlay.json" \
    -run '^TestProtectedSearchBridge$' "./$gw" | tee "$work/$SEARCH_CASE"
  grep -q '^--- PASS: TestProtectedSearchBridge (' "$work/$SEARCH_CASE"
  if grep -q -- '--- SKIP:' "$work/$SEARCH_CASE"; then exit 1; fi
done
grep -Fq 'Current Core old Backup search unavailable 503 without archive' "$work/old_service"
grep -Fq 'Protected search: 9 archives, 17 projections, other plan, previous version, stale and five late denials' "$work/current_search"
grep -Fq 'Protected search UI: 7 explicit searches, two paths, exact Unicode, complete empty, cancel, stale, denied, one verified copy' "$work/current_search"
