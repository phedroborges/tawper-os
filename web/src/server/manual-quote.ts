import "server-only";
import postgres from "postgres";
import { TAWPER_ORG_ID as org } from "@/lib/supabase/admin";
import { validAmount } from "@/lib/money-input";

const uuid = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);

/** Uma versão manual com valor gera orçamento e item. Sem preço, registra só a comunicação. */
export async function recordManualQuote(actor: string, input: Record<string, unknown>) {
  const { commandId: id, companyId, dealId, valor, validade, condicao, observacoes } = input;
  const contact = input.contactId ?? null;
  if (!uuid(id) || !uuid(actor) || !uuid(companyId) || !uuid(dealId) || (contact !== null && !uuid(contact)))
    throw new Error("Reabra a proposta para confirmar a empresa, contato e oportunidade.");
  if (valor !== null && (!validAmount(valor) || valor <= 0)) throw new Error("Confira o valor da proposta.");
  if (typeof validade !== "number" || !Number.isSafeInteger(validade) || validade <= 0 ||
      typeof condicao !== "string" || typeof observacoes !== "string") throw new Error("Confira a validade e as condições.");
  const amount = valor === null ? "Sem valor informado" : valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const description = [amount, condicao, `Validade de ${validade} dias`, observacoes].filter(Boolean).join(" · ");
  if (!process.env.DATABASE_URL) throw new Error("Conexão transacional indisponível.");
  const sql = postgres(process.env.DATABASE_URL, { max: 1, ssl: "require" });
  try {
    return await sql.begin(async tx => {
      await tx`select app.crm_begin(${actor}::uuid, 'user')`;
      await tx`select pg_advisory_xact_lock(hashtextextended(${id}::text, 0))`;
      const [deal] = await tx`select o.id from public.opportunities o
        join public.companies c on c.id=o.company_id and c.organization_id=o.organization_id
        where o.organization_id=${org} and o.company_id=${companyId} and o.id=${dealId}
        and o.status='open' and c.status in ('active','standby') for update of o,c`;
      if (!deal) throw new Error("Atualize a oportunidade antes de registrar.");
      const [prev] = await tx`select author_id, company_id, opportunity_id, contact_id, content, kind
        from public.interactions where organization_id=${org} and id=${id}`;
      if (prev) {
        if (prev.kind !== "quote" || prev.author_id !== actor || prev.company_id !== companyId || prev.opportunity_id !== dealId ||
            prev.contact_id !== contact || prev.content !== description) throw new Error("Esta versão já foi registrada com outros dados.");
        return { repeated: true, quoteId: valor === null ? null : id };
      }
      if (valor !== null) {
        await tx`insert into public.quotes(id,organization_id,company_id,opportunity_id,number,status,
            payment_terms,validity_days,notes,author_id,sent_at,expected_decision_at,sent_via,sent_to_contact_id,sent_by)
          values (${id},${org},${companyId},${dealId},'','sent',${condicao},${validade},${observacoes},${actor},
            now(), now() + interval '5 days','manual',${contact},${actor})`;
        await tx`insert into public.quote_items(organization_id,quote_id,sku,description,unit,quantity,unit_price,position,mode)
          values (${org},${id},'MANUAL','Proposta manual sem PDF do ERP','un',1,${valor},0,'sale')`;
        await tx`update public.opportunities set estimated_value=${valor} where organization_id=${org} and id=${dealId}`;
      }
      await tx`insert into public.interactions(id,organization_id,company_id,opportunity_id,contact_id,channel,kind,author_id,actor_type,title,content)
        values (${id},${org},${companyId},${dealId},${contact},'note','quote',${actor},'user','Proposta comercial enviada manualmente',${description})`;
      return { repeated: false, quoteId: valor === null ? null : id };
    });
  } finally { await sql.end({ timeout: 5 }); }
}
