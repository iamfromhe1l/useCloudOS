#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/services.sh"
work=$(mktemp -d)
children=()
trap 'stop_services; rm -rf -- "$work"' EXIT
for fault in none files backup early race; do
  for name in files backup; do
    : >"$work/$name.log"
    python3 -c '
import signal, sys
name, fault = sys.argv[1:]
def stop(*args):
    if name == "backup":
        print("--- PASS: TestHouseholdService (0.01s)\nPASS")
    if fault == "race" and name == "files":
        print("WARNING: DATA RACE")
    sys.exit(0)
signal.signal(signal.SIGTERM, stop)
print("ready", flush=True)
if name == fault: sys.exit(66)
if name == "files" and fault == "early": sys.exit(0)
signal.pause()
' "$name" "$fault" >"$work/$name.log" 2>&1 &
    children+=("$!")
    for ((n=0;n<200;n++)); do
      grep -qx ready "$work/$name.log" && break
      sleep .01
    done
    grep -qx ready "$work/$name.log"
    if [[ $name == "$fault" || $name == files && $fault == early ]]; then
      for ((n=0;n<200;n++)); do
        kill -0 "$!" 2>/dev/null || break
        sleep .01
      done
      (( n < 200 ))
    fi
  done
  if finish_journey >"$work/result" 2>"$work/errors"; then
    [[ $fault == none ]]
    grep -Fxq HOUSEHOLD_RECOVERY_PASS "$work/result"
  else
    [[ $fault != none && ! -s $work/result ]]
    case "$fault" in
      files|backup) grep -Fq "$fault failed (status 66)" "$work/errors" ;;
      early) grep -Fq 'files exited before shutdown' "$work/errors" ;;
      race) grep -Fq 'files reported a failure' "$work/errors" ;;
    esac
  fi
  echo "service control $fault OK"
done
