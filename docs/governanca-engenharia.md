# Governança de Engenharia — Tawper OS (Fase 1 / Gate G1)

Documento operacional de referência para desenvolvimento, revisão, publicação, segurança e recuperação de desastres do Tawper OS.

## 1. Estratégia de branches, revisão e releases

- **`main` é a branch de produção:** todo merge em `main` aciona o deploy automático no EasyPanel (webhook GitHub → `Dockerfile` em Node 22).
- **Branches de trabalho:**
  - `feat/<escopo>` — novas funcionalidades;
  - `fix/<escopo>` — correções de bug;
  - `refactor/<escopo>` — refatoração estrutural pura (sem mudar comportamento);
  - `chore/<escopo>` — manutenção, documentação e governança.
- **Regras antes do merge em `main`:**
  1. `cd web && npm run typecheck && npm test && npm run lint` com **0 erros**.
  2. Toda mudança que altere decisão aprovada ou antecipe fase futura exige registro em `docs/changes/SM-AAAA-MM-DD-NNN-*.md` e atualização da seção 19 do `PLANO_IMPLEMENTACAO.md`.
  3. Migrations em `supabase/migrations/` devem ser **sempre aditivas e idempotentes** (`if not exists`, `create or replace`), nunca alterando uma migration já aplicada em produção.
  4. Mudanças que exigem nova migration devem ser retrocompatíveis com o banco anterior até a execução de `npm run db:push` (ou feature flag explícita, ex.: `TAWPER_ENFORCE_DB_RLS=true`).

## 2. Ambientes e variáveis sensíveis

| Ambiente | Origem | Banco | Observações |
|---|---|---|---|
| **Local** | Máquina do desenvolvedor (`npm run dev`, porta `4100`) | `.env` local (nunca versionado) | `NEXT_PUBLIC_TAWPER_USE_SUPABASE=true` opcional; modo demo para UI offline |
| **Homologação** | Branch/PR ou instância dedicada no EasyPanel | Projeto Supabase separado (ou PostgreSQL efêmero via `web/scripts/test-crm-postgres.sh`) | Obrigatório validar migrations novas antes de produção |
| **Produção** | Branch `main` (EasyPanel) | Supabase Cloud (pooler IPv4 em `DATABASE_URL`) | Deploy automático; flags de automação externa desligadas por padrão |

### Auditoria de segredos
- `.env` e `.env.local` permanecem no `.gitignore` e são bloqueados no CI (`.github/workflows/ci.yml`).
- Chaves privadas (`SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `TAWPER_SESSION_SECRET`, `OPENAI_API_KEY`, `STEVO_API_KEY`) **nunca** recebem prefixo `NEXT_PUBLIC_` e só podem ser lidas em módulos protegidos por `import "server-only"`.
- Logs estruturados (`web/src/server/observability/logger.ts`) redigem automaticamente chaves sensíveis (`password`, `token`, `secret`, `authorization`, `cookie`, `service_role`, `database_url`).

## 3. Backup, restauração e retenção

- **RTO / RPO aprovados (`SM-2026-12-22-001`):** RTO ≤ **4 h**, RPO ≤ **24 h** (backup diário gerenciado pelo Supabase Cloud).
- **Retenção (`docs/lgpd-politica-inicial.md`):** 5 anos para cadastros comerciais/vendas/auditoria; 2 anos para conversas/anexos WhatsApp; 90 dias para payloads brutos técnicos.
- **Procedimento de validação/restauração em banco descartável:**
  1. Subir um banco PostgreSQL limpo (local ou projeto Supabase descartável).
  2. Aplicar toda a sequência versionada desde o zero: `DATABASE_URL=<alvo> npm --prefix web run db:push`.
  3. Validar funções, triggers, comandos e RLS com `bash web/scripts/test-crm-postgres.sh`.
  4. Para restauração de backup lógico (`pg_dump`/`pg_restore`), restaurar em banco descartável primeiro, conferir contagem de `companies`, `opportunities`, `sales` e `audit_events` e somente depois apontar a aplicação.

## 4. Convenção de módulos e fronteiras server/client

- `web/src/app/(app)/**` — telas autenticadas; componentes grandes (> 500 linhas) devem ser fatiados em pastas privadas `_components/`.
- `web/src/app/api/**` — Route Handlers; sempre validam sessão (`withSession`), escopo/papel, propagam autoria com `withAuditActor` e retornam `Cache-Control: private, no-store` em dados sensíveis.
- `web/src/server/**` — código exclusivamente de servidor (`import "server-only"` obrigatório em módulos que tocam banco, segredos ou integrações externas).
- `web/src/server/observability/logger.ts` — logs estruturados em JSON com `x-request-id` propagado pelo `web/src/middleware.ts`.
- `web/src/lib/**` — tipos, regras puras compartilhadas e utilitários sem acesso direto a segredos. `web/src/lib/supabase/admin.ts` é blindado com `import "server-only"`.
