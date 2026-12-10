-- Iguala as permissões do banco restaurado às do banco de origem.
-- A imagem do Supabase auto-hospedado concede privilégios extras (inclusive
-- ao papel anon) a todo objeto criado na restauração.
-- Rodar depois de copiar-dados.sh:
--   psql -U supabase_admin -h localhost -d postgres -v ON_ERROR_STOP=1 -1 -f permissoes.sql

do $$
declare s text; r record;
begin
  foreach s in array array['public','app','backup_pre_demo','supabase_migrations'] loop
    for r in
      select c.oid::regclass::text as nome, c.relkind
      from pg_class c
      where c.relnamespace = to_regnamespace(s) and c.relkind in ('r','v','m','S','p','f')
        and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
    loop
      execute format('revoke all on %s %s from public, anon, authenticated, service_role',
        case when r.relkind = 'S' then 'sequence' else 'table' end, r.nome);
      if s = 'public' then
        execute format('grant all on %s %s to authenticated, service_role',
          case when r.relkind = 'S' then 'sequence' else 'table' end, r.nome);
      end if;
    end loop;
  end loop;

  for r in
    select p.oid::regprocedure::text as nome, p.proname,
           p.pronamespace::regnamespace::text as esquema
    from pg_proc p
    where p.pronamespace::regnamespace::text in ('public','app')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on routine %s from public, anon, authenticated, service_role', r.nome);
    if r.esquema = 'app' and r.proname not in
       ('claim_ai_outbox','claim_whatsapp_agent_outbox','enqueue_whatsapp_agent_message','finish_ai_outbox') then
      execute format('grant execute on routine %s to public', r.nome);
      if r.proname not in ('policy_org_config','policy_scoped') then
        execute format('grant execute on routine %s to authenticated', r.nome);
      end if;
    end if;
    if r.esquema = 'public' and r.proname = 'search_ai_knowledge' then
      execute format('grant execute on routine %s to authenticated', r.nome);
    end if;
    if r.proname not in ('policy_org_config','policy_scoped') then
      execute format('grant execute on routine %s to service_role', r.nome);
    end if;
  end loop;
end $$;

-- Exceções para usuários logados
revoke insert, update, delete on
  public.ai_agent_runs, public.ai_agent_sessions, public.ai_agent_steps,
  public.ai_channel_messages, public.ai_knowledge_chunks, public.ai_knowledge_documents,
  public.ai_memories, public.inbound_events, public.job_attempts,
  public.opportunity_stage_history, public.outbox_events
  from authenticated;
revoke update, delete on public.audit_events from authenticated;
revoke all on public.visit_confirmations from authenticated;
grant select on public.visit_confirmations to authenticated;
revoke all on public.visit_communication_jobs from authenticated;

-- Esquemas
revoke all on schema app, backup_pre_demo, supabase_migrations from public, anon, authenticated, service_role;
grant usage on schema app to authenticated, service_role;

-- Tabelas criadas no futuro não ficam abertas ao anon
alter default privileges for role postgres in schema public revoke all on tables from anon;

-- Conferência (esperado: ee7a73e26fc19381974ddca9abe122b5 1060)
with s(n) as (values ('public'),('app'),('backup_pre_demo'),('supabase_migrations')),
l as (
 select concat_ws(' ', 'rel', c.oid::regclass::text, a.grantee::regrole::text, a.privilege_type) x
 from pg_class c, lateral aclexplode(coalesce(c.relacl, acldefault(case when c.relkind='S' then 's'::"char" else 'r'::"char" end, c.relowner))) a
 where c.relnamespace::regnamespace::text in (select n from s) and c.relkind in ('r','v','m','S','p','f')
   and a.grantee::regrole::text in ('-','anon','authenticated','service_role')
 union all
 select concat_ws(' ', 'fn', p.pronamespace::regnamespace::text, p.proname, pg_get_function_identity_arguments(p.oid), a.grantee::regrole::text)
 from pg_proc p, lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
 where p.pronamespace::regnamespace::text in (select n from s)
   and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
   and a.grantee::regrole::text in ('-','anon','authenticated','service_role')
)
select 'impressao ' || md5(string_agg(x, ';' order by x collate "C")) || ' ' || count(*) from l;
