import "server-only";

import { cadastroOf, hasRegistrationPhone, CADASTRO_TASK_TITLE } from "@/lib/cadastro";
import { toBusinessDay } from "@/lib/route-schedule";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";

/** Daqui a `dias` dias úteis, às 10h de Brasília (o servidor roda em UTC; Brasília é UTC−3, sem horário de verão). */
export function prazoUtilBrasilia(dias: number, agora = Date.now()) {
  const sp = new Date(agora - 3 * 3_600_000);
  const dia = toBusinessDay(new Date(sp.getUTCFullYear(), sp.getUTCMonth(), sp.getUTCDate() + dias));
  return new Date(Date.UTC(dia.getFullYear(), dia.getMonth(), dia.getDate(), 13, 0)).toISOString();
}

/** Uma falha de leitura não equivale a um requisito ausente. */
export async function readRegistration(companyId: string) {
  const sb = getSupabaseAdmin();
  const [company, contacts, members, routes] = await Promise.all([
    sb.from("companies").select("*").eq("id", companyId).eq("organization_id", TAWPER_ORG_ID).maybeSingle(),
    sb.from("contacts").select("id, whatsapp_e164").eq("company_id", companyId).eq("organization_id", TAWPER_ORG_ID).eq("is_active", true),
    sb.from("sales_route_companies").select("route_id").eq("company_id", companyId).eq("organization_id", TAWPER_ORG_ID),
    sb.from("sales_routes").select("id, name").eq("organization_id", TAWPER_ORG_ID),
  ]);
  if (company.error || !company.data || contacts.error || members.error || routes.error) throw new Error("Não foi possível verificar o cadastro. Atualize e tente novamente.");
  const c = company.data;
  const validRoutes = new Set(routes.data.map(r => r.id));
  const cad = cadastroOf({
    cnpj: c.cnpj, cpf: c.cpf, cidade: c.city, uf: c.state, ramo: c.industry,
    compra: c.purchase_status, geoPrecisao: c.geo_precision,
    longitude: c.longitude != null ? Number(c.longitude) : null,
    latitude: c.latitude != null ? Number(c.latitude) : null,
    potencialMensal: c.monthly_potential != null ? Number(c.monthly_potential) : null,
    rotaIds: members.data.map(m => m.route_id).filter(id => validRoutes.has(id)),
  }, contacts.data.some(x => hasRegistrationPhone(x.whatsapp_e164)), routes.data.map(r => r.name));
  return { c, cad, contacts: contacts.data };
}

export async function syncRegistrationTask(companyId: string, opts: { createIfMissing?: boolean } = {}) {
  try {
    const sb = getSupabaseAdmin();
    const [{ c, cad }, tasksRes] = await Promise.all([
      readRegistration(companyId),
      sb.from("activities").select("id, title, description").eq("company_id", companyId).eq("organization_id", TAWPER_ORG_ID).eq("type", "registration").eq("status", "pending").order("id"),
    ]);
    if (tasksRes.error || !["active", "standby"].includes(c.status)) return;
    let tasks = ((tasksRes.data ?? []) as { id: string; title: string; description: string | null }[]).sort(
      (a, b) => Number(b.title === CADASTRO_TASK_TITLE) - Number(a.title === CADASTRO_TASK_TITLE),
    );
    // Uma tarefa de cadastro por cliente: as outras ("Preencher o CNPJ"…) são juntadas na primeira.
    if (tasks.length > 1) {
      await sb
        .from("activities")
        .update({ status: "cancelled", outcome: `Juntada à tarefa "${CADASTRO_TASK_TITLE}".` })
        .in("id", tasks.slice(1).map((t) => t.id))
        .eq("organization_id", TAWPER_ORG_ID).eq("status", "pending").throwOnError();
      tasks = tasks.slice(0, 1);
    }
    if (!c || (!tasks.length && !opts.createIfMissing)) return;

    const description = `Falta no cadastro: ${cad.missing.map((m) => m.label).join("; ")}.`;
    if (!tasks.length) {
      // Cliente novo com cadastro incompleto: uma tarefa só, para o 2º dia útil, às 10h.
      if (cad.complete || !c.owner_id) return;
      await sb.from("activities").insert({
        organization_id: TAWPER_ORG_ID,
        company_id: companyId,
        type: "registration",
        title: CADASTRO_TASK_TITLE,
        description,
        owner_id: c.owner_id,
        due_at: prazoUtilBrasilia(2),
        priority: "medium",
        origin: "rule",
      }).throwOnError();
      return;
    }
    const ids = tasks.map((t) => t.id);
    if (cad.complete) {
      await sb
        .from("activities")
        .update({ status: "done", outcome: "Cadastro completo: concluída automaticamente.", completed_at: new Date().toISOString() })
        .in("id", ids)
        .eq("organization_id", TAWPER_ORG_ID).eq("status", "pending").throwOnError();
      return;
    }
    // Mantém o que veio da planilha (cargo do contato, observações) embaixo do que falta.
    const t = tasks[0]!;
    const fromSheet = t.description?.includes("Da planilha:") ? t.description.slice(t.description.indexOf("Da planilha:")) : "";
    const text = fromSheet ? `${description}\n\n${fromSheet}` : description;
    if (t.description !== text || t.title !== CADASTRO_TASK_TITLE) await sb.from("activities").update({ description: text, title: CADASTRO_TASK_TITLE }).eq("id", t.id).eq("organization_id", TAWPER_ORG_ID).eq("status", "pending").throwOnError();
  } catch (error) {
    console.warn("[cadastro] não foi possível atualizar a tarefa de cadastro", error instanceof Error ? error.message : error);
  }
}
