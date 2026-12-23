# SM-2026-12-22-003 — Etapa 3.2 (Trilha 3): Alinhamento de RLS, `withActorTx` e correção de brechas IDOR/cache

```text
ID: SM-2026-12-22-003
Data: 22/12/2026
Solicitante: Phedro Borges
Problema observado: A auditoria de segurança da Etapa 3.2 (ADR-002 / Gate G3) identificou quatro lacunas concretas:
  1. `app.is_admin()` e `app.is_manager()` em `0008_rls.sql` não consideram `memberships.is_admin` (migration `0027`), o que bloquearia usuários `vendedor + is_admin = true` (como Murilo) ao ativar RLS.
  2. `app.can_see_company()` e `app.can_edit_company()` não refletiam o vínculo de carteira por `sales_route_companies` (migration `0031`) nem por `opportunities.owner_id`, divergindo de `crm-scope.ts` e `company-access.ts`.
  3. `/api/whatsapp/ia-sessions` retornava `cachedResponseData` no `GET` antes de verificar `withSession` (violação do princípio 15 do plano) e permitia `vendedor`/`representante` ler sessões de toda a equipe e executar ações de gestão no `POST` (`authorize_caller`, `delete_rule`, `save_rule`).
  4. `/api/whatsapp/live` não filtrava no servidor conversas atribuídas a outros atendentes quando um vendedor informava `?selected=` ou `?peers=` (IDOR em conversas, contrariando ADR-003 item 7).
Decisão anterior afetada: PLANO_IMPLEMENTACAO.md — Fase 1 segue `EM ANDAMENTO`; esta SM autoriza a entrega aditiva da Etapa 3.2 da Trilha 3 (F3/F4) sem fechar retroativamente os gates G1–G3.
Fases e dados afetados: F3/F4 (RLS, autorização e segurança). Migration aditiva `20261222200000_0036_rls_alinhamento_is_admin_e_rotas.sql` atualiza apenas funções `app.*`, policies de `companies` e trigger de proteção de `owner_id`. Nenhum dado existente é modificado.
Alternativas avaliadas:
  1. Ativar RLS no app imediatamente sem feature flag (descartada: se o código subir antes de a migration 0036 rodar no Supabase, usuários com `is_admin = true` e `role = 'vendedor'` ficariam bloqueados).
  2. Alinhar primeiro o SQL na migration 0036, criar `withActorTx` com ativação segura por `TAWPER_ENFORCE_DB_RLS=true` (zero downtime), corrigir imediatamente as brechas de IDOR/cache nas rotas API e cobrir tudo com testes automatizados RLS + IDOR (opção escolhida).
Opção escolhida: Opção 2.
Plano de migration/backfill: Migration `0036` puramente aditiva (sem backfill). Após aplicar `0036` no Supabase, habilitar `TAWPER_ENFORCE_DB_RLS=true` no EasyPanel para ligar a RLS como 2ª linha de defesa nas transações `withActorTx`.
Plano de teste:
  - Unitário/IDOR (`web/src/server/security/api-idor.test.ts`): `ia-sessions` (cache não burla auth; vendedor recebe 403 em GET/POST), `live-scope` (isolamento por atendente/fila), `crm-scope` e `company-access`.
  - PostgreSQL real (`web/src/server/security/rls-matrix.test.ts`, integrado ao `test-crm-postgres.sh`): matriz allow/deny para `anon`, `admin`, `vendedor+is_admin`, `gestor`, `vendedor A` e `vendedor B`, incluindo bloqueio de troca indevida de `owner_id` e isolamento de `seller_budgets`.
Plano de rollback: Desligar `TAWPER_ENFORCE_DB_RLS` (volta instantânea sem redeploy) e/ou reverter o commit. A migration `0036` é retrocompatível.
Aprovador: Phedro Borges (autorizado em 22/12/2026).
```
