#!/usr/bin/env bash
# Disposable Backup guest only. Called in the Core unit's launch environment.
set -euo pipefail
[[ $EUID == 0 && $(systemd-detect-virt --vm) == qemu ]]
identity=$(tr -d '\000' < /sys/firmware/qemu_fw_cfg/by_name/opt/ds3/raw)
[[ $identity =~ ^backup:(clean|update):([a-f0-9]{64}):[a-f0-9]{64}$ ]]
instance=${BASH_REMATCH[2]}
[[ $INVOCATION_ID =~ ^[a-f0-9]{32}$ ]]
[[ $CLOUD_CORE_SHARED_ROOT == "/var/lib/ds3-backup-fixture/$instance/shared" ]]
[[ -d $CLOUD_CORE_SHARED_ROOT && $(realpath -e "$CLOUD_CORE_SHARED_ROOT") == "$CLOUD_CORE_SHARED_ROOT" ]]
# One invocation per boot. A service restart must not reuse stale evidence.
umask 022
set -C
printf '%s %s %s\n' "$instance" "$INVOCATION_ID" "$CLOUD_CORE_SHARED_ROOT" > /run/ds3-backup-binding
