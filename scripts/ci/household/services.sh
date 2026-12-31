# Sourced by run.sh and the process regression test.
stop_services() {
  local i name pid status failed=0
  local names=(files backup)
  for i in "${!children[@]}"; do
    name=${names[i]}
    pid=${children[i]}
    if ! kill -TERM "$pid" 2>/dev/null; then
      echo "$name exited before shutdown" >&2
      failed=1
    fi
    status=0
    wait "$pid" || status=$?
    unset 'children[i]'
    # The process has closed both output streams. Fail closed on grep errors.
    if (( status != 0 )) || ! grep -q . "$work/$name.log"; then
      echo "$name failed (status $status)" >&2
      failed=1
    fi
    if grep -E 'WARNING: DATA RACE|^--- (FAIL|SKIP):|^panic:|^fatal error:' "$work/$name.log" >/dev/null || [[ $? != 1 ]]; then
      echo "$name reported a failure" >&2
      failed=1
    fi
  done
  return "$failed"
}

finish_journey() {
  [[ ${#children[@]} == 2 ]] || return 1
  stop_services || return 1
  grep -q '^--- PASS: TestHouseholdService (' "$work/backup.log" || return 1
  grep -Fxq PASS "$work/backup.log" || return 1
  echo HOUSEHOLD_RECOVERY_PASS
}
