#!/usr/bin/env bash
# Build-only: exact source artifacts, no Core service, Docker or installation.
set -Eeuo pipefail
umask 077
[[ $# == 3 ]]
lanes=(baseline candidate)
apps=(files backup containers)
if [[ $1 == files-clean ]]; then
  lanes=(candidate)
  apps=(files)
else
  baseline=$(realpath "$1")
fi
candidate=$(realpath "$2")
out=$(realpath -m "$3")
[[ ! -e "$out" ]]
base_sha=a4854240db8b979a1a954a9f7056feb936ca7aed
head_sha=072847be342d65bebc81b8d36fbbc007c6345597
if [[ $1 != files-clean ]]; then
  [[ $(git -C "$baseline" rev-parse HEAD) == "$base_sha" ]]
  [[ -z $(git -C "$baseline" status --porcelain) ]]
fi
[[ $(git -C "$candidate" rev-parse HEAD) == "$head_sha" ]]
[[ -z $(git -C "$candidate" status --porcelain) ]]
[[ $(go version) == 'go version go1.27.0 linux/amd64' ]]
[[ $(node --version) == v24.* ]]
export GOTOOLCHAIN=local GOOS=linux GOARCH=amd64 CGO_ENABLED=0
mkdir -p "$out/packages" "$out/evidence"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
(cd "$candidate"; go build -mod=readonly -trimpath -o "$out/usecloud" ./core/backend/cmd/usecloud)
for lane in "${lanes[@]}"; do
  if [[ $lane == baseline ]]; then
    source=$baseline; sha=$base_sha; versions=(0.4.0 0.15.0 0.2.0)
  else
    source=$candidate; sha=$head_sha; versions=(0.6.0 0.16.0 0.3.0)
  fi
  (
    cd "$source"
    npm ci --ignore-scripts --no-audit --no-fund
    npm run build:shared
    for i in "${!apps[@]}"; do
      app=${apps[i]}; version=${versions[i]}
      npm run build -w "@usecloud/$app"
      stage="$work/$lane-$app"
      mkdir -p "$stage/backend" "$stage/frontend"
      cp "apps/$app/manifest/manifest.yaml" "$stage/manifest.yaml"
      cp -R "apps/$app/frontend/dist/." "$stage/frontend/"
      go build -mod=readonly -trimpath -o "$stage/backend/$app-service" "./apps/$app/backend/cmd/$app-service"
      "$out/usecloud" app validate "$stage/manifest.yaml" > "$out/evidence/$lane-$app.manifest.json"
      jq -e --arg id "$app" --arg version "$version" '.metadata.id==$id and .metadata.version==$version' "$out/evidence/$lane-$app.manifest.json" >/dev/null
      archive="$out/packages/$app-$version.usecloud"
      "$out/usecloud" app pack "$stage" "$archive"
      "$out/usecloud" app inspect "$archive" > "$out/evidence/$lane-$app.unsigned.json"
      printf '%s  %s\n' "$(sha256sum "$archive" | cut -d' ' -f1)" "$(basename "$archive")" >> "$out/evidence/unsigned.sha256"
      printf '%s %s %s %s\n' "$lane" "$sha" "$app" "$version" >> "$out/evidence/sources.txt"
    done
  )
done
# Stage the exact Core executable and production frontend, without starting services.
(
  cd "$candidate"
  commit=$(git rev-parse --short=12 HEAD)
  build_time=$(git show -s --format=%cI HEAD)
  go build -mod=readonly -trimpath \
    -ldflags "-X usecloudos/backend/internal/buildinfo.Version=ds3-qualification -X usecloudos/backend/internal/buildinfo.Commit=$commit -X usecloudos/backend/internal/buildinfo.BuildTime=$build_time" \
    -o "$out/cloud-core" ./core/backend/cmd/cloud-core
  npm run build -w @usecloud/core-frontend
  cp -R core/frontend/dist "$out/core-ui"
  cp infra/systemd/cloud-core.service "$out/cloud-core.service"
)
(
  cd "$out"
  sha256sum cloud-core cloud-core.service
  find core-ui -type f -print0 | sort -z | xargs -0 sha256sum
) > "$out/evidence/core.sha256"
# A private temporary test-only key; the key never enters payload or evidence.
"$out/usecloud" app keygen "$work/test.pkcs8"
"$out/usecloud" app public-key "$work/test.pkcs8" > "$out/evidence/test-public.json"
for archive in "$out/packages/"*.usecloud; do
  name=$(basename "$archive")
  "$out/usecloud" app sign "$archive" "$work/test.pkcs8" ds3-qualification-only 'DS3 qualification test only'
  "$out/usecloud" app verify "$archive" > "$out/evidence/$name.verify.json"
  jq -e --slurpfile public "$out/evidence/test-public.json" '.signature.keyId == $public[0].keyId' "$out/evidence/$name.verify.json" >/dev/null
done
(cd "$out/packages"; sha256sum -- *.usecloud) > "$out/evidence/signed.sha256"
printf 'PACK_VERIFY_PASS %s reconstructed source artifact(s); not registry trust or runtime qualification\n' "$(wc -l < "$out/evidence/signed.sha256")"
