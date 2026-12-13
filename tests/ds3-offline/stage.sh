#!/usr/bin/env bash
# Future unprivileged amd64 runner only. No installation or daemon startup.
set -Eeuo pipefail
umask 077
export LC_ALL=C
[[ $# == 2 && $EUID != 0 && $(uname -m) == x86_64 ]]
candidate=$(realpath "$1")
payload=$(realpath "$2")
[[ $(git -C "$candidate" rev-parse HEAD) == 072847be342d65bebc81b8d36fbbc007c6345597 ]]
[[ -z $(git -C "$candidate" status --porcelain) ]]
[[ -s $payload/evidence/signed.sha256 && -s $payload/restic ]]
helper=$(realpath "$(dirname "$0")/runtime.py")
dest=$payload/offline
[[ ! -e $dest ]]
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
mkdir -p offline/debs/partial lists/partial
touch status empty.conf
# Empty dpkg status prevents runner packages from satisfying guest dependencies.
snapshot=https://snapshot.debian.org/archive/debian/20261201T000000Z/
key=/usr/share/keyrings/debian-archive-keyring.gpg
[[ -r $key ]]
echo "deb [arch=amd64 signed-by=$key] $snapshot trixie main" > sources.list
cat >apt.conf <<CONF
Dir::Etc::Parts "-";
Dir::Etc::main "$work/empty.conf";
Dir::Etc::sourcelist "$work/sources.list";
Dir::Etc::sourceparts "-";
Dir::Etc::preferences "$work/empty.conf";
Dir::Etc::preferencesparts "-";
Dir::State "$work";
Dir::State::status "$work/status";
Dir::Cache "$work";
Dir::Cache::archives "$work/offline/debs";
Dir::Cache::pkgcache "";
Dir::Cache::srcpkgcache "";
APT::Architecture "amd64";
Acquire::Languages "none";
APT::Update::Error-Mode "any";
CONF
export APT_CONFIG=$work/apt.conf
roots=(postgresql-17 postgresql-client-17 docker.io docker-cli busybox-static
  chromium chromium-sandbox fonts-liberation libnss3-tools ca-certificates
  openssl iproute2 jq curl libstdc++6)
printf '%s\n' "${roots[@]}" >offline/roots
apt-get update
mkdir offline/lists
cp lists/*_InRelease lists/*_binary-amd64_Packages* offline/lists/
cp sources.list offline/
apt-get --no-install-recommends --print-uris -y install "${roots[@]}" > plan
apt-get --no-install-recommends --download-only -y install "${roots[@]}"
python3 "$helper" plan >offline/debian.tsv
for root in "${roots[@]}"; do
  cut -f1 offline/debian.tsv | grep -Fx "$root" >/dev/null
done
dpkg-deb -x offline/debs/busybox-static_*.deb busybox
bb=$(find busybox -type f -name busybox)
"$bb" --list >offline/applets
for applet in sh sleep sha256sum; do grep -Fx "$applet" offline/applets >/dev/null; done
rmdir offline/debs/partial
rm -f offline/debs/lock
# https://nodejs.org/dist/v24.24.0/SHASUMS256.txt (linux-x64.tar.xz)
node=node-v24.24.0-linux-x64.tar.xz
curl -fsSL --proto '=https' --proto-redir '=https' --max-time 120 "https://nodejs.org/dist/v24.24.0/$node" -o "$node"
echo "e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17  $node" | sha256sum -c
tar -xJf "$node" --strip-components=2 -C offline node-v24.24.0-linux-x64/bin/node
python3 "$helper" runtime "$candidate/package-lock.json" >offline/npm.tsv
[[ ! -e $dest ]]
mv -T offline "$dest"
cd "$payload"
python3 -I "$helper" inventory >evidence/offline.sha256
digest=$(sha256sum evidence/offline.sha256 | cut -d' ' -f1)
python3 -I "$helper" verify "$payload" "$digest"
(cd offline; ./node --input-type=module -e "await import('vite'); await import('@playwright/test')")
printf '%s  evidence/offline.sha256\n' "$digest"
