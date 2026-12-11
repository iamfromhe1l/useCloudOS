#!/usr/bin/env bash
# Separate guest entry point for archive inspection; never starts application or host services.
set -Eeuo pipefail
. /etc/os-release
[[ "$ID" == debian && "$VERSION_ID" == 13 ]]
[[ "$(cat /proc/1/comm)" == systemd ]]
[[ "$(uname -m)" == x86_64 ]]
payload=/mnt/usecloud-fixture
result=FAIL
trap 'printf "DS3_GUEST_INSPECT_%s\n" "$result" > /dev/ttyS0; systemctl --no-block poweroff' EXIT
stage=$(mktemp -d /run/ds3-inspect.XXXXXX)
install -m 0700 "$payload/usecloud" "$stage/usecloud"
(cd "$payload/packages"; sha256sum -c "$payload/evidence/signed.sha256")
(cd "$payload"; sha256sum -c evidence/core.sha256)
for file in "$payload/packages/"*.usecloud; do
  "$stage/usecloud" app verify "$file" > /dev/null
done
install -m 0700 "$payload/restic" "$stage/restic"
"$stage/restic" version | grep -E '^restic 0\.20\.0 ' >/dev/null
result=PASS
# Intentionally not a lifecycle claim: standalone CLI confirms bytes/signature only.
