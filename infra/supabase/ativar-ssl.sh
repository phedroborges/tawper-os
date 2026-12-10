#!/usr/bin/env bash
# Liga o SSL no Postgres com certificado próprio (o app exige ssl="require").
# Rodar uma vez dentro do contêiner "db". O certificado fica junto dos dados.
set -euo pipefail

sql() { PGPASSWORD="${POSTGRES_PASSWORD:?Rode dentro do contêiner db}" psql -X -At -v ON_ERROR_STOP=1 -h localhost -U supabase_admin -d postgres -c "$1"; }

# A imagem do Supabase traz o openssl fora do PATH
command -v openssl >/dev/null || PATH="$PATH:$(dirname "$(ls /nix/store/*-openssl-*-bin/bin/openssl | head -n1)")"

D="$(sql 'show data_directory')"
openssl req -new -x509 -days 3650 -nodes -subj /CN=tawper-db \
  -keyout "$D/server.key" -out "$D/server.crt" 2>/dev/null
chown postgres:postgres "$D/server.key" "$D/server.crt"
chmod 600 "$D/server.key"

sql "alter system set ssl_cert_file = '$D/server.crt'"
sql "alter system set ssl_key_file = '$D/server.key'"
sql "alter system set ssl = on"
sql "select pg_reload_conf()" >/dev/null
sleep 2
echo "ssl=$(sql 'show ssl')"
PGPASSWORD="$POSTGRES_PASSWORD" psql -X -At "host=localhost port=5432 user=postgres dbname=postgres sslmode=require" \
  -c "select 'conexao_com_ssl=' || ssl from pg_stat_ssl where pid = pg_backend_pid()"
