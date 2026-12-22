# SM-2026-12-22-002 — Etapa 3.1 (Trilha 3): Autoria real na auditoria e blindagem do cliente administrativo

```text
ID: SM-2026-12-22-002
Data: 22/12/2026
Solicitante: Phedro Borges
Problema observado: Cerca de 55 pontos de gravação via supabase-js (rotas, cadastro, equipe, propostas, configurações, orçamentos RCA e importação de vendas) gravam `actor_id = null` / `"Sistema"` em `audit_events` porque `getSupabaseAdmin()` usa `service_role` sem propagar o identificador do usuário autenticado (pendência registrada na SM-2026-12-20-002 e ADR-002). Além disso, `web/src/lib/supabase/admin.ts` ainda não declarava `import "server-only"`.
Decisão anterior afetada: PLANO_IMPLEMENTACAO.md — Fase 1 está `EM ANDAMENTO`; esta SM autoriza a entrega aditiva da Etapa 3.1 da Trilha 3 (F3/F4) de forma controlada e sem alterar o estado dos gates G1–G4.
Fases e dados afetados: F3/F4 (autoria de auditoria e fronteira server-only). Migration aditiva `20261222190000_0035_auditoria_autor_header.sql` altera apenas funções `app.request_header`, `app.actor_uid` e `app.current_actor_type`; nenhuma tabela ou registro existente é modificado.
Alternativas avaliadas:
  1. Reescrever os 55 pontos para SQL direto em `postgres` de uma vez (descartada nesta etapa: alto risco de regressão em produção sem E2E completo).
  2. Propagar contexto de autor via `AsyncLocalStorage` (`withAuditActor`) + cabeçalho HTTP interno `x-tawper-actor` injetado apenas em chamadas PostgREST (`/rest/v1/`) do servidor e aceito no banco exclusivamente quando o papel ativo é `service_role` (opção escolhida: zero downtime, 100% compatível antes e depois da migration, impossível de falsificar por clientes `anon`/`authenticated`).
Opção escolhida: Opção 2 + `import "server-only"` em `web/src/lib/supabase/admin.ts` + cobertura nas rotas mutáveis autenticadas de `web/src/app/api/`.
Plano de migration/backfill: Migration aditiva `20261222190000_0035_auditoria_autor_header.sql` (sem backfill; aplica-se sem bloqueio). O código novo funciona mesmo antes de a migration rodar no banco (PostgREST ignora cabeçalhos extras até 0035 ser aplicada), e o código antigo continua funcionando depois de 0035.
Plano de teste: Testes unitários em `web/src/server/auth/actor-context.test.ts` (isolamento concorrente, filtro `/rest/v1/`, rejeição de IDs inválidos) + teste SQL em PostgreSQL efêmero (comprovando leitura sob `service_role`, recusa sob `authenticated`/`anon` e precedência de `app.crm_begin`).
Plano de rollback: Reverter o commit do app; a migration 0035 é compatível com a versão anterior (ou reverter `app.actor_uid`/`app.current_actor_type` para a definição de 0020).
Aprovador: Phedro Borges (autorizado em 22/12/2026).
```
