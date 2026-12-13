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
identity=files:clean:fixture:iso
boot=one
mkdir -p "$tmp/evidence" "$tmp/var/lib" "$tmp/etc/cloud-core"
printf '{"keyId":"synthetic","publicKey":"fixture"}' > "$tmp/evidence/test-public.json"
inputs() { :; }
stage_node() { :; }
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
main > "$tmp/results"
[[ $(cat "$tmp/results") == $'fresh\nstart\nenrolled\ndriver' ]]
[[ ! -s $tmp/etc/cloud-core/cloud-core.env ]]
life=$tmp/var/lib/ds3-lifecycle
mkdir "$life"
echo "$identity" > "$life/initial"
echo "$boot" > "$life/boot"
if boot_lane >/dev/null; then exit 1; fi
boot=two
main > "$tmp/results"
[[ $(cat "$tmp/results") == $'start\ndriver' ]]
identity=files:update:different:iso
if boot_lane >/dev/null; then exit 1; fi
echo 'PASS synthetic first boot, reboot, same-boot refusal, foreign identity refusal'
