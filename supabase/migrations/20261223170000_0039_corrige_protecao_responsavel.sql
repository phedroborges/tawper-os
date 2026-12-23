-- =============================================================================
-- Tawper OS — 0039 — Corrige a proteção de troca de responsável da 0036
-- Referências: SM-2026-12-23-004, SM-2026-12-22-003, migration 0036.
--
-- Problema: `app.tg_guard_company_owner_change()` nasceu `security definer`.
-- Dentro dela `current_user` é o dono da função, nunca `authenticated`; por isso
-- a condição jamais era verdadeira e o gatilho não barrava ninguém. Como a 0036
-- também trocou o `with check` de `companies_update`, um vendedor passava a
-- conseguir transferir o próprio cliente para outra pessoa pela API do Supabase.
--
-- Correção: a função roda com o papel de quem chama. `app.is_manager()` continua
-- `security definer`, então a consulta a `memberships` não depende da RLS.
-- Aplicar junto com a 0036, na mesma transação ou logo em seguida.
-- =============================================================================

alter function app.tg_guard_company_owner_change() security invoker;
