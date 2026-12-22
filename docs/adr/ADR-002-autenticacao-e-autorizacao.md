# ADR-002 — Estratégia de autenticação, sessão e autorização

**Data:** 22/12/2026  
**Estado:** Aprovada por Phedro Borges em 22/12/2026 (Gate G0; fixa o desenho atual e a convergência obrigatória da Trilha 3 / Gate G3)  
**Fases afetadas:** F0 (definição), F3 (implementação completa e testes), F4 (autoria transacional)

---

## Contexto

O Tawper OS possui quatro perfis operacionais (`admin`, `gestor`, `vendedor`, `representante`) e a permissão administrativa independente `memberships.is_admin` (migration `0027`). A matriz de acesso da seção 4 de `docs/adr/talper-especificacao-fluxos.md` determina:

- **Administrador e Gestor:** visualizam toda a carteira; ações administrativas (equipe, transferências, união, arquivamento, orçamento RCA, auditoria completa) ficam restritas a gestor/admin conforme a matriz.
- **Vendedor e Representante:** acessam somente a própria carteira, empresas de suas rotas e carteiras explicitamente concedidas em `wallet_grants`.

Durante a evolução antecipada da Revisão 1.0, o login real foi implementado sobre o **Supabase Auth**, mas a aplicação passou a usar um **cookie HTTP-only assinado por HMAC** (`tawper_session`) combinado com `getSupabaseAdmin()` (`service_role`) nas rotas de API — deixando a RLS já escrita em `supabase/migrations/20261007200700_0008_rls.sql` fora do caminho das requisições normais do app.

---

## Decisão

### 1. Estado atual documentado (Revisão 1.0 em produção)

1. **Provedor de identidade:** Supabase Auth (`email + password` em `web/src/app/api/auth/login/route.ts` e Google OAuth opcional em `web/src/app/api/auth/google/route.ts`, condicionado a `NEXT_PUBLIC_TAWPER_GOOGLE_LOGIN=true`).
2. **Vínculo obrigatório com `memberships`:** autenticar no Supabase Auth não concede acesso sozinho; o usuário precisa existir e estar ativo (`is_active = true`) na tabela `memberships` da organização.
3. **Sessão HTTP:** cookie `tawper_session` (`HttpOnly`, `SameSite=Lax`, `Secure` em produção, validade de 12 h) assinado via HMAC-SHA256 com `TAWPER_APP_SECRET` (`web/src/server/auth/session.ts`).
4. **Revogação e papel em tempo real:** toda rota autenticada usa `withSession()` (`web/src/server/auth/http.ts`), que consulta `activeMember(session.userId)` no servidor e sobrescreve `role`/`isAdmin` com o valor atual do banco. Desativar um usuário em Equipe bloqueia o acesso imediatamente, sem aguardar a expiração de 12 h.
5. **Troca de perfil (impersonação) desabilitada:** `POST /api/auth/switch` recusa qualquer troca de operador.
6. **Proteção de borda:** `web/src/middleware.ts` exige o cookie `tawper_session` em todas as páginas e rotas `/api/*` quando `NEXT_PUBLIC_TAWPER_USE_SUPABASE=true` (exceto rotas explicitamente públicas: `/entrar`, `/api/health`, `/api/auth/login|google|me`, webhooks com token próprio e rotas `/api/internal/*` com token próprio).
7. **Isolamento atual de carteira:** aplicado no servidor em `web/src/server/crm-scope.ts` (leitura do snapshot) e nos validadores de escrita (`web/src/server/company-access.ts`, `commands.ts`).

### 2. Lacunas conhecidas (impedem o fechamento do Gate G3)

1. **RLS contornada pelo servidor:** `getSupabaseAdmin()` (`service_role`) possui **73 chamadas em código de produção** de `web/src/` (103 ocorrências somando imports e testes), de modo que a RLS protege contra acesso `anon`/externo, mas **não** atua como segunda linha de defesa contra eventuais falhas de autorização nas rotas Node.js.
2. **Autoria incompleta na auditoria:** cerca de 55 gravações via `supabase-js` registram `"Sistema"` em `audit_events` porque não inicializam `app.crm_begin(p_actor, p_origin)`.
3. **Dois caminhos de escrita coexistindo:** comandos novos usam `postgres` direto com `app.crm_begin` (`ADR-007`, 11 pontos em produção), enquanto rotas anteriores usam `supabase-js` sem transação unificada.
4. **Recuperação de senha e convite:** precisam de validação ponta a ponta documentada antes do Gate G3.

### 3. Convergência obrigatória na Trilha 3 (critério para aprovar o Gate G3)

1. **Autoria 100% atribuída:** eliminar todos os registros `"Sistema"` em ações disparadas por usuários, convergindo mutações críticas para um helper transacional único `withActorTx(session, fn)` com `app.crm_begin(session.userId, 'user')` (e, como passo intermediário aditivo para chamadas ainda em `supabase-js`, cabeçalho autenticado `x-tawper-actor` lido por `app.actor_uid()` somente sob `service_role`).
2. **RLS ativa como segunda linha de defesa:** dentro de `withActorTx`, executar `SET LOCAL ROLE authenticated` e configurar `request.jwt.claim.sub = session.userId` e `request.jwt.claim.role = 'authenticated'` (ou migrar integralmente para `@supabase/ssr` com JWT por sessão). `service_role` fica restrito a webhooks, workers/agendadores e rotinas de login/bootstrap de sistema.
3. **Nenhuma decisão baseada em `user_metadata` editável:** papéis e permissões vêm exclusivamente de `public.memberships`.
4. **Provas obrigatórias do Gate G3:**
   - suíte automatizada RLS `allow/deny` (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) para `admin`, `gestor`, `vendedor`, `representante` e `anon` em todas as tabelas expostas;
   - testes negativos de IDOR/BOLA cobrindo as rotas de `web/src/app/api/` (tentativa de ler/alterar `companyId`, `dealId`, `activityId` ou `ownerId` de outra carteira);
   - auditoria de bundle confirmando ausência de segredos no cliente e cabeçalhos `Cache-Control: private, no-store` ou `private, no-cache` (com `Vary: Cookie`, nunca cache compartilhado) em respostas autenticadas.

---

## Alternativas avaliadas

- **Manter apenas `service_role` + filtro em TypeScript (`crm-scope.ts`):** descartada para o Gate G3, pois qualquer bug em uma nova rota de API pode vazar ou alterar dados de outra carteira sem barreira no banco.
- **Migrar imediatamente para `@supabase/ssr` antes de fechar F0/F1:** postergada para a Trilha 3 (onde será comparada diretamente com `SET LOCAL ROLE authenticated` dentro de `withActorTx`), evitando mexer em autenticação em produção sem CI e sem suíte de testes de regressão de segurança pronta.

---

## Consequências

- A Revisão 1.0 continua operando com autenticação real via Supabase Auth e revogação imediata pelo painel Equipe.
- O Gate G0 pode ser fechado com a estratégia de autenticação formalmente registrada.
- O Gate G3 permanece explicitamente aberto até a conclusão da Trilha 3 (RLS exercitada pelo app, autoria completa e suíte RLS/IDOR verde).
