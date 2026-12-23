import "server-only";
import type postgres from "postgres";
import { TAWPER_ORG_ID as org } from "@/lib/supabase/admin";
import { dbRlsEnabled } from "@/server/db/actor-tx";
import { formatAudit, ENTITY_LABEL, FIELD_LABEL } from "./audit-labels";

const origins = ["usuario", "ia", "integracao", "automacao"];
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const day = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s).toISOString().slice(0,10) === s;
const pageSize = 50;

export function auditFilters(params: URLSearchParams) {
  const get = (key: string) => params.get(key)?.trim() || "";
  const origem = get("origem"), autor = get("autor"), empresa = get("empresa"), entidade = get("entidade");
  const de = get("de"), ate = get("ate"), q = get("q"), cursor = get("cursor");
  const [cut, at, id] = cursor.split("|");
  if ((origem && !origins.includes(origem)) || (autor && !["ia","sistema"].includes(autor) && !uuid.test(autor)) ||
      (empresa && !uuid.test(empresa)) || (de && !day(de)) || (ate && !day(ate)) || (de && ate && ate < de) ||
      q.length > 150 || entidade.length > 100 ||
      (cursor && (cursor.split("|").length !== 3 || !/^\d{1,19}$/.test(cut) || !/^\d{1,19}$/.test(id) ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(at) || !Number.isFinite(Date.parse(at))))) {
    throw new RangeError("Filtros inválidos.");
  }
  return { origem, autor, empresa, entidade, de, ate, q, cut: cut || null, at: at || null, id: id || null };
}

/** A data do cursor preserva microssegundos e os ids bigint viajam como texto. */
export async function auditQuery(sql: postgres.Sql, f: ReturnType<typeof auditFilters>, opts?: { actorId?: string; enforceRls?: boolean }) {
  return sql.begin("isolation level repeatable read read only", async tx => {
    await tx`set local statement_timeout = '8s'`;
    if (opts?.actorId && uuid.test(opts.actorId) && dbRlsEnabled(opts.enforceRls)) {
      await tx`select set_config('request.jwt.claim.sub', ${opts.actorId}, true)`;
      await tx`select set_config('request.jwt.claim.role', 'authenticated', true)`;
      await tx.unsafe("set local role authenticated");
    }
    const [result] = await tx`
      with cutoff as (
        select coalesce(${f.cut}::bigint, max(id), 0) as top_id from public.audit_events where organization_id=${org}
      ), base as (
        select a.id, a.occurred_at, a.actor_id, a.actor_type, a.entity_type, a.entity_id, a.company_id, a.field,
          a.old_value, a.new_value,
          coalesce(${JSON.stringify(ENTITY_LABEL)}::text::jsonb ->> a.entity_type, 'Outro registro') as entidade,
          case a.actor_type when 'user' then 'usuario' when 'ai' then 'ia' when 'integration' then 'integracao' else 'automacao' end as origem
        from public.audit_events a
        left join public.companies c on c.id = a.company_id and c.organization_id=a.organization_id
        where a.organization_id=${org} and a.id <= (select top_id from cutoff)
          ${f.empresa ? tx`and a.company_id=${f.empresa}::uuid` : tx``}
          ${f.autor ? tx`and coalesce(a.actor_id::text, case when a.actor_type='ai' then 'ia' else 'sistema' end)=${f.autor}` : tx``}
          ${f.de ? tx`and a.occurred_at >= (${f.de}::text::date::timestamp at time zone 'America/Sao_Paulo')` : tx``}
          ${f.ate ? tx`and a.occurred_at < ((${f.ate}::text::date+1)::timestamp at time zone 'America/Sao_Paulo')` : tx``}
          ${f.q ? tx`and strpos(translate(lower(concat_ws(' ', c.code, c.trade_name, a.field,
            ${JSON.stringify(FIELD_LABEL)}::text::jsonb ->> a.field,a.old_value,a.new_value)), 'áàãâéêíóôõúç','aaaaeeiooouc'),
            ${f.q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")}) > 0` : tx``}
      ), filtered as materialized (
        select * from base where (${f.origem} = '' or origem=${f.origem}) and (${f.entidade} = '' or entidade=${f.entidade})
      ), page as (
        select *, id::text as string_id, to_char(occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as stamp
        from filtered
        ${f.at ? tx`where (occurred_at,id) < (${f.at}::text::timestamptz,${f.id}::bigint)` : tx``}
        order by occurred_at desc, id desc limit ${pageSize + 1}
      )
      select top_id::text as cut,
        (select json_agg(p order by p.occurred_at desc,p.id desc) from page p) as items,
        (select json_object_agg(origem,n) from (select origem,count(*) n from filtered group by origem) g) as counts,
        (select array_agg(distinct entidade order by entidade) from filtered) as entities
      from cutoff`;
    const items: Record<string,string>[] = result.items ?? [];
    const rows = items.slice(0,pageSize).map(r => ({ ...r, id: r.string_id, occurred_at: r.stamp }));
    const last = items[pageSize - 1];
    const counts: Record<string, number> = result.counts ?? {};
    const stagesRows = await tx`select id, key from public.stages where organization_id=${org}`;
    const users = await tx<{id:string;name:string}[]>`select p.id,p.full_name as name from public.profiles p join public.memberships m
      on m.profile_id=p.id where m.organization_id=${org}`;
    return {
      rows: formatAudit(rows, { users, stagesRows }), counts, entities: result.entities ?? [],
      total: Object.values(counts).reduce((a,b) => a+b,0),
      next: items.length > pageSize ? [result.cut,last.stamp,last.string_id].join("|") : null,
    };
  });
}
