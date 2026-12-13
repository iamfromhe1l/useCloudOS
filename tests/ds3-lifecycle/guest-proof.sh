# Sourced by guest.sh after checking the instance and the read-only payload.
check_core() {
  local proof=/run/usecloud-ds3-core-proof invocation pid
  invocation=$(systemctl show cloud-core.service --value -p InvocationID)
  pid=$(systemctl show cloud-core.service --value -p MainPID)
  [[ $invocation =~ ^[0-9a-f]{32}$ && $pid =~ ^[1-9][0-9]*$ ]] || return 1
  [[ -f $proof && ! -L $proof && $(stat -c %u:%a "$proof") == 0:644 ]] || return 1
  jq -e --arg id "$instance" --arg digest "$USECLOUD_DS3_CORE_SHA256" \
    --arg invocation "$invocation" --arg pid "$pid" \
    '.instance==$id and .digest==$digest and .invocation==$invocation and .pid==$pid' "$proof" >/dev/null || return 1
  if [[ $app == backup ]]; then
    local shared=/var/lib/ds3-backup-fixture/$instance/shared
    local binding=/run/ds3-backup-binding
    [[ -f $binding && ! -L $binding && $(stat -c %u:%a "$binding") == 0:644 &&
       $(cat "$binding") == "$instance $invocation $shared" ]] || return 1
  fi
}

check_seed_access() {
  local seed=/var/lib/ds3-backup-fixture/$instance/shared/upgrade-file.txt
  runuser -u ds3-browser -- test -r "$seed" &&
    { [[ $phase == verify-* ]] || runuser -u ds3-browser -- test -w "$seed"; } || {
    printf '\nDS3_BACKUP_BLOCKED_SEED_ACCESS\n' > /dev/ttyS0
    exit 1
  }
}
