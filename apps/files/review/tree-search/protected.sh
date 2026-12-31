#!/usr/bin/env bash
# Run from the repository root with a disposable USECLOUD_TEST_DATABASE_URL.
set -euo pipefail
: "${USECLOUD_TEST_DATABASE_URL:?use isolated test PostgreSQL}"
work=$(mktemp -d)
export COMPARE_MANIFEST="$PWD/apps/files/manifest/manifest.yaml"
export USECLOUD_TEST_FILES_SERVICE="$work/files"
gw="$PWD/core/backend/internal/gateway"
printf '{"Replace":{"%s":"%s","%s":"%s"}}' "$gw/compare_bridge_test.go" "$PWD/scripts/ci/snapshot-bridge/folder_compare.go.txt" "$gw/tree_bridge_test.go" "$PWD/apps/files/review/tree-search/protected.go.txt" >"$work/overlay.json"
go build -race -o "$work/files" ./apps/files/backend/cmd/files-service
go test -race -overlay "$work/overlay.json" -count=1 -run '^TestProtectedTreeSearch$' -v ./core/backend/internal/gateway | tee "$work/log"
grep -q '^--- PASS: TestProtectedTreeSearch (' "$work/log"
