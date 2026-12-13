#!/usr/bin/env bash
# Offline routing test. Use only local synthetic records and a fake API.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
# Rebase fixed paths only in the test copy. No guest commands are invoked.
sed "s|/var/lib/|$tmp/var/lib/|g; s|/etc/cloud-core/|$tmp/etc/cloud-core/|g; s|/etc/systemd/|$tmp/etc/systemd/|g; s|/data/shared|$tmp/data/shared|g" files-provision.sh > "$tmp/unit"
source "$tmp/unit"
work=$tmp
payload=$tmp
publisher=synthetic
identity=files:clean:$(printf '%064d' 1):$(printf '%064d' 2)
boot=one
mkdir -p "$tmp/evidence" "$tmp/var/lib" "$tmp/etc/cloud-core"
printf '{"keyId":"synthetic","publicKey":"fixture"}' > "$tmp/evidence/test-public.json"
inputs() { :; }
stage_node() { :; }
active_service=""
systemctl() {
  if [[ $* == "is-active --quiet $active_service" ]]; then return 0; fi
  case "$*" in
    'is-active --quiet postgresql.service'|'is-active --quiet postgresql@17-main.service'|'is-active --quiet cloud-core.service') return 1 ;;
    'start postgresql.service') echo database ;;
    *) return 1 ;;
  esac
}
runuser() { [[ $* == *'SHOW listen_addresses'* ]]; }
start_store() { echo start; }
fresh() {
  mkdir "$state"
  echo "$identity" > "$state/identity"
  echo synthetic > "$state/owner"
  echo CLOUD_CORE_BOOTSTRAP_PASSWORD=synthetic > "$tmp/etc/cloud-core/cloud-core.env"
  echo fresh
}
api() {
  case "$2:$1" in
    login:200) jq -e '.username=="owner" and .password=="synthetic"' >/dev/null ;;
    publishers:204)
      jq -e '.publisherId=="ds3-qualification-only"' >/dev/null
      touch "$tmp/trusted"; echo enrolled ;;
    publishers:200)
      if [[ -e $tmp/trusted ]]; then
        printf '{"publishers":[{"keyId":"synthetic","trusted":true,"revoked":false}]}' > "$work/response"
      else
        echo '{"publishers":[]}' > "$work/response"
      fi ;;
    logout:204|session:401) : ;;
    *) return 1 ;;
  esac
}
bash() { [[ $* == tests/ds3-lifecycle/guest.sh ]]; echo driver; }
clean_identity=$identity
identity=files:update:$(printf '%064d' 1):$(printf '%064d' 2)
if main > "$tmp/rejected"; then exit 1; fi
[[ ! -s $tmp/rejected && ! -e $state ]]
identity=$clean_identity
for active_service in postgresql.service postgresql@17-main.service cloud-core.service; do
  if main > "$tmp/rejected"; then exit 1; fi
  [[ ! -s $tmp/rejected && ! -e $state ]]
done
active_service=""
main > "$tmp/results"
[[ $(cat "$tmp/results") == $'database\nfresh\nstart\nenrolled\ndriver' ]]
[[ ! -s $tmp/etc/cloud-core/cloud-core.env ]]
life=$tmp/var/lib/ds3-lifecycle
mkdir "$life"
echo "$identity" > "$life/initial"
echo "$boot" > "$life/boot"
if boot_lane >/dev/null; then exit 1; fi
boot=two
main > "$tmp/results"
[[ $(cat "$tmp/results") == $'database\nstart\ndriver' ]]
for bad in "files:update:$(printf '%064d' 1):$(printf '%064d' 2)" "files:verify-clean:$(printf '%064d' 1):$(printf '%064d' 2)" "files:unknown:$(printf '%064d' 1):$(printf '%064d' 2)"; do
  identity=$bad
  if boot_lane >/dev/null; then exit 1; fi
  if main > "$tmp/rejected"; then exit 1; fi
  [[ ! -s $tmp/rejected ]]
done
echo 'PASS synthetic clean boot/reboot, invalid phase and pre-start service refusals'
