#!/usr/bin/env bash
# Only the snapshot job has already built Files and Backup in this checkout.
set -euo pipefail
cd "$(dirname "$0")/../../.."
verify() {
  # Consume the complete stream. A marker cannot override a later failure.
  awk '
    { print }
    /^HOUSEHOLD_RECOVERY_PASS$/ { markers++ }
    /^[[:space:]]*--- SKIP:/ { skipped++ }
    END { if (markers != 1 || skipped) exit 1 }
  '
}

marker=HOUSEHOLD_RECOVERY_PASS
echo "$marker" | verify >/dev/null
for bad in "" "prefix $marker" "$marker\n$marker" "--- SKIP: fixture\n$marker"; do
  if printf '%b\n' "$bad" | verify >/dev/null; then exit 1; fi
done
if (echo "$marker"; exit 1) | verify >/dev/null; then exit 1; fi
echo "Household result checks passed"

bash scripts/ci/household/run.sh --reuse-app-builds | verify
