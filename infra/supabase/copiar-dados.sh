#!/usr/bin/env bash
# Copia o banco do Supabase Cloud para este servidor.
# Rodar DENTRO do contêiner "db" do Supabase novo.
#
# - A origem só é lida.
# - O destino precisa estar vazio; a gravação é uma única transação
#   (ou entra tudo, ou nada).
# - A senha do banco antigo é pedida na tela e não é gravada.
set -euo pipefail

REF="${REF:-duimdczybtjzogxlkeud}"
HOSTS="${SRC_HOST:-aws-0-us-east-1.pooler.supabase.com aws-1-us-east-1.pooler.supabase.com}"
SCHEMAS="public app backup_pre_demo supabase_migrations"
DESTINO_SENHA="${POSTGRES_PASSWORD:?Rode este script dentro do contêiner db}"

umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

read -rsp "Senha do banco ANTIGO (Supabase Cloud): " ORIGEM_SENHA; echo

origem()  { PGPASSWORD="$ORIGEM_SENHA"  PGSSLMODE=require "$@" -h "$HOST" -p 5432 -U "postgres.$REF" -d postgres; }
destino() { PGPASSWORD="$DESTINO_SENHA" "$@" -h localhost -p "${PGPORT:-5432}" -U supabase_admin -d postgres; }
sql_o()   { origem  psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
sql_d()   { destino psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }

HOST=""
for h in $HOSTS; do
  HOST="$h"
  if sql_o -c 'select 1' >/dev/null 2>"$TMP/erro"; then break; fi
  HOST=""
done
if [ -z "$HOST" ]; then
  echo "Não conectei no banco antigo:"; cat "$TMP/erro"; exit 1
fi
echo "Conectado na origem: $HOST"

ocupado=$(sql_d -c "select (select count(*) from pg_tables where schemaname in ('public','app')) + (select count(*) from auth.users)")
if [ "$ocupado" != "0" ]; then
  echo "O destino NÃO está vazio. Nada foi alterado."; exit 1
fi

TUDO="$TMP/restaurar.sql"
cat > "$TUDO" <<'SQL'
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists vector with schema extensions;
create extension if not exists citext with schema public;
create extension if not exists pg_trgm with schema public;
create extension if not exists btree_gist with schema public;
SQL

echo "Lendo usuários..."
colunas() { # $1 = função de consulta, $2 = tabela de auth
  "$1" -c "select column_name from information_schema.columns where table_schema='auth' and table_name='$2' and is_generated='NEVER'" | sort
}
for t in users identities; do
  colunas sql_o "$t" > "$TMP/o"
  colunas sql_d "$t" > "$TMP/d"
  fora=$(comm -23 "$TMP/o" "$TMP/d" | paste -sd, -)
  [ -z "$fora" ] || echo "  aviso: auth.$t tem colunas que o servidor novo não tem: $fora"
  cols=$(comm -12 "$TMP/o" "$TMP/d" | sed 's/.*/"&"/' | paste -sd, -)
  echo "copy auth.$t ($cols) from stdin;" >> "$TUDO"
  sql_o -c "copy (select $cols from auth.$t) to stdout" >> "$TUDO"
  printf '%s\n' '\.' >> "$TUDO"
done

echo "Lendo tabelas..."
args=()
for s in $SCHEMAS; do args+=(-n "$s"); done
origem pg_dump --no-publications --no-subscriptions "${args[@]}" \
  | sed -E 's/^CREATE SCHEMA ([a-z_]+);$/CREATE SCHEMA IF NOT EXISTS \1;/' >> "$TUDO"

cat >> "$TUDO" <<'SQL'
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_auth_user();

insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400)
on conflict (id) do nothing;

create policy attachments_select on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and app.is_member(app.try_uuid((storage.foldername(name))[1])));
create policy attachments_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and app.is_member(app.try_uuid((storage.foldername(name))[1])));
create policy attachments_update on storage.objects for update to authenticated
  using (bucket_id = 'attachments' and app.is_manager(app.try_uuid((storage.foldername(name))[1])));
create policy attachments_delete on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and app.is_manager(app.try_uuid((storage.foldername(name))[1])));
SQL

echo "Gravando no servidor novo..."
if ! destino psql -X -q -v ON_ERROR_STOP=1 --single-transaction -f "$TUDO" >/dev/null 2>"$TMP/erro"; then
  echo "FALHOU. Nada foi gravado. Erro:"; grep -m5 -E 'ERROR|FATAL|DETAIL' "$TMP/erro" || tail -n 5 "$TMP/erro"; exit 1
fi
sql_d -c "notify pgrst, 'reload schema'"

echo "Conferindo quantidade de linhas por tabela..."
CONTAGEM="select schemaname||'.'||tablename||' '||
  (xpath('/row/n/text()', query_to_xml(format('select count(*) n from %I.%I', schemaname, tablename), false, true, '')))[1]::text
from pg_tables
where schemaname in ('public','app','backup_pre_demo','supabase_migrations')
   or (schemaname='auth' and tablename in ('users','identities'))
order by 1"
sql_o -c "$CONTAGEM" | sort > "$TMP/o"
sql_d -c "$CONTAGEM" | sort > "$TMP/d"

echo
cat "$TMP/d"
echo
echo "Tabelas na origem: $(wc -l < "$TMP/o")   no destino: $(wc -l < "$TMP/d")"
if diff "$TMP/o" "$TMP/d" > "$TMP/dif"; then
  echo "OK: todas as tabelas conferem."
else
  echo "ATENÇÃO, diferenças (< origem, > destino):"; cat "$TMP/dif"; exit 1
fi
