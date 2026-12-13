#!/usr/bin/env bash
# Only for the dedicated offline test image, never the runner.
set -euo pipefail
umask 077
payload=/mnt/usecloud-fixture
state=/var/lib/ds3-files-provision
work=/run/ds3-files
web=/run/usecloud-ds3-web
origin=https://127.0.0.1:8443

boot_lane() {
  [[ $identity =~ ^files:clean:[0-9a-f]{64}:[0-9a-f]{64}$ ]] || return 1
  if [[ -e $state ]]; then
    [[ -f $state/identity && $(cat "$state/identity") == "$identity" &&
       -f /var/lib/ds3-lifecycle/initial && $(cat /var/lib/ds3-lifecycle/initial) == "$identity" &&
       $(cat /var/lib/ds3-lifecycle/boot) != "$boot" && ! -e /var/lib/ds3-lifecycle/verified ]] || return 1
    echo resume
  else
    [[ ! -e /var/lib/ds3-lifecycle && ! -e /var/lib/usecloud && ! -e /data/shared &&
       ! -e /etc/cloud-core/cloud-core.env && ! -e /etc/systemd/system/cloud-core.service ]] || return 1
    echo fresh
  fi
}

verify_offline() {
  # This verifier is part of the pinned guest image, outside the payload.
  /usr/bin/python3 -I /opt/ds3/tests/ds3-offline/runtime.py verify "$payload" "$offline"
}

mount_verified() {
  [[ $(blockdev --getro /dev/vdb) == 1 && $(sha256sum /dev/vdb | cut -d' ' -f1) == "$iso" ]] || return 1
  mount -t iso9660 -o ro,nosuid,nodev,noexec /dev/vdb "$payload" || return 1
  verify_offline
}

# Only newly staged files from the validated ISO. No parent or group changes.
runtime_acl() {
  local runtime=$1 web_uid=$2 browser_uid=$3
  local readers="u::r-x,u:$web_uid:r-x,u:$browser_uid:r-x,g::---,m::r-x,o::---"
  local files="u::r--,u:$web_uid:r--,u:$browser_uid:r--,g::---,m::r--,o::---"
  setfacl --set="$readers" "$runtime"
  find node_modules -type f -exec setfacl --set="$files" {} +
  find node_modules -type d -exec setfacl -k {} +
  find node_modules -type d -exec setfacl --set="$readers" {} +
}

check_modes() {
  local bad
  bad=$(find "$1" node_modules \
    \( ! -uid "$2" -o -perm /0227 -o ! \( -type d -o \( -type f -links 1 \) \) \) -print -quit) || return 1
  [[ -z $bad ]]
}

probe_runtime() {
  local account=$1 uid=$2 node=$3
  timeout 30 runuser -u "$account" -- env -u NODE_EXTRA_CA_CERTS bash -eu -c '
    [[ $(id -u) == "$1" && -x $2 && -r $2 && ! -w $2 && ! -w . && ! -w ${2%/*} ]]
    bad=$(find node_modules \( -writable -o ! -readable -o \( -type d ! -executable \) \) -print -quit)
    [[ -z $bad ]]
    if [[ $3 == ds3-web ]]; then
      "$2" --input-type=module -e "await import(\"vite\")"
    else
      "$2" --input-type=module -e "await import(\"@playwright/test\")"
      "$2" node_modules/@playwright/test/cli.js --version
      "$4" --version
    fi
  ' _ "$uid" "$node" "$account" "$USECLOUD_CHROMIUM"
}

stage_node() {
  local runtime=/usr/local/libexec/ds3/node
  if [[ $lane == fresh ]]; then
    [[ ! -e $runtime && ! -L $runtime && ! -e node_modules && ! -L node_modules ]]
    install -m 0500 "$payload/offline/node" "$runtime"
    cp -R -T "$payload/offline/node_modules" node_modules
    runtime_acl "$runtime" "$web_uid" "$browser_uid"
  fi
  check_modes "$runtime" 0
  [[ -x $runtime && -f node_modules/@playwright/test/cli.js ]]
  cmp "$payload/offline/node" "$runtime"
  diff --no-dereference -qr "$payload/offline/node_modules" node_modules
  probe_runtime ds3-web "$web_uid" "$runtime"
  probe_runtime ds3-browser "$browser_uid" "$runtime"
}

inputs() {
  [[ $EUID == 0 && $(systemd-detect-virt --vm) == qemu && $(uname -m) == x86_64 ]]
  [[ $(cat /proc/1/comm) == systemd && $(ls /sys/class/net) == lo && ! -e /etc/usecloud/dev.env ]]
  . /etc/os-release
  [[ $ID == debian && $VERSION_ID == 13 ]]
  identity=$(tr -d '\000' < /sys/firmware/qemu_fw_cfg/by_name/opt/ds3/raw)
  [[ $identity =~ ^files:clean:([0-9a-f]{64}):([0-9a-f]{64})$ ]]
  instance=${BASH_REMATCH[1]} iso=${BASH_REMATCH[2]}
  boot=$(cat /proc/sys/kernel/random/boot_id)
  [[ ! -e $work && ! -e /run/usecloud-ds3-acceptance-instance ]]
  [[ -f /etc/ds3-files.pins && ! -L /etc/ds3-files.pins && $(stat -c %u:%a /etc/ds3-files.pins) == 0:644 ]]
  read -r core dist publisher offline < /etc/ds3-files.pins
  for hash in "$core" "$dist" "$publisher" "$offline"; do [[ $hash =~ ^[0-9a-f]{64}$ ]]; done
  [[ -d $payload && ! -L $payload ]]
  mount_verified
  [[ ! -e $payload/restic && ! -L $payload/restic ]]
  mkdir "$work"
  (cd "$payload"; sha256sum --status -c evidence/core.sha256)
  [[ $(sha256sum "$payload/cloud-core" | cut -d' ' -f1) == "$core" ]]
  cmp "$payload/cloud-core.service" infra/systemd/cloud-core.service
  cmp "$payload/usecloud" /usr/local/libexec/ds3/usecloud
  jq -e --arg k "$publisher" '.keyId==$k' "$payload/evidence/test-public.json" >/dev/null
  export USECLOUD_DS3_CORE_SHA256=$core USECLOUD_DS3_DIST_SHA256=$dist USECLOUD_DS3_INSTANCE_ID=$instance
  export USECLOUD_CHROMIUM=/usr/bin/chromium NODE_EXTRA_CA_CERTS=/run/ds3-files-ca.pem
  [[ -x $USECLOUD_CHROMIUM ]]
  web_uid=$(id -u ds3-web)
  browser_uid=$(id -u ds3-browser)
  [[ $web_uid != 0 && $browser_uid != 0 && $browser_uid != "$web_uid" ]]
  (umask 022; set -C; printf '%s' "$instance" > /run/usecloud-ds3-acceptance-instance)
}

fresh() {
  mkdir "$state"
  printf '%s' "$identity" > "$state/identity"
  runuser -u postgres -- createuser --no-superuser --no-createdb --no-createrole root
  runuser -u postgres -- createdb -O root ds3files
  install -m 0755 "$payload/cloud-core" /usr/local/bin/cloud-core
  install -m 0644 "$payload/cloud-core.service" /etc/systemd/system/cloud-core.service
  install -d -m 0755 /etc/cloud-core
  openssl rand -hex 32 > "$state/owner"
  cat > /etc/cloud-core/cloud-core.env <<'ENV'
CLOUD_CORE_DATABASE_URL=postgresql:///ds3files?host=/var/run/postgresql
CLOUD_CORE_ADDR=127.0.0.1:8080
CLOUD_CORE_ORIGIN=https://127.0.0.1:8443
ENV
  printf 'CLOUD_CORE_BOOTSTRAP_PASSWORD=%s\n' "$(cat "$state/owner")" >> /etc/cloud-core/cloud-core.env
  systemctl daemon-reload
  openssl req -new -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -noenc -days 2 \
    -subj /CN=DS3-Disposable-CA -addext basicConstraints=critical,CA:TRUE \
    -keyout "$work/ca.key" -out "$state/ca.pem"
  openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -noenc -subj /CN=127.0.0.1 \
    -keyout "$state/key.pem" -out "$work/request"
  printf 'subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n' > "$work/ext"
  openssl x509 -req -in "$work/request" -CA "$state/ca.pem" -CAkey "$work/ca.key" \
    -CAcreateserial -days 1 -extfile "$work/ext" -out "$state/cert.pem"
  install -m 0644 "$state/ca.pem" "$NODE_EXTRA_CA_CERTS"
  runuser -u ds3-browser -- certutil -A -d sql:/home/ds3-browser/.pki/nssdb \
    -t 'C,,' -n DS3-disposable -i "$NODE_EXTRA_CA_CERTS"
}

start_store() {
  install -m 0600 "$state/owner" /run/ds3-owner-password
  install -m 0644 "$state/ca.pem" "$NODE_EXTRA_CA_CERTS"
  install -d -o ds3-web -m 0700 "$web"
  for file in key.pem cert.pem; do install -o ds3-web -m 0600 "$state/$file" "$web/$file"; done
  systemctl start cloud-core.service
  timeout 45 bash -c 'until curl -q --noproxy "*" --max-time 2 -fsS http://127.0.0.1:8080/api/v1/version >/dev/null; do sleep 1; done'
  bash tests/ds3-lifecycle/guest.sh --attest
  (cd core/frontend; exec runuser -u ds3-web -- /usr/local/libexec/ds3/node ../../scripts/ds3-native/core-web.mjs) > "$work/web.log" &
  webpid=$!
  timeout 50 bash -c 'until grep -Fxq "DS3 guest Store ready at $1" "$2"; do kill -0 "$3" || exit 1; sleep 1; done' _ "$origin" "$work/web.log" "$webpid"
}

api() {
  local expected=$1 path=$2 code
  shift 2
  code=$(curl -q --noproxy '*' --max-time 20 --cacert "$NODE_EXTRA_CA_CERTS" -sS \
    -b "$work/session" -c "$work/session" -H "Origin: $origin" -H 'Content-Type: application/json' \
    -o "$work/response" -w '%{http_code}' "$@" "$origin/api/v1/$path")
  [[ $code == "$expected" ]]
}

publisher_check() {
  : > "$work/session"
  jq -Rn --rawfile pwd "$state/owner" '{username:"owner",password:($pwd|rtrimstr("\n"))}' |
    api 200 login --data-binary @-
  if [[ $lane == fresh ]]; then
    api 200 publishers
    jq -e '.publishers==[]' "$work/response" >/dev/null
    jq '{keyId,publicKey,publisherId:"ds3-qualification-only",name:"DS3 qualification test only"}' \
      "$payload/evidence/test-public.json" | api 204 publishers --data-binary @-
  fi
  api 200 publishers
  jq -e --arg key "$publisher" '(.publishers|length)==1 and
    (.publishers[0] | .keyId==$key and .trusted==true and .revoked==false)' "$work/response" >/dev/null
  api 204 logout -X POST
  api 401 session
}

main() {
  inputs
  lane=$(boot_lane) || return 1
  stage_node
  # No dependency-triggered service start before the lane and boot checks.
  if systemctl is-active --quiet postgresql.service ||
     systemctl is-active --quiet postgresql@17-main.service ||
     systemctl is-active --quiet cloud-core.service; then
    return 1
  fi
  systemctl start postgresql.service
  listen=$(runuser -u postgres -- psql -XAt -d postgres -c 'SHOW listen_addresses')
  [[ -z $listen ]]
  if [[ $lane == fresh ]]; then fresh; fi
  start_store
  publisher_check
  if [[ $lane == fresh ]]; then sed -i '/^CLOUD_CORE_BOOTSTRAP_PASSWORD=/d' /etc/cloud-core/cloud-core.env; fi
  bash tests/ds3-lifecycle/guest.sh
}
if [[ ${BASH_SOURCE[0]} == "$0" ]]; then main; fi
