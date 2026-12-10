# Migração do banco da Tawper para o EasyPanel da empresa

Plano em rascunho. Nada foi executado.

## 1. Por que precisa ser o Supabase completo

Um Postgres simples não basta. O app usa:

| Recurso | Onde |
|---|---|
| Login por senha e Google (Auth) | `web/src/app/api/auth/`, `web/src/server/auth/team-admin.ts` |
| API REST e RPC (`supabase-js`) | `web/src/server/` |
| Arquivos (Storage): buckets `orcamentos` e `attachments` | `web/src/server/quotes.ts`, migration 0008 |
| Conexão direta ao Postgres (`DATABASE_URL`) | vários arquivos em `web/src/server/` |
| Extensões `pgcrypto`, `citext`, `pg_trgm`, `btree_gist`, `vector` | migrations |
| Schema `app` exposto na API | `supabase/config.toml` |

Realtime está desligado no `config.toml` e não achei uso no código. Não há Edge Functions no repositório (conferir no painel).

## 2. O que precisamos ter em mãos

- Acesso ao projeto Supabase atual (o README cita o ref `duimdczybtjzogxlkeud`; confirmar no painel) e a senha do banco.
- Acesso de administrador ao EasyPanel da empresa. VPS com no mínimo 4 GB de RAM, 2 CPUs e 40 GB de SSD, além do que ela já roda.
- Um domínio para a API (ex.: `api.dominio-da-empresa`), com HTTPS.
- Credenciais OAuth do Google e dados de SMTP, se usados.
- Docker e Supabase CLI na máquina que fará o dump.

## 3. Etapas

### 3.1 Inventário no banco atual (só leitura, SQL Editor)

```sql
show server_version;
select extname, extversion from pg_extension order by 1;
select pg_size_pretty(pg_database_size(current_database()));
select bucket_id, count(*), pg_size_pretty(sum((metadata->>'size')::bigint)) from storage.objects group by 1;
select count(*) from auth.users;
select relname, n_live_tup from pg_stat_user_tables where schemaname = 'public' order by 2 desc;
```

#### Inventário feito (só leitura)

- Origem em Postgres 17; extensões `pgcrypto`, `uuid-ossp`, `vector`, `citext`, `pg_trgm`, `btree_gist`, `supabase_vault`.
- Os registros em `supabase_migrations.schema_migrations` não batem com os arquivos do repositório. Migrar por **dump** e **não rodar `npm run db:push`** no destino sem acertar esse histórico.

### 3.2 Subir o Supabase no EasyPanel

**Não usar o botão de template:** ele instala Postgres 15 e senhas padrão. A origem é 17.

1. Os arquivos de instalação estão em `infra/supabase/` (branch `infra/supabase-selfhost`), copiados de `easypanel-io/compose@18-05-2026` com a imagem do Postgres 17 (`17.6.1.084`, a do override que acompanha essa versão).
2. Gerar as variáveis: `node supabase/gerar-env-selfhost.mjs https://api.dominio-da-empresa`.
3. No EasyPanel, serviço **Compose** (fonte Git): este repositório, branch `infra/supabase-selfhost`, caminho `/infra/supabase`, arquivo `docker-compose.yml`.
- **Antes de colocar dados reais:** o banco e os arquivos ficam em `./volumes/db/data` e `./volumes/storage`, dentro da pasta do serviço. Criar um registro de teste, fazer um novo deploy e confirmar que ele continua lá.
4. Colar as variáveis na aba de ambiente **antes do primeiro deploy** (a senha do banco é fixada na criação).
5. Domínio com HTTPS apontando para o serviço `kong`, porta `8000`.
6. Não expor a porta 5432 na internet.

### 3.3 Ensaio (sem parar o sistema)

```powershell
supabase db dump --db-url "CONEXAO_ORIGEM" -f roles.sql --role-only
```

```powershell
supabase db dump --db-url "CONEXAO_ORIGEM" -f schema.sql
```

```powershell
supabase db dump --db-url "CONEXAO_ORIGEM" -f data.sql --use-copy --data-only
```

Usar o pooler em modo sessão (porta 5432). Restaurar no destino, vazio:

```powershell
psql --single-transaction --variable ON_ERROR_STOP=1 --file roles.sql --file schema.sql --command "SET session_replication_role = replica" --file data.sql --dbname "CONEXAO_DESTINO"
```

Conferir depois:

- contagem de linhas por tabela igual à origem;
- políticas RLS, funções e grants nos schemas `public` e `app`;
- gatilho `on_auth_user_created` em `auth.users` (o dump de schema pode não trazê-lo);
- políticas em `storage.objects` (mesma ressalva);
- tabela `supabase_migrations.schema_migrations` (pode não vir; sem ela, `npm run db:push` tentaria reaplicar tudo).

Os arquivos de dump têm dados de clientes e hashes de senha: não colocar no Git e apagar após a migração.

### 3.4 Arquivos do Storage

O dump leva só os registros, não os arquivos. Copiar os objetos de cada bucket com um script (baixar da origem e enviar ao destino com as chaves de serviço) e comparar a contagem.

### 3.5 Virada (janela combinada, fora do expediente)

1. Avisar a equipe e parar o app (inclui webhook do WhatsApp e agente).
2. Refazer dump, restauração e cópia dos arquivos com o destino limpo.
3. Trocar no app: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (build args, exigem rebuild), `SUPABASE_SERVICE_ROLE_KEY` e `DATABASE_URL`.
4. Atualizar o redirect do Google OAuth para o novo domínio.
5. Rebuild, testar login (senha e Google), empresas, funil, orçamento em PDF, conversas do WhatsApp e agente.

Todos terão de entrar de novo. Mensagens recebidas com o app parado podem se perder; confirmar se a Stevo reenvia.

### 3.6 Volta atrás

Manter o Supabase atual intacto por pelo menos 2 semanas. Voltar é restaurar as quatro variáveis e fazer rebuild; o que foi gravado no servidor novo depois da virada teria de ser levado à mão.

### 3.7 Antes de considerar pronto

Backup diário automático (banco e arquivos) com cópia **fora** da VPS, e um teste de restauração. No Supabase Cloud isso é responsabilidade deles; no EasyPanel passa a ser da empresa.

## 4. Ressalvas

- **Decisão anterior em contrário:** o ADR-001 (aprovado por Phedro Borges em 10/10/2026) escolheu Supabase Cloud e descartou o Supabase auto-hospedado na VPS, pelo consumo (cerca de dez containers, 2 a 4 GB de RAM) e por backup, atualização e restauração ficarem por conta própria. Antes de executar, registrar a solicitação de mudança (seção 18 do plano) e substituir o ADR.
- O ADR-001 cita uma VPS KVM 2 (2 vCPU, 8 GB) compartilhada com outros projetos. Confirmar se o EasyPanel de destino é essa ou outra.
- Se a restauração falhar em `SET transaction_timeout` ou em `COPY` de tabelas internas ausentes no destino, é diferença de versão; o guia "Restore from platform" lista o ajuste.
- `docs/easypanel-teste.md` precisará ser atualizado.

Fontes: [Restore from platform](https://supabase.com/docs/guides/self-hosting/restore-from-platform), [Self-hosting com Docker](https://supabase.com/docs/guides/self-hosting/docker), [Template do EasyPanel](https://easypanel.io/docs/templates/supabase).
