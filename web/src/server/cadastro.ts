import "server-only";

import { cadastroOf, CADASTRO_TASK_TITLE } from "@/lib/cadastro";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";

/**
 * Mantém a tarefa "Completar o cadastro do cliente" em dia com o cadastro:
 * cadastro completo → a tarefa é concluída sozinha; incompleto → a descrição diz o que falta.
 * Chamado depois de salvar o cadastro, um contato ou as rotas. Falha aqui não desfaz a gravação.
 */
export async function syncRegistrationTask(companyId: string, opts: { createIfMissing?: boolean } = {}) {
  try {
    const sb = getSupabaseAdmin();
    const [companyRes, contactsRes, tasksRes] = await Promise.all([
      sb.from("companies").select("*").eq("id", companyId).eq("organization_id", TAWPER_ORG_ID).maybeSingle(),
      sb.from("contacts").select("id").eq("company_id", companyId).eq("organization_id", TAWPER_ORG_ID).eq("is_active", true).not("whatsapp_e164", "is", null).limit(1),
      sb.from("activities").select("id, title, description").eq("company_id", companyId).eq("organization_id", TAWPER_ORG_ID).eq("type", "registration").eq("status", "pending"),
    ]);
    const c = companyRes.data as Record<string, unknown> | null;
    let tasks = ((tasksRes.data ?? []) as { id: string; title: string; description: string | null }[]).sort(
      (a, b) => Number(b.title === CADASTRO_TASK_TITLE) - Number(a.title === CADASTRO_TASK_TITLE),
    );
    // Uma tarefa de cadastro por cliente: as outras ("Preencher o CNPJ"…) são juntadas na primeira.
    if (tasks.length > 1) {
      await sb
        .from("activities")
        .update({ status: "cancelled", outcome: `Juntada à tarefa "${CADASTRO_TASK_TITLE}".` })
        .in("id", tasks.slice(1).map((t) => t.id))
        .eq("status", "pending");
      tasks = tasks.slice(0, 1);
    }
    if (!c || (!tasks.length && !opts.createIfMissing)) return;

    let rotaIds: string[] = [];
    const members = await sb.from("sales_route_companies").select("route_id").eq("company_id", companyId).eq("organization_id", TAWPER_ORG_ID);
    if (!members.error) rotaIds = (members.data ?? []).map((m) => m.route_id as string);
    else if (c.route_id) rotaIds = [c.route_id as string];
    const routes = await sb.from("sales_routes").select("name").eq("organization_id", TAWPER_ORG_ID);

    const cad = cadastroOf(
      {
        cnpj: c.cnpj as string,
        cpf: c.cpf as string,
        cidade: c.city as string,
        uf: c.state as string,
        latitude: c.latitude != null ? Number(c.latitude) : null,
        geoPrecisao: (c.geo_precision as string) ?? null,
        ramo: c.industry as string,
        compra: c.purchase_status as string,
        potencialMensal: c.monthly_potential != null ? Number(c.monthly_potential) : null,
        rotaIds,
      },
      Boolean(contactsRes.data?.length),
      (routes.data ?? []).map((r) => r.name as string),
    );

    const description = `Falta no cadastro: ${cad.missing.map((m) => m.label).join("; ")}.`;
    if (!tasks.length) {
      // Cliente novo com cadastro incompleto: uma tarefa só, para daqui a 2 dias.
      if (cad.complete || !c.owner_id) return;
      await sb.from("activities").insert({
        organization_id: TAWPER_ORG_ID,
        company_id: companyId,
        type: "registration",
        title: CADASTRO_TASK_TITLE,
        description,
        owner_id: c.owner_id,
        due_at: new Date(Date.now() + 2 * 86_400_000).toISOString(),
        priority: "medium",
        origin: "rule",
      });
      return;
    }
    const ids = tasks.map((t) => t.id);
    if (cad.complete) {
      await sb
        .from("activities")
        .update({ status: "done", outcome: "Cadastro completo: concluída automaticamente.", completed_at: new Date().toISOString() })
        .in("id", ids)
        .eq("status", "pending");
      return;
    }
    // Mantém o que veio da planilha (cargo do contato, observações) embaixo do que falta.
    const t = tasks[0]!;
    const fromSheet = t.description?.includes("Da planilha:") ? t.description.slice(t.description.indexOf("Da planilha:")) : "";
    const text = fromSheet ? `${description}\n\n${fromSheet}` : description;
    if (t.description !== text || t.title !== CADASTRO_TASK_TITLE) await sb.from("activities").update({ description: text, title: CADASTRO_TASK_TITLE }).eq("id", t.id);
  } catch (error) {
    console.warn("[cadastro] não foi possível atualizar a tarefa de cadastro", error instanceof Error ? error.message : error);
  }
}
