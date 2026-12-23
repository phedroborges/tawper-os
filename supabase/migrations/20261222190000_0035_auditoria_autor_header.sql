-- =============================================================================
-- Tawper OS — 0035 — Autoria real na auditoria para gravações via supabase-js
-- Referências: SM-2026-12-22-002, SM-2026-12-20-002 (Fase 2 item 1), ADR-002.
--
-- Objetivo:
--   Permitir que gravações feitas pelo servidor Node via PostgREST (`service_role`)
--   informem quem executou a ação pelo cabeçalho HTTP `x-tawper-actor` (e opcionalmente
--   `x-tawper-actor-type`), eliminando registros "Sistema" indevidos em `audit_events`.
--
-- Segurança:
--   • Os cabeçalhos só são lidos quando o papel da sessão é `service_role`.
--     Clientes `anon` ou `authenticated` nunca conseguem falsificar `x-tawper-actor`.
--   • Precedência preservada: `auth.uid()` > `app.crm_begin` (`app.actor_id`) > cabeçalho.
--   • `app.tg_audit_row()` já valida se o UUID existe em `public.profiles`.
-- =============================================================================

create or replace function app.request_header(p_name text)
returns text language plpgsql stable as $$
declare
  v_raw text := nullif(current_setting('request.headers', true), '');
begin
  if v_raw is null then
    return null;
  end if;
  return nullif((v_raw::jsonb) ->> lower(p_name), '');
exception when others then
  return null;
end $$;

create or replace function app.actor_uid()
returns uuid language sql stable as $$
  select coalesce(
    auth.uid(),
    app.try_uuid(nullif(current_setting('app.actor_id', true), '')),
    case
      when current_user = 'service_role' or current_setting('role', true) = 'service_role'
      then app.try_uuid(app.request_header('x-tawper-actor'))
      else null
    end
  )
$$;

create or replace function app.current_actor_type()
returns public.actor_type language sql stable as $$
  select coalesce(
    nullif(current_setting('app.actor_type', true), '')::public.actor_type,
    case
      when (current_user = 'service_role' or current_setting('role', true) = 'service_role')
       and app.request_header('x-tawper-actor-type') in ('user', 'ai', 'integration', 'automation', 'system')
      then app.request_header('x-tawper-actor-type')::public.actor_type
      else null
    end,
    case when app.actor_uid() is null then 'system'::public.actor_type else 'user'::public.actor_type end
  )
$$;
