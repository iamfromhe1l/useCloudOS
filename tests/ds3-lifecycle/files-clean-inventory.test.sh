#!/usr/bin/env bash
set -eu
here=$(dirname "$(realpath "$0")")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/packages" "$work/evidence"
file=files-0.6.0.usecloud
sha=$(printf 'a%.0s' {1..40})
printf synthetic >"$work/packages/$file"
printf 'candidate %s files 0.6.0\n' "$sha" >"$work/evidence/sources.txt"
(cd "$work/packages"; sha256sum "$file") >"$work/evidence/signed.sha256"
verify() { bash "$here/files-clean-inventory.sh" "$work" "$sha" 0.6.0; }
reject() { if verify; then echo 'unexpected admission' >&2; exit 1; fi; }
verify
touch "$work/packages/extra"
reject
rm "$work/packages/extra"
printf 'baseline %s files 0.6.0\n' "$sha" >>"$work/evidence/sources.txt"
reject
printf 'candidate %s files 0.6.0\n' "$sha" >"$work/evidence/sources.txt"
printf changed >>"$work/packages/$file"
reject
printf synthetic >"$work/packages/$file"
printf '\n' >>"$work/evidence/signed.sha256"
reject
(cd "$work/packages"; sha256sum "$file") >"$work/evidence/signed.sha256"
touch "$work/restic"
reject
rm "$work/restic"
ln -s "$work/nonexistent" "$work/restic"
reject
rm "$work/restic"
verify
echo 'synthetic clean inventory: positive and six negative cases PASS'
