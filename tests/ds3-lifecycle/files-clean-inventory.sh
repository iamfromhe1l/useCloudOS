#!/usr/bin/env bash
# Validate the exact clean-only inventory. The caller separately authenticates
# the ISO digest, publisher and package signature; this never executes a package.
set -euo pipefail
[[ $# == 3 && $2 =~ ^[a-f0-9]{40}$ && $3 == 0.6.0 ]]
payload=$1
sha=$2
file=files-$3.usecloud
[[ ! -e $payload/restic && ! -L $payload/restic ]]
[[ -d $payload/packages && ! -L $payload/packages ]]
shopt -s nullglob dotglob
entries=("$payload/packages/"*)
[[ ${#entries[@]} == 1 && ${entries[0]} == "$payload/packages/$file" ]]
for input in "$payload/packages/$file" "$payload/evidence/sources.txt" "$payload/evidence/signed.sha256"; do
  [[ -f $input && ! -L $input && $(stat -c %h "$input") == 1 ]]
done
hash=$(sha256sum "$payload/packages/$file" | cut -d' ' -f1)
cmp -s "$payload/evidence/sources.txt" <(printf 'candidate %s files %s\n' "$sha" "$3")
cmp -s "$payload/evidence/signed.sha256" <(printf '%s  %s\n' "$hash" "$file")
