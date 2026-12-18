-- 0029 — Cliente arquivado: sai da operação ativa, fica guardado e pode ser restaurado.
-- Não mexe em negócios nem atividades: ao restaurar, o cliente volta exatamente como estava.

alter table public.companies
  add column if not exists archived_from_status public.company_status;

comment on column public.companies.archived_from_status is
  'Status que a empresa tinha antes de ser arquivada; usado para restaurar.';

create or replace function public.crm_archive_company(p_company uuid, p_reason text, p_actor uuid)
returns uuid language plpgsql as $$
declare
  c public.companies%rowtype;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  perform app.crm_begin(p_actor, 'user');
  select * into c from public.companies where id = p_company for update;
  if not found then raise exception 'Empresa não encontrada.' using errcode = 'P0001'; end if;
  if c.status = 'archived' then raise exception 'Este cliente já está arquivado.' using errcode = 'P0001'; end if;
  if c.status = 'merged' then raise exception 'Cadastro unido a outro não pode ser arquivado.' using errcode = 'P0001'; end if;
  if length(v_reason) < 3 then raise exception 'Informe o motivo do arquivamento.' using errcode = 'P0001'; end if;

  update public.companies
     set status = 'archived', archived_reason = v_reason, archived_at = now(), archived_from_status = c.status
   where id = c.id;

  perform app.crm_interaction(c.organization_id, c.id, null, 'system', 'note', p_actor,
    'Cliente arquivado', 'Motivo: ' || v_reason);
  return c.id;
end $$;

create or replace function public.crm_restore_company(p_company uuid, p_actor uuid)
returns uuid language plpgsql as $$
declare
  c public.companies%rowtype;
  v_back public.company_status;
begin
  perform app.crm_begin(p_actor, 'user');
  select * into c from public.companies where id = p_company for update;
  if not found then raise exception 'Empresa não encontrada.' using errcode = 'P0001'; end if;
  if c.status <> 'archived' then raise exception 'Este cliente não está arquivado.' using errcode = 'P0001'; end if;

  v_back := coalesce(c.archived_from_status, 'active');
  if v_back in ('archived', 'merged') then v_back := 'active'; end if;

  update public.companies
     set status = v_back, archived_reason = null, archived_at = null, archived_from_status = null
   where id = c.id;

  perform app.crm_interaction(c.organization_id, c.id, null, 'system', 'note', p_actor,
    'Cliente restaurado do arquivo', 'Voltou para o status anterior.');
  return c.id;
end $$;
