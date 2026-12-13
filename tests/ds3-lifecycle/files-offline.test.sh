#!/usr/bin/env bash
# Exercise only the handoff. No block device, mounts, downloads or Node.
set -euo pipefail
cd "$(dirname "$0")"
here=$PWD
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
sed -e "s|/opt/ds3/tests/ds3-offline/runtime.py|$here/../ds3-offline/runtime.py|" \
    -e "s|/usr/local/libexec/ds3/node|$tmp/bin/node|g" files-provision.sh > "$tmp/lib"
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
lane=fresh
handoff() {
  mount_verified
  stage_node
}
handoff
[[ -f bin/node && -f node_modules/@playwright/test/cli.js ]]
grep -Fxq -- "-t iso9660 -o ro,nosuid,nodev,noexec /dev/vdb $payload" mounts
lane=resume
handoff
echo changed > "$payload/offline/node"
(cd "$payload"; /usr/bin/python3 -I "$here/../ds3-offline/runtime.py" inventory > evidence/offline.sha256)
if mount_verified 2>/dev/null; then exit 1; fi
[[ $(cat bin/node) == synthetic ]]
echo 'PASS synthetic immutable ISO guard, independent pin, fresh and resume staging'
