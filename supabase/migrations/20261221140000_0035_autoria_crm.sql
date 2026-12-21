-- PostgREST faz SET LOCAL ROLE. A trigger de auditoria usa SECURITY DEFINER,
-- portanto current_user dentro dela seria o dono da função, não o papel de entrada.
create or replace function app.actor_uid()
returns uuid language sql stable set search_path = '' as $$
  select coalesce(
    auth.uid(),
    app.try_uuid(nullif(current_setting('app.actor_id', true), '')),
    case when current_setting('role', true) = 'service_role' then
      app.try_uuid(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-tawper-actor')
    end
  )
$$;
