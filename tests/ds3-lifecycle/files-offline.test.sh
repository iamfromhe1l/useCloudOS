#!/usr/bin/env bash
# Exercise only the handoff. No block device, mounts, downloads or Node.
set -euo pipefail
cd "$(dirname "$0")"
here=$PWD
tmp=$(mktemp -d)
trap 'chmod -R u+w "$tmp"; rm -rf -- "$tmp"' EXIT
sed -e "s|/opt/ds3/tests/ds3-offline/runtime.py|$here/../ds3-offline/runtime.py|" \
    -e "s|/usr/local/libexec/ds3/node|$tmp/bin/node|g" -e 's/check_modes "$runtime" 0/check_modes "$runtime" "$EUID"/' files-provision.sh > "$tmp/lib"
source "$tmp/lib"
cd "$tmp"
payload=$tmp/fixture
mkdir -p "$payload"/{offline/node_modules/@playwright/test,evidence} bin
echo synthetic > "$payload/offline/node"
echo synthetic > "$payload/offline/node_modules/@playwright/test/cli.js"
(cd "$payload"; /usr/bin/python3 -I "$here/../ds3-offline/runtime.py" inventory > evidence/offline.sha256)
offline=$(sha256sum "$payload/evidence/offline.sha256" | cut -d' ' -f1)
iso=$(printf '%064d' 1)
readonly_disk=1
blockdev() { echo "$readonly_disk"; }
sha256sum() { echo "$iso_on_disk  synthetic"; }
mount() { echo "$*" >> mounts; }
iso_on_disk=wrong
if mount_verified; then exit 1; fi
iso_on_disk=$iso
readonly_disk=0
if mount_verified; then exit 1; fi
[[ ! -e mounts ]]
readonly_disk=1
# Synthetic ACL subjects only. No account changes or actual guest launch.
web_uid=60001
browser_uid=60002
probe_runtime() { echo "$1 $2" >> probes; }
# Only the test copy runs as the local unprivileged fixture owner.
# Only one UID is mapped in some development sandboxes. Exercise the exact
# setfacl arguments in explicit dry-run mode there, simulating owner read-only bits
# on temporary files only. The guest has no such fallback.
if [[ ${1:-} == --acl-dry-run ]]; then
  echo 'Synthetic ACL dry run only'
  # Use a private dry-run shim for both direct and find -exec invocations.
  mkdir shim
  setfacl_bin=$(command -v setfacl)
  export setfacl_bin
  printf '%s\n' '#!/bin/bash' 'command "$setfacl_bin" --test "$@" >> acl-plan || exit 1' 'for f in "${@:2}"; do chmod u-w "$f"; done' > shim/setfacl
  chmod 0700 shim/setfacl
  export PATH="$tmp/shim:$PATH"
  dry=true
  hash -r
else
  dry=false
fi
lane=fresh
handoff() {
  mount_verified
  stage_node
}
handoff
[[ -f bin/node && -f node_modules/@playwright/test/cli.js ]]
grep -Fxq -- "-t iso9660 -o ro,nosuid,nodev,noexec /dev/vdb $payload" mounts
[[ $(cat probes) == $'ds3-web 60001\nds3-browser 60002' ]]
cli=node_modules/@playwright/test/cli.js
for path in bin/node node_modules node_modules/@playwright "$cli"; do
  rights=r-x
  if [[ $path == "$cli" ]]; then rights=r--; fi
  if $dry; then
    grep -F "$path: u::$rights,u:60001:$rights,u:60002:$rights,g::---,m::$rights,o::---" acl-plan >/dev/null
  else
    for uid in "$web_uid" "$browser_uid"; do
      getfacl -cpn "$path" | grep -Fx "user:$uid:$rights" >/dev/null
    done
  fi
  [[ $(stat -c %a "$path") == *0 ]]
done
if $dry; then chmod g+w "$cli"; else setfacl -m u:60002:rw- "$cli"; fi
if check_modes bin/node "$EUID"; then exit 1; fi
if $dry; then chmod g-w "$cli"; else setfacl -m u:60002:r-- "$cli"; fi
lane=resume
handoff
echo changed > "$payload/offline/node"
(cd "$payload"; /usr/bin/python3 -I "$here/../ds3-offline/runtime.py" inventory > evidence/offline.sha256)
if mount_verified 2>/dev/null; then exit 1; fi
[[ $(cat bin/node) == synthetic ]]
echo 'PASS synthetic ISO guard, independent pin, runtime modes, write rejection and resume'
