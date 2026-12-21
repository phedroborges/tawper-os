import "server-only";

import postgres from "postgres";
import { TAWPER_ORG_ID } from "@/lib/supabase/admin";
import type { Notification } from "@/lib/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPO_FROM_DB: Record<string, Notification["tipo"]> = { nudge: "cobranca", alert: "alerta", ai: "ia", system: "sistema" };

function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL ausente: não dá para gravar a cobrança.");
  return postgres(url, { max: 1, ssl: "require" });
}

/**
 * Cobrança do gestor: grava o comentário no histórico do cliente e a notificação do vendedor
 * na mesma transação, com o gestor como autor (antes ficava só na tela de quem cobrou).
 */
export async function sendNudge(actorId: string, input: { commandId?: unknown; companyId?: unknown; toUserId?: unknown; texto?: unknown }) {
  const texto = typeof input.texto === "string" ? input.texto.trim() : "";
  if (!texto) throw new Error("Escreva a cobrança antes de enviar.");
  if (texto.length > 2000) throw new Error("A cobrança passou de 2.000 caracteres. Resuma o texto.");
  if (typeof input.companyId !== "string" || !UUID.test(input.companyId)) throw new Error("Empresa inválida.");
  if (typeof input.toUserId !== "string" || !UUID.test(input.toUserId)) throw new Error("Vendedor inválido.");
  const commandId = input.commandId;
  if (typeof commandId !== "string" || !UUID.test(commandId)) throw new Error("Atualize a tela antes de enviar.");
  const companyId = input.companyId;
  const toUserId = input.toUserId;
  const sql = db();
  try {
    return await sql.begin(async (tx) => {
      await tx`select app.crm_begin(${actorId}::uuid, 'user')`;
      await tx`select pg_advisory_xact_lock(hashtextextended(${commandId}::text, 0))`;
      const [manager] = await tx`select 1 from public.memberships
        where organization_id = ${TAWPER_ORG_ID} and profile_id = ${actorId} and is_active
        and (is_admin or role::text in ('admin','gestor')) for share`;
      if (!manager) throw new Error("A cobrança exige um gestor ativo.");
      const [previous] = await tx`select i.author_id, i.company_id, i.content, n.recipient_id
        from public.interactions i left join public.notifications n
        on n.organization_id=i.organization_id and n.source_id=i.id and n.source_kind='cobranca'
        where i.organization_id=${TAWPER_ORG_ID} and i.id=${commandId}`;
      if (previous) {
        if (previous.author_id !== actorId || previous.company_id !== companyId || previous.content !== texto || previous.recipient_id !== toUserId)
          throw new Error("Essa cobrança já foi processada com outros dados.");
        return commandId;
      }
      const [company] = await tx`select trade_name as name, owner_id, status from public.companies
        where organization_id = ${TAWPER_ORG_ID} and id = ${companyId} for update`;
      if (!company || !["active","standby"].includes(company.status)) throw new Error("A empresa está fora da carteira ativa.");
      if (company.owner_id !== toUserId) throw new Error("O responsável mudou. Atualize a ficha antes de cobrar.");
      const [member] = await tx`select 1 from public.memberships m join public.profiles p on p.id=m.profile_id
        where m.organization_id = ${TAWPER_ORG_ID} and m.profile_id = ${toUserId} and m.is_active and p.is_active for share`;
      if (!member) throw new Error("Esse vendedor está desativado ou não faz parte da equipe.");
      const [from] = await tx<{ name: string | null }[]>`
        select coalesce(nullif(short_name, ''), full_name) as name from public.profiles where id = ${actorId}`;
      const [it] = await tx<{ id: string }[]>`
        insert into public.interactions (id, organization_id, company_id, channel, kind, author_id, actor_type, title, content)
        values (${commandId}, ${TAWPER_ORG_ID}, ${companyId}, 'note', 'nudge', ${actorId}, 'user', 'Comentário do gestor', ${texto})
        returning id`;
      await tx`
        insert into public.notifications (organization_id, recipient_id, type, title, body, link, company_id, from_profile_id, source_kind, source_id)
        values (${TAWPER_ORG_ID}, ${toUserId}, 'nudge', ${`${from?.name ?? "Gestor"} comentou em ${company.name}`}, ${texto},
                ${`/empresas/${companyId}`}, ${companyId}, ${actorId}, 'cobranca', ${it.id})`;
      return it.id;
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** As 30 notificações mais recentes de quem está logado (o sino lê daqui, não da memória da tela). */
export async function readNotifications(userId: string, before?: string): Promise<Notification[]> {
  if (!UUID.test(userId) || (before && !UUID.test(before))) throw new Error("Página de notificações inválida.");
  const sql = db();
  try {
    const rows = await sql<{ id: string; created_at: Date; title: string; body: string | null; link: string | null; is_read: boolean; type: string; from_profile_id: string | null }[]>`
      select id, created_at, title, body, link, is_read, type::text as type, from_profile_id
        from public.notifications
       where organization_id = ${TAWPER_ORG_ID} and recipient_id = ${userId}
         and (${before ?? null}::uuid is null or (created_at,id) < (
           select created_at,id from public.notifications where organization_id=${TAWPER_ORG_ID}
             and recipient_id=${userId} and id=${before ?? null}::uuid
         ))
       order by created_at desc, id desc
       limit 30`;
    return rows.map((r) => ({
      id: r.id,
      userId,
      at: new Date(r.created_at).toISOString(),
      titulo: r.title,
      texto: r.body ?? "",
      link: r.link ?? undefined,
      lida: r.is_read,
      tipo: TIPO_FROM_DB[r.type] ?? "sistema",
      deId: r.from_profile_id ?? undefined,
    }));
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Somente o lote explicitamente exibido e confirmado pelo destinatário. */
export async function markNotificationsRead(userId: string, ids: unknown) {
  if (!UUID.test(userId) || !Array.isArray(ids) || !ids.length || ids.length > 30 || ids.some(id => typeof id !== "string" || !UUID.test(id)))
    throw new Error("Selecione as notificações que deseja marcar.");
  const sql = db();
  try {
    await sql`
      update public.notifications set is_read = true, read_at = now()
       where organization_id = ${TAWPER_ORG_ID} and recipient_id = ${userId} and not is_read and id in ${sql(ids)}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}
