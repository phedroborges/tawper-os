#!/bin/sh
# Executar com PostgreSQL local no PATH e as dependências de web instaladas.
set -eu
cd "$(dirname "$0")/.."
command -v initdb >/dev/null
command -v pg_ctl >/dev/null
test -x ./node_modules/.bin/vitest
dir=$(mktemp -d /tmp/tawper-qa.XXXXXXXX)
cleanup() {
  if [ -f "$dir/db/postmaster.pid" ]; then
    pg_ctl -D "$dir/db" -m fast -w stop || return 1
  fi
  case "$dir" in /tmp/tawper-qa.????????) rm -rf -- "$dir" ;; esac
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
unset PGHOST PGHOSTADDR PGSERVICE DATABASE_URL
initdb -D "$dir/db" -U qa --auth-local=trust --auth-host=reject --encoding=UTF8 --locale=C >/dev/null
pg_ctl -D "$dir/db" -l "$dir/server.log" -o "-c listen_addresses='' -k $dir -p 55538" -w start
TAWPER_QA_SOCKET="$dir" ./node_modules/.bin/vitest run \
  src/server/activity-command.test.ts src/server/stage-policy.test.ts \
  src/server/route-command.test.ts src/server/audit-query.test.ts \
  src/server/auth/audit-actor-sql.test.ts src/server/security/rls-matrix.test.ts
