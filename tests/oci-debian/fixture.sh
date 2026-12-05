#!/bin/bash
set -Eeuo pipefail
umask 077
cd /run/usecloud-oci
stage=boot
report() { printf '%s\n' "$*" > /dev/ttyS0; }
trap 'report "USECLOUD_OCI_FAILED stage=$stage status=$? line=$LINENO"; sync; systemctl --no-block poweroff || :' ERR
. /etc/os-release
[[ $ID == debian && $VERSION_ID == 13 ]]
report "USECLOUD_OCI_START Debian $VERSION_ID $(uname -r)"
export DEBIAN_FRONTEND=noninteractive
stage=binaries
bin=/usr/local/libexec/usecloud-oci-fixture
[[ -x $bin/usecloud && -x $bin/cloud-core ]]
stage=packages
apt-get -o Acquire::Retries=2 update > packages.log 2>&1
apt-get -o Acquire::Retries=2 install -y --no-install-recommends docker.io docker-cli busybox-static docker-registry postgresql jq curl ca-certificates >> packages.log 2>&1
systemctl start docker postgresql
pg_lsclusters --no-header | awk '$4 == "online" {ok=1} END {exit !ok}'
runuser -u postgres -- createuser root
runuser -u postgres -- createdb -O root usecloudfixture
stage=registry
cat > registry.yml <<'REGISTRY'
version: 0.1
log:
  level: warn
storage:
  filesystem:
    rootdirectory: /run/usecloud-oci/registry
http:
  addr: 127.0.0.1:5001
REGISTRY
docker-registry serve registry.yml > registry.log 2>&1 &
wait_http() {
    local uri=$1
    for _ in {1..50}; do
        if curl -fsS --noproxy '*' --max-time 2 "$uri" >/dev/null 2>&1; then return; fi
        sleep 1
    done
    return 1
}
wait_http http://127.0.0.1:5001/v2/
registry=127.0.0.1:5001/fixture
for marker in a b; do
    mkdir -p "root-$marker/bin"
    install -m 0755 "$(command -v busybox)" "root-$marker/bin/busybox"
    printf %s "$marker" > "root-$marker/marker"
    cat > "root-$marker/bin/fixture-init" <<'INIT'
#!/bin/busybox sh
trap 'exit 0' TERM INT
while :; do
    /bin/busybox sleep 1 &
    wait "$!"
done
INIT
    chmod 0755 "root-$marker/bin/fixture-init"
    tar -C "root-$marker" -cf "$marker.tar" bin marker
    docker image import "$marker.tar" "$registry:$marker" > "$marker.import"
    docker push "$registry:$marker" > "$marker.push"
    digest="$(curl --noproxy '*' -fsSI --max-time 10 -H 'Accept: application/vnd.docker.distribution.manifest.v2+json' "http://127.0.0.1:5001/v2/fixture/manifests/$marker" |
        awk 'tolower($1)=="docker-content-digest:" {gsub(/\r/,"",$2);print $2}')"
    [[ $digest =~ ^sha256:[0-9a-f]{64}$ ]]
    printf %s "$registry@$digest" > "$marker.pin"
done
pin_a=$(cat a.pin)
pin_b=$(cat b.pin)
[[ $pin_a != "$pin_b" ]]
# Move the original tag away from A after recording its digest.
docker tag "$registry:b" "$registry:a"
docker push "$registry:a" > moved.push
docker image rm "$registry:a" "$registry:b" >/dev/null
stage=cache-platform
mkdir metadata-only
printf '%s\n' 'Synthetic alternate architecture; no executable' > metadata-only/synthetic
tar -C metadata-only -cf metadata-only.tar synthetic
docker image import --platform=linux/arm64 metadata-only.tar "$registry:alternate" > alternate.import
docker push "$registry:alternate" > alternate.push
alternate_digest=$(curl --noproxy '*' -fsSI --max-time 10 -H 'Accept: application/vnd.docker.distribution.manifest.v2+json' "http://127.0.0.1:5001/v2/fixture/manifests/alternate" |
    awk 'tolower($1)=="docker-content-digest:" {gsub(/\r/,"",$2);print $2}')
[[ $alternate_digest =~ ^sha256:[0-9a-f]{64}$ ]]
pin_alternate="$registry@$alternate_digest"
docker image rm "$registry:alternate" >/dev/null
docker pull --platform=linux/arm64 "$pin_alternate" > alternate.pull
[[ $(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$pin_alternate") == linux/arm64 ]]
[[ $(docker version --format '{{.Server.Os}}/{{.Server.Arch}}') == linux/amd64 ]]
stage=packages-sign
"$bin/usecloud" app keygen publisher.key
"$bin/usecloud" app public-key publisher.key | jq '.+{publisherId:"oci-fixture",name:"OCI fixture"}' > publisher.json
for variant in a b paired partial mismatch; do
    appid=oci-fixture
    permissions='["storage.app-data"]'
    ver=1.0.0
    pin=$pin_a
    runtime_command='["/bin/busybox", "sleep", "86400"]'
    if [[ $variant == b ]]; then ver=1.1.0; pin=$pin_b; runtime_command='["/bin/fixture-init"]'; fi
    case "$variant" in
        paired|partial)
            appid="oci-fixture-$variant"
            pin=$pin_b
            runtime_command='["/bin/fixture-init"]'
            permissions='["network.lan"]'
            if [[ $variant == paired ]]; then permissions='["network.lan","network.internet"]'; fi
            ;;
        mismatch)
            appid=oci-fixture-mismatch
            pin=$pin_alternate
            permissions='[]'
            runtime_command='["/no-fixture-entrypoint"]'
            ;;
    esac
    mkdir "package-$variant"
    cat > "package-$variant/manifest.yaml" <<MANIFEST
apiVersion: usecloud.io/v1
kind: App
metadata:
  id: $appid
  name: OCI Fixture
  version: $ver
  description: Disposable local acceptance fixture
  author: OCI fixture
platform:
  minVersion: 0.1.0
  hostVersion: 1
runtime:
  type: container
  image: $pin
  internalPort: 8080
  command: $runtime_command
navigation:
  desktop: false
  dock: false
  icon: apps
  colorRole: primary
permissions: $permissions
MANIFEST
    "$bin/usecloud" app pack "package-$variant" "$variant.usecloud" >/dev/null
    "$bin/usecloud" app sign "$variant.usecloud" publisher.key oci-fixture 'OCI fixture'
    "$bin/usecloud" app verify "$variant.usecloud" > "$variant.verify"
done
rm -- publisher.key
stage=core
base=http://127.0.0.1:18080
export CLOUD_CORE_DATABASE_URL='postgresql:///usecloudfixture?host=/var/run/postgresql'
export CLOUD_CORE_APP_ROOT=/var/lib/usecloud-fixture/apps
export CLOUD_CORE_DATA_ROOT=/var/lib/usecloud-fixture/data
export CLOUD_CORE_SHARED_ROOT=/var/lib/usecloud-fixture/shared
export CLOUD_CORE_CATALOG_ROOT=/var/lib/usecloud-fixture/catalog
export CLOUD_CORE_SOCKET_ROOT=/run/usecloud-fixture/apps
export CLOUD_CORE_ADDR=127.0.0.1:18080 CLOUD_CORE_ORIGIN=$base CLOUD_CORE_DEV_HTTP=1 CLOUD_CORE_SECURE_COOKIE=0
password=$(od -An -v -tx1 -N24 /dev/urandom | tr -d ' \n')
printf '{"username":"owner","password":"%s"}\n' "$password" > login.json
CLOUD_CORE_BOOTSTRAP_PASSWORD="$password" "$bin/cloud-core" > core.log 2>&1 &
unset password
wait_http "$base/api/v1/health"
api() { curl --noproxy '*' -sS --max-time 75 -b session -c session -H "Origin: $base" "$@"; }
expect() {
    local want=$1 got rc=0 started=$SECONDS
    shift
    got=$(api -o response -w '%{http_code}' "$@") || rc=$?
    report "USECLOUD_OCI_HTTP stage=$stage expected=$want actual=$got curl=$rc elapsed=$((SECONDS-started))s"
    [[ $rc == 0 && $got == "$want" ]]
}
expect 200 -H 'Content-Type: application/json' --data-binary @login.json "$base/api/v1/login"
rm -- login.json
expect 204 -H 'Content-Type: application/json' --data-binary @publisher.json "$base/api/v1/publishers"
name=usecloud-app-oci-fixture
data="$CLOUD_CORE_DATA_ROOT/oci-fixture"
container() {
    local pin=$1 ver=$2 marker=$3
    docker inspect "$name" | jq -e --arg pin "$pin" --arg ver "$ver" --arg data "$data" '
        .[0] | .State.Running and .Config.Image==$pin and
        .Config.Labels["io.usecloud.app"]=="oci-fixture" and .Config.Labels["io.usecloud.version"]==$ver and
        .HostConfig.NetworkMode=="none" and .HostConfig.Privileged==false and
        (.HostConfig.CapDrop|index("ALL")!=null) and ((.HostConfig.CapAdd//[])|length==0) and
        any(.HostConfig.SecurityOpt[]; .=="no-new-privileges" or .=="no-new-privileges:true") and
        (.Mounts|length==1 and .[0].Source==$data and .[0].Destination=="/data" and .[0].Type=="bind")' >/dev/null
    [[ $(docker exec "$name" /bin/busybox cat /marker) == "$marker" ]]
}
stage=install
expect 201 -H 'Content-Type: application/octet-stream' --data-binary @a.usecloud "$base/api/v1/apps/install?confirm=1"
jq -e --arg pin "$pin_a" '.status=="running" and .trust=="verified" and .manifest.runtime.image==$pin' response >/dev/null
container "$pin_a" 1.0.0 a
printf 'fixture-data\000\377\n' > expected.bin
docker exec -i "$name" /bin/busybox sh -c '/bin/busybox cat > /data/keep.bin' < expected.bin
cmp expected.bin "$data/keep.bin"
report "USECLOUD_OCI_CHECK signed-install-default-policy-data=ok"
stage=restart
report "USECLOUD_OCI_CHECK restart-before $(docker inspect --format 'running={{.State.Running}} started={{.State.StartedAt}}' "$name")"
restart_result=0
expect 204 -X POST "$base/api/v1/apps/oci-fixture/restart" || restart_result=$?
for delay in 0 3; do
    sleep "$delay"
    runtime_state=$(docker inspect --format 'running={{.State.Running}} exit={{.State.ExitCode}} started={{.State.StartedAt}} finished={{.State.FinishedAt}}' "$name" 2>/dev/null) || runtime_state=unavailable
    api_code=$(api -o state-response -w '%{http_code}' "$base/api/v1/apps") || api_code=unavailable
    registry_state=unavailable
    if [[ $api_code == 200 ]]; then
        registry_state=$(jq -er '.applications[] | select(.manifest.metadata.id=="oci-fixture") | .status' state-response) || registry_state=unavailable
        case "$registry_state" in running|stopped|failed|installed|unavailable) ;; *) registry_state=unexpected;; esac
    fi
    report "USECLOUD_OCI_CHECK restart-after delay=${delay}s $runtime_state registry=$registry_state http=$api_code"
done
test "$restart_result" -eq 0
container "$pin_a" 1.0.0 a
docker exec "$name" /bin/busybox cat /data/keep.bin | cmp expected.bin -
stage=update
expect 200 "$base/api/v1/apps"
snap=$(jq -er '.applications[] | select(.manifest.metadata.id=="oci-fixture") | .updateSnapshot' response)
[[ $snap =~ ^[0-9a-f]{64}$ ]]
expect 204 -H 'Content-Type: application/octet-stream' --data-binary @b.usecloud "$base/api/v1/apps/update?confirm=1&expectedSnapshot=$snap"
container "$pin_b" 1.1.0 b
docker exec "$name" /bin/busybox cat /data/keep.bin | cmp expected.bin -
stage=uninstall
expect 204 -X DELETE "$base/api/v1/apps/oci-fixture?confirm=1"
expect 200 "$base/api/v1/apps"
jq -e '[.applications[]? | select(.manifest.metadata.id=="oci-fixture")] | length==0' response >/dev/null
if docker inspect "$name" >/dev/null 2>&1; then false; fi
cmp expected.bin "$data/keep.bin"
# These applications make no external requests. Only inspect the Engine configuration.
stage=network-paired
expect 201 -H 'Content-Type: application/octet-stream' --data-binary @paired.usecloud "$base/api/v1/apps/install?confirm=1"
jq -e '.status=="running" and .trust=="verified" and (.grants|sort)==["network.internet","network.lan"]' response >/dev/null
docker inspect usecloud-app-oci-fixture-paired | jq -e '
    .[0] | .State.Running and .Config.Labels["io.usecloud.app"]=="oci-fixture-paired" and
    .HostConfig.NetworkMode=="bridge" and .HostConfig.Privileged==false and
    (.HostConfig.CapDrop|index("ALL")!=null) and ((.HostConfig.CapAdd//[])|length==0) and
    any(.HostConfig.SecurityOpt[]; .=="no-new-privileges" or .=="no-new-privileges:true") and
    ((.Mounts//[])|length==0)' >/dev/null
expect 204 -X DELETE "$base/api/v1/apps/oci-fixture-paired?confirm=1"
report 'USECLOUD_OCI_CHECK paired-network-bridge=ok'
stage=network-partial
expect 201 -H 'Content-Type: application/octet-stream' --data-binary @partial.usecloud "$base/api/v1/apps/install?confirm=1"
jq -e '.status=="failed" and .trust=="verified" and .grants==["network.lan"]' response >/dev/null
containers=$(docker container ls --all --filter 'name=^/usecloud-app-oci-fixture-partial$' --format '{{.Names}}')
[[ -z $containers ]]
expect 204 -X DELETE "$base/api/v1/apps/oci-fixture-partial?confirm=1"
expect 200 "$base/api/v1/apps"
jq -e '[.applications[]? | select(.manifest.metadata.id=="oci-fixture-paired" or .manifest.metadata.id=="oci-fixture-partial")] | length==0' response >/dev/null
report 'USECLOUD_OCI_CHECK partial-network-no-container=ok'
stage=cached-platform-mismatch
expect 201 -H 'Content-Type: application/octet-stream' --data-binary @mismatch.usecloud "$base/api/v1/apps/install?confirm=1"
jq -e --arg pin "$pin_alternate" '.status=="failed" and .trust=="verified" and .manifest.runtime.image==$pin' response >/dev/null
grep -Fq 'OCI image platform is incompatible with this engine; choose a matching image' core.log
containers=$(docker container ls --all --filter 'name=^/usecloud-app-oci-fixture-mismatch$' --format '{{.Names}}')
[[ -z $containers ]]
expect 204 -X DELETE "$base/api/v1/apps/oci-fixture-mismatch?confirm=1"
report 'USECLOUD_OCI_CHECK cached-platform-mismatch-no-container=ok'
report "USECLOUD_OCI_OK Debian $VERSION_ID Docker $(docker version --format '{{.Server.Version}}') A=$pin_a B=$pin_b data=$(sha256sum expected.bin | cut -d' ' -f1)"
rm -- session
sync
systemctl --no-block poweroff
