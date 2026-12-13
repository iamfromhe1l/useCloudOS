#!/usr/bin/env bash
# Stage the upstream pinned binary; not an installation.
set -Eeuo pipefail
umask 077
[[ $# == 1 ]]
out=$(realpath "$1")
[[ -d "$out" && ! -e "$out/restic" ]]
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
name=restic_0.20.0_linux_amd64.bz2
curl --proto '=https' --proto-redir '=https' -fLsS --connect-timeout 12 --max-time 120 -o "$work/$name" "https://github.com/restic/restic/releases/download/v0.20.0/$name"
(cd "$work"; printf '%s  %s\n' 0ccd9fa7885074a24603b051e01bf9bd8b5e45d6a1791e9d9887e9e9372107f7 "$name" | sha256sum -c)
bzip2 -dc "$work/$name" > "$out/restic"
chmod 0700 "$out/restic"
"$out/restic" version | grep -E '^restic 0\.20\.0 '
# Retain the decompressed binary pin independently of the payload.
sha256sum "$out/restic"
