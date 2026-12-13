#!/usr/bin/env bash
# Separate guest entry point for archive inspection; never starts application or host services.
set -Eeuo pipefail
phase=ENV
result=FAIL
report() { printf 'DS3_DIAG_GUEST_%s\n' "$1" > /dev/ttyS0; }
trap 'rc=$?; report "${phase}_EXIT_${rc}"; printf "DS3_GUEST_INSPECT_%s\n" "$result" > /dev/ttyS0; systemctl --no-block poweroff' EXIT
report START
. /etc/os-release
[[ "$ID" == debian && "$VERSION_ID" == 13 ]]
[[ "$(cat /proc/1/comm)" == systemd ]]
[[ "$(uname -m)" == x86_64 ]]
report ENV_OK
payload=/mnt/usecloud-fixture
phase=STAGE
# Follow the Debian OCI fixture: executable tools belong in guest libexec.
mkdir -p /usr/local/libexec
stage=$(mktemp -d /usr/local/libexec/ds3-inspect.XXXXXX)
install -m 0700 "$payload/usecloud" "$stage/usecloud"
report STAGE_OK
phase=DIGESTS
(cd "$payload/packages"; sha256sum -c "$payload/evidence/signed.sha256")
report DIGESTS_OK
phase=CORE
(cd "$payload"; sha256sum -c evidence/core.sha256)
report CORE_OK
phase=SIGNATURES
for file in "$payload/packages/"*.usecloud; do
  "$stage/usecloud" app verify "$file" > /dev/null
done
report SIGNATURES_OK
phase=RESTIC
install -m 0700 "$payload/restic" "$stage/restic"
"$stage/restic" version | grep -E '^restic 0\.20\.0 ' >/dev/null
report RESTIC_OK
phase=DONE
result=PASS
# Intentionally not a lifecycle claim: standalone CLI confirms bytes/signature only.
