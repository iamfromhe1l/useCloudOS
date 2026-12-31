#!/usr/bin/env bash
# Only the hosted runner's preinstalled binaries and a fresh private cluster.
set -euo pipefail
umask 077
bin=/usr/lib/postgresql/16/bin
for tool in initdb pg_ctl postgres pg_isready; do
  test -x "$bin/$tool" || { echo "Missing PostgreSQL 16 tool: $tool" >&2; exit 1; }
done
work=$(mktemp -d /tmp/core-ci.XXXXXXXX)
cleanup() {
  if [[ -f "$work/data/postmaster.pid" ]]; then
    "$bin/pg_ctl" -D "$work/data" -m fast -w -t 30 stop || exit 1
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
"$bin/initdb" -D "$work/data" --auth-local=peer --auth-host=reject -E UTF8 --no-locale
"$bin/pg_ctl" -D "$work/data" -l "$work/postgres.log" \
  -o "-c listen_addresses='' -k $work" -w -t 30 start
export USECLOUD_TEST_DATABASE_URL="postgres:///postgres?host=$work&sslmode=disable"
export USECLOUD_TEST_POSTGRES_BIN="$bin"
# Only the checkout's Files binary, using disposable roots and Unix sockets.
unset USECLOUDOS_DISPOSABLE_CORE_RELATIONSHIP USECLOUD_TEST_FILES_SERVICE
go build -o "$work/files-service" ./apps/files/backend/cmd/files-service
export USECLOUD_TEST_FILES_SERVICE="$work/files-service"
go test -race -count=1 -json ./core/backend/... | python3 -I scripts/ci/contracts.py go
go vet ./core/backend/...
