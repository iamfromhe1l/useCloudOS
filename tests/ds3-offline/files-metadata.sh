#!/usr/bin/env bash
# Proposed one-shot: public repo, standard ubuntu-24.04 amd64, contents: read,
# timeout-minutes: 3, no secrets, caches, uploads or retries. Metadata only.
set -Eeuo pipefail
umask 077
export LC_ALL=C
phase=ENV
work=
trap 'rc=$?; if [[ -n $work ]]; then rm -rf -- "$work"; fi; if ((rc)); then echo "FILES_META_BLOCKED_$phase"; fi' EXIT
exec 2>/dev/null
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted &&
   "${GITHUB_RUN_ATTEMPT:-}" == 1 && $EUID != 0 && $(uname -m) == x86_64 ]]
[[ $(jq -r .repository.private "$GITHUB_EVENT_PATH") == false ]]
work=$(mktemp -d)
cd "$work"
fetch() {
  curl -q -fsSL --proto '=https' --proto-redir '=https' --max-redirs 2 \
    --connect-timeout 6 --max-time 25 --max-filesize "$2" --retry 0 -o "$3" "$1"
}
phase=NODE
fetch https://nodejs.org/dist/v24.24.0/SHASUMS256.txt 65536 node.sums
grep -Fxq 'e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17  node-v24.24.0-linux-x64.tar.xz' node.sums
echo FILES_META_NODE_OK

phase=KEY
# Debian 13 stable release fingerprint from debian-archive-trixie-stable.pgp.
key=41587F7DB8C774BCCF131416762F67A0B2C39DE4
export GNUPGHOME=$work/gnupg
mkdir "$GNUPGHOME"
fetch https://ftp-master.debian.org/keys/release-13.asc 65536 release.asc
# The signed release also carries the two Debian automatic signatures.
fetch https://ftp-master.debian.org/keys/archive-key-12.asc 131072 archive12.asc
fetch https://ftp-master.debian.org/keys/archive-key-13.asc 131072 archive13.asc
gpg --batch --import release.asc archive12.asc archive13.asc
gpg --batch --export "$key" >stable.gpg
[[ -s stable.gpg ]]

phase=RELEASE
snapshot=https://snapshot.debian.org/archive/debian/20261201T000000Z/dists/trixie
index=be3d7d96a040eda0505c1808cccc67f183bbc05dff0842c50f88e6c396557412
folder=dists/trixie/main/binary-amd64/by-hash/SHA256
mkdir -p "$folder" lists/partial archives/partial
fetch "$snapshot/InRelease" 524288 dists/trixie/InRelease
# Authenticate before requesting the single index. APT rechecks the signature,
# signed index hashes and Valid-Until using only the local metadata below.
gpg --batch --no-auto-key-retrieve --status-fd 1 --verify dists/trixie/InRelease >status.gpg
grep -q "^\[GNUPG:\] VALIDSIG $key " status.gpg
phase=FRESHNESS
grep -Fxq 'Codename: trixie' dists/trixie/InRelease
grep -Fxq 'Acquire-By-Hash: yes' dists/trixie/InRelease
grep -Eq "^ $index +9679304 main/binary-amd64/Packages[.]xz$" dists/trixie/InRelease
release_date=$(sed -n 's/^Date: //p' dists/trixie/InRelease)
[[ -n $release_date ]]
stamp=$(date -u -d "$release_date" +%s)
now=$(date -u +%s)
((stamp <= now && now - stamp <= 2592000))
phase=INDEX
fetch "$snapshot/main/binary-amd64/by-hash/SHA256/$index" 9679304 "$folder/$index"
echo "$index  $folder/$index" | sha256sum -c --status

# The file transport can use the canonical filename for the same checked bytes.
ln "$folder/$index" dists/trixie/main/binary-amd64/Packages.xz
phase=APT
touch empty.conf status
echo "deb [arch=amd64 signed-by=$work/stable.gpg by-hash=force valid-until-max=2592000] file:$work trixie main" >sources.list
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
Dir::Cache::pkgcache "";
Dir::Cache::srcpkgcache "";
APT::Architecture "amd64";
APT::Update::Error-Mode "any";
Acquire::Languages "none";
Acquire::Retries "0";
Acquire::CompressionTypes::Order { "xz"; };
CONF
export APT_CONFIG=$work/apt.conf
apt-get update >update.log
echo FILES_META_INDEX_OK
phase=PLAN
roots=(postgresql-17 postgresql-client-17 chromium chromium-sandbox fonts-liberation
       libnss3-tools ca-certificates openssl iproute2 jq curl libstdc++6)
apt-get --print-uris --no-install-recommends -y install "${roots[@]}" >plan
for root in "${roots[@]}"; do
  awk -v prefix="${root}_" '$1 ~ /^.file:/ && index($2,prefix)==1 {found=1} END {exit !found}' plan
done
echo FILES_META_PLAN_OK
