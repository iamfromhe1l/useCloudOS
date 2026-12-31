#!/usr/bin/env bash
# Test-only: never accepts an existing cluster, database URL or backup.
set -euo pipefail
cd "$(dirname "$0")/.."
if (( $# != 0 || EUID == 0 )); then
  echo 'Run without arguments as an unprivileged user.' >&2
  exit 2
fi
for tool in go initdb pg_ctl pg_dump pg_restore; do
  command -v "$tool" >/dev/null || { echo "Missing required tool: $tool" >&2; exit 1; }
done
log=$(mktemp)
trap 'rm -f -- "$log"' EXIT
go test -race -count=1 -tags=upgraderehearsal -timeout=3m -v \
  -run '^TestCoreUpgradeRecovery$' ./core/backend/internal/database | tee "$log"
grep -q '^--- PASS: TestCoreUpgradeRecovery (' "$log"
if grep -Eq '^[[:space:]]*--- SKIP:' "$log"; then exit 1; fi
