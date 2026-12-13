#!/usr/bin/env bash
# Guest systemd oneshots before Store startup and after its readiness check.
set -euo pipefail
umask 077
[[ $EUID == 0 && $(systemd-detect-virt --vm) == qemu ]]
. /etc/os-release
[[ $ID == debian && $VERSION_ID == 13 && $(cat /proc/1/comm) == systemd ]]
[[ $(ls /sys/class/net) == lo && $(uname -m) == x86_64 ]]
[[ $(findmnt -nro FSTYPE -M /mnt/usecloud-fixture) == iso9660 ]]
for option in ro nosuid nodev noexec; do
  findmnt -n -M /mnt/usecloud-fixture -O "$option" >/dev/null
done
identity=$(tr -d '\000' < /sys/firmware/qemu_fw_cfg/by_name/opt/ds3/raw)
[[ $identity =~ ^(files|backup|containers):(clean|update):[0-9a-f]{64}:[0-9a-f]{64}$ ]]
IFS=: read -r app lane instance sha <<< "$identity"
# Current Files qualification is clean-only, including attestation.
if [[ $app == files ]]; then [[ $lane == clean ]]; fi
[[ $(blockdev --getro /dev/vdb) == 1 && $(findmnt -nro SOURCE -M /mnt/usecloud-fixture) == /dev/vdb ]]
[[ $(sha256sum /dev/vdb | cut -d' ' -f1) == "$sha" ]]
marker=/run/usecloud-ds3-acceptance-instance
[[ -f $marker && ! -L $marker && $(stat -c %u "$marker") == 0 && $(cat "$marker") == "$instance" ]]
systemctl is-active --quiet cloud-core.service
cd /opt/ds3
source tests/ds3-lifecycle/guest-proof.sh
[[ $USECLOUD_DS3_CORE_SHA256 =~ ^[0-9a-f]{64}$ ]]
[[ $(sha256sum /mnt/usecloud-fixture/cloud-core | cut -d' ' -f1) == "$USECLOUD_DS3_CORE_SHA256" ]]
if [[ $# == 1 && $1 == --attest ]]; then
  node_bin=node
  if [[ $app == files ]]; then node_bin=/usr/local/libexec/ds3/node; fi
  (umask 022; USECLOUD_DS3_INSTANCE_ID=$instance "$node_bin" scripts/ds3-native/core-web.mjs --attest-core)
  check_core
  exit 0
fi
[[ $# == 0 ]]
check_core
root=/var/lib/ds3-lifecycle
boot=$(cat /proc/sys/kernel/random/boot_id)
phase=$lane
if [[ -e $root ]]; then
  [[ $(cat "$root/initial") == "$identity" && $(cat "$root/boot") != "$boot" && ! -e $root/verified ]]
  phase=verify-$lane
else
  mkdir -m 700 "$root"
  printf '%s' "$boot" > "$root/boot"
fi
if [[ $app == files ]]; then [[ $phase == clean || $phase == verify-clean ]]; fi
payload=/mnt/usecloud-fixture
case $app in
  files) old=0.4.0; new=0.6.0 ;;
  backup) old=0.15.0; new=0.16.0 ;;
  containers) old=0.2.0; new=0.3.0 ;;
esac
sources=$payload/evidence/sources.txt
candidate_sha=072847be342d65bebc81b8d36fbbc007c6345597
versions=("$old" "$new")
if [[ $app == files && $lane == clean ]]; then
  # The clean-only payload has exactly one package and no baseline artifacts.
  bash tests/ds3-lifecycle/files-clean-inventory.sh "$payload" "$candidate_sha" "$new"
  versions=("$new")
else
  grep -Fxq "baseline a4854240db8b979a1a954a9f7056feb936ca7aed $app $old" "$sources"
fi
grep -Fxq "candidate $candidate_sha $app $new" "$sources"
(cd "$payload/packages"; sha256sum -c --status ../evidence/signed.sha256)
key=$(jq -er .keyId "$payload/evidence/test-public.json")
[[ $key =~ ^[a-f0-9]{64}$ ]]
prefix=USECLOUD_DS3_${app^^}_
args=("${prefix}PHASE=$phase" "${prefix}INSTANCE_ID=$instance" "${prefix}PUBLISHER_KEY=$key"
      "${prefix}ORIGIN=https://127.0.0.1:8443" "USECLOUD_DS3_PAYLOAD=$payload")
for version in "${versions[@]}"; do
  file="$app-$version.usecloud"
  archive="$payload/packages/$file"
  hash=$(sha256sum "$archive" | cut -d' ' -f1)
  grep -Fxq "$hash  $file" "$payload/evidence/signed.sha256"
  /usr/local/libexec/ds3/usecloud app verify "$archive" |
    jq -e --arg key "$key" '.signature.keyId == $key' >/dev/null
  kind=BASE
  if [[ $version == "$new" ]]; then kind=NEXT; fi
  args+=("${prefix}${kind}_PACKAGE=$archive" "${prefix}${kind}_SHA256=$hash")
done
config=playwright.ds3-native.config.ts
if [[ $app == backup ]]; then
  check_seed_access
  config=playwright.ds3-backup.config.ts
  /usr/local/bin/restic version | grep -E '^restic 0\.20\.0 ' >/dev/null
elif [[ $app == containers ]]; then
  export USECLOUD_DS3_CONTAINERS_INSTANCE_ID=$instance USECLOUD_DS3_CONTAINERS_PROOF_FILE=$root/volume.json
  if [[ $phase == "$lane" ]]; then
    scripts/ds3-containers-volume-guest seed "$lane" > "$root/volume.json"
  fi
  args+=("${prefix}CONTAINER_ID=$(jq -er .containerId "$root/volume.json")")
fi
# The synthetic owner input stays out of argv and serial.
password=$(cat /run/ds3-owner-password)
[[ -n $password ]]
export "${prefix}PASSWORD=$password"
unset password
cd core/frontend
cli=(../../node_modules/.bin/playwright)
if [[ $app == files ]]; then
  cli=(/usr/local/libexec/ds3/node /opt/ds3/node_modules/@playwright/test/cli.js)
fi
if ! timeout -k 5 300 runuser -u ds3-browser -- env "${args[@]}" "${cli[@]}" test \
  -c "$config" --forbid-only --reporter=json 2>/dev/null |
  jq -e '.stats | .expected == 1 and .unexpected == 0 and .skipped == 0 and .flaky == 0' >/dev/null 2>&1; then
  unset "${prefix}PASSWORD"
  if [[ $app == backup ]]; then check_seed_access; fi
  exit 1
fi
unset "${prefix}PASSWORD"
if [[ $app == containers ]]; then
  ../../scripts/ds3-containers-volume-guest verify "$lane" >/dev/null
fi
check_core
if [[ $phase == "$lane" ]]; then
  printf '%s' "$identity" > "$root/initial"
  event=INITIAL
  action=reboot
else
  touch "$root/verified"
  event=VERIFY
  action=poweroff
fi
sync
printf '\nDS3_PHASE %s %s %s\n' "$identity" "$event" "$boot" > /dev/ttyS0
systemctl --no-block "$action"
