#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../../.."
work=$(mktemp -d "${TMPDIR:-/tmp}/snapshot.XXXXXXXX")
bin=${1:-/usr/lib/postgresql/16/bin}
cleanup() {
  if [[ -f "$work/data/postmaster.pid" ]]; then
    "$bin/pg_ctl" -D "$work/data" -m fast -w -t 30 stop || exit 1
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
export TMPDIR=$work
src=$PWD/scripts/ci/snapshot-bridge
python3 -IB -m unittest discover -s "$src" -p test_folder_export.py -v 2>&1 | tee "$work/oracle"
grep -qx 'Ran 6 tests in .*s' "$work/oracle"
grep -qx 'OK' "$work/oracle"
python3 -IB -m unittest discover -s "$src" -p test_compare_fixture.py -v 2>&1 | tee "$work/compare"
grep -qx 'Ran 8 tests in .*s' "$work/compare"
grep -qx 'OK' "$work/compare"
node --test --test-reporter=tap "$src/identical-files.test.mjs" | tee "$work/identical"
grep -Fxq '# pass 3' "$work/identical"
grep -Fxq '# skipped 0' "$work/identical"
python3 -IB -m unittest discover -s "$src" -p test_subtree_fixture.py -v 2>&1 | tee "$work/subtree"
grep -qx 'Ran 7 tests in .*s' "$work/subtree"
grep -qx 'OK' "$work/subtree"
node --test --test-reporter=tap "$src/subtree-browser.test.mjs" | tee "$work/subtree-url"
grep -Fxq '# pass 1' "$work/subtree-url"
grep -Fxq '# skipped 0' "$work/subtree-url"
bk=apps/backup/backend/cmd/backup-service
gw=core/backend/internal/gateway
fs=apps/files/backend/internal/files
printf '{"Replace":{"%s":"%s","%s":"%s","%s":"%s"}}' "$PWD/$bk/bridge_test.go" "$src/backup.go.txt" "$PWD/$gw/bridge_test.go" "$src/gateway.go.txt" "$PWD/$fs/bridge_test.go" "$src/usage.go.txt" > "$work/overlay.json"
go build -o "$work/files" ./apps/files/backend/cmd/files-service
go test -race -overlay "$work/overlay.json" -c -o "$work/backup" "./$bk"
# go test exits successfully for both an empty selection and a skipped test.
require_pass() {
  local log=$1 name
  shift
  if grep -Eq '^[[:space:]]*--- SKIP:' "$log"; then
    echo "Unexpected skip in snapshot contract" >&2
    return 1
  fi
  for name in "$@"; do
    grep -q "^--- PASS: $name (" "$log" || { echo "Missing PASS: $name" >&2; return 1; }
  done
}
go test -race -overlay "$work/overlay.json" -count=1 -v -run '^Test(FolderUsage.*|BridgeUsageBusy|Duplicate.*|Compare.*|Integrity.*)$' "./$fs" | tee "$work/usage"
require_pass "$work/usage" TestIntegrityHandler TestIntegrityChangedDuringRead TestIntegrityCancellationHoldsSlot TestIntegrityReadBudget
require_pass "$work/usage" TestCompareTreesWire TestCompareBoundary TestCompareIncomplete TestCompareReplacedAndCancelled TestCompareEncodedLimitAndDeadline TestCompareNoOverBudgetRead
require_pass "$work/usage" TestDuplicateInsightsBoundary TestDuplicateInsightsLimitsAndUnsafe TestDuplicateInsightsChange TestDuplicateInsightsCancel TestDuplicateResponseBoundAndDeadline
require_pass "$work/usage" TestFolderUsage TestFolderUsageIncomplete TestFolderUsageCancelReleasesSlot \
  TestFolderUsageRankingAndGrants TestFolderUsageDirectoryReplacement TestFolderUsagePathBudget TestBridgeUsageBusy
go test -race -overlay "$work/overlay.json" -count=1 -v -run '^Test(Selection.*|VerifiedCopySource|EntryCopy|SubtreeDownload|SnapshotDiff.*|SnapshotSearch.*|FolderPlan.*)$' "./$bk" | tee "$work/controls"
require_pass "$work/controls" TestSelectionDownload TestSelectionValidation TestSelectionSimpleFold TestVerifiedCopySource TestEntryCopy TestSubtreeDownload
require_pass "$work/controls" TestSnapshotDiff TestSnapshotDiffDenied TestSnapshotDiffIntegrity TestSnapshotDiffLimits TestSnapshotDiffDuringRead TestSnapshotDiffIndexBudget TestSnapshotDiffBudgetAndDeadline TestSnapshotDiffCanonicalRow
require_pass "$work/controls" TestSnapshotSearch TestSnapshotSearchBoundary TestSnapshotSearchArchive TestSnapshotSearchLimits TestSnapshotSearchDuringRead TestSnapshotSearchSelectedPlan TestSnapshotSearchLateAliasAfterResultLimit
require_pass "$work/controls" TestFolderPlanSummary TestFolderPlanDenied TestFolderPlanBounds TestFolderPlanDuringRead TestFolderPlanSize TestFolderPlanMappedLimits
for fault in stale collision replace cancel; do
  grep -Eq "^[[:space:]]+--- PASS: TestFolderPlanDuringRead/$fault [(]" "$work/controls"
done
for app in files backup; do git show "HEAD:apps/$app/manifest/manifest.yaml" > "$work/$app.yaml"; done
"$bin/initdb" -D "$work/data" --auth-local=peer --auth-host=reject -E UTF8 --no-locale >/dev/null
"$bin/pg_ctl" -D "$work/data" -l "$work/postgres.log" -o "-c listen_addresses='' -k $work" -w -t 30 start
export BRIDGE_BIN=$work
bash "$src/folder-compare.sh"
USECLOUD_TEST_DATABASE_URL="postgres:///postgres?host=$work&sslmode=disable" bash "$src/tree-search.sh"
bash "$src/integrity.sh"
USECLOUD_TEST_DATABASE_URL="postgres:///postgres?host=$work&sslmode=disable" go test -race -count=1 -v -run '^Test(EntryEnvelope|BackupEntryReadRevocation|ProtectedDuplicateInsights|ProtectedFilesIntegrity|IntegrityContract|DuplicateWire|BackupComparisonBoundary|Subtree.*|DiffQuery|DiffProjection|SearchRequest|SearchProjection|FolderPlanContract)$' "./$gw" | tee "$work/gate"
require_pass "$work/gate" TestProtectedFilesIntegrity TestIntegrityContract
require_pass "$work/gate" TestProtectedDuplicateInsights TestDuplicateWire TestSubtreeSeparators TestSubtreeRequest TestSubtreeArchive TestSubtreeHiddenPAXPadding TestBackupComparisonBoundary TestDiffQuery TestDiffProjection
require_pass "$work/gate" TestEntryEnvelope TestBackupEntryReadRevocation
grep -Eq '^[[:space:]]+--- PASS: TestBackupComparisonBoundary/protected-entry [(]' "$work/gate"
for fault in ok bad-checksum double-checksum wrong-length cancel read run reinstall publisher rotate logout \
  during-session-{unchanged,read,run,revision,publisher,session,blocked-registry} \
  wrong-type partial encoded truncated error-409 error-413 error-422 old redirect early stream trailer \
  oversize malformed revision repository role expired db; do
  grep -Eq "^[[:space:]]+--- PASS: TestBackupComparisonBoundary/protected-entry/$fault [(]" "$work/gate"
done
grep -Eq '^[[:space:]]+--- PASS: TestBackupComparisonBoundary/protected-diff [(]' "$work/gate"
for fault in total-over empty-change; do
  grep -Eq "^[[:space:]]+--- PASS: TestBackupComparisonBoundary/protected-diff/$fault [(]" "$work/gate"
done
require_pass "$work/gate" TestSearchRequest TestSearchProjection TestFolderPlanContract
grep -Eq '^[[:space:]]+--- PASS: TestBackupComparisonBoundary/protected-search [(]' "$work/gate"
grep -Eq '^[[:space:]]+--- PASS: TestBackupComparisonBoundary/protected-folder-plan [(]' "$work/gate"
for fault in cancel during-session-{unchanged,read,run,revision,publisher,session,blocked-registry} \
  partial encoded wrong-type outside truncated error-{400,409,413,422,504,429} regrant retrust resave \
  ok old redirect early stream trailer oversize malformed read run reinstall publisher revision repository role expired rotate logout db; do
  grep -Eq "^[[:space:]]+--- PASS: TestBackupComparisonBoundary/protected-search/$fault [(]" "$work/gate"
  grep -Eq "^[[:space:]]+--- PASS: TestBackupComparisonBoundary/protected-folder-plan/$fault [(]" "$work/gate"
done
bash "$src/diff.sh" "$bin"
bash "$src/search.sh" "$bin"
grep -Eq '^[[:space:]]+--- PASS: TestBackupComparisonBoundary/protected-subtree [(]' "$work/gate"
for fault in outside truncated pax-padding trailing reinstall publisher read run logout; do
  grep -Eq "^[[:space:]]+--- PASS: TestBackupComparisonBoundary/protected-subtree/$fault [(]" "$work/gate"
done
# Each scenario owns a database, sockets, child services, browser and data tree.
# The outer trap removes all of them, including on failure.
gateway_case() (
  local scenario=$1 test_name=$2
  export BRIDGE_PG_SOCKET=$work BRIDGE_BIN=$work/$scenario
  mkdir "$BRIDGE_BIN"
  ln -s "$work/files" "$work/backup" "$work/files.yaml" "$work/backup.yaml" "$BRIDGE_BIN/"
  "$bin/createdb" -h "$work" "snapshot_$scenario"
  if [[ $scenario != folders ]]; then
    python3 -IB "$src/compare_fixture.py" seed
    python3 -IB "$src/subtree_fixture.py" seed "$BRIDGE_BIN/shared/Album"
    python3 -IB "$src/subtree_fixture.py" fingerprint "$BRIDGE_BIN/shared/Album" > "$BRIDGE_BIN/before"
  fi
  go test -race -overlay "$work/overlay.json" -count=1 -timeout 90s -v -run "^${test_name}$" "./$gw" | tee "$work/$scenario.log"
  require_pass "$work/$scenario.log" "$test_name"
  if [[ $scenario != folders ]]; then
    python3 -IB "$src/subtree_fixture.py" fingerprint "$BRIDGE_BIN/shared/Album" > "$BRIDGE_BIN/after"
    cmp "$BRIDGE_BIN/before" "$BRIDGE_BIN/after"
  fi
)
gateway_case copy TestSnapshotGateway
grep -Fq 'Protected browser contract' "$work/copy.log"
grep -Fq 'Protected entry: 0, 6, 8388608 bytes, stale revision, checksum and five late denials verified' "$work/copy.log"
grep -Fq "Protected content: revision during dump and corrupt archive rejected" "$work/copy.log"
gateway_case review TestSnapshotReviewGateway
grep -Fxq "Protected subtree: 5 explicit requests, 2 verified downloads, cancelled, denied, stale" "$work/review.log"
grep -Fq "Protected subtree: grants, publisher, reinstall and session denied before release" "$work/review.log"
grep -Fxq 'Protected comparison: 6 explicit requests, 2 late replies, 2 pages' "$work/review.log"
grep -Fxq "Protected content UI: 4 explicit requests, late cancellation, different, match, unknown" "$work/review.log"
grep -Fq 'Protected snapshot comparison verified' "$work/review.log"
grep -Fq "Protected content: selection, limits, legacy, grants and session verified" "$work/review.log"
gateway_case folders TestFilesFoldersGateway
grep -Fq 'Protected folder usage: 6 explicit reads and legacy denial verified' "$work/folders.log"
grep -Fxq 'Protected folder comparison UI: 6 explicit reads, both modes, reversed, cancelled, incomplete, late denial' "$work/folders.log"
grep -Fxq 'Protected duplicates UI: 7 explicit requests, hidden, partial, cancelled, denied' "$work/folders.log"
grep -Fq 'Protected duplicates: reader, grant, publisher, reinstall, session, private and legacy routes verified' "$work/folders.log"
grep -Fq 'Protected folder exports: 13 requests, 3 verified downloads' "$work/folders.log"
for fault in symlink fifo reserved collision; do
  grep -Fxq "Rejected ZIP metadata: $fault" "$work/folders.log"
done
grep -Fq 'Protected folder export verified' "$work/folders.log"
# The old handler ignores subtree alone. Both sentinels must prevent a whole-plan download.
legacy=27ff3bc2ba6a86cfbafeea343a821e9c7107238e
repo=.
if [[ -d .legacy-subtree/.git ]]; then repo=.legacy-subtree; fi
mkdir "$work/old"
git -C "$repo" archive "$legacy" apps/backup/backend | tar -x -C "$work/old"
cp "$src/subtree_legacy.go.txt" "$work/old/$bk/bridge_test.go"
(cd "$work/old/$bk" && GOWORK=off go test -race -count=1 -v -run '^TestLegacySubtreeSentinels$' .) | tee "$work/sentinels"
require_pass "$work/sentinels" TestLegacySubtreeSentinels
if [[ -n ${LEGACY_BASE:-} ]]; then
  git archive "$LEGACY_BASE" apps/backup/backend | tar -x -C "$work"
  # Build the original package from a temporary copy, preserving its module context.
  cp "$src/backup.go.txt" "$work/$bk/bridge_test.go"
  (cd "$work/$bk" && GOWORK=off go test -race -count=1 -v -run '^TestOldEntryRequest$' .) | tee "$work/legacy"
  require_pass "$work/legacy" TestOldEntryRequest
fi
