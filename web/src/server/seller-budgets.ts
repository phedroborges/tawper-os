import "server-only";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import type { OrcamentoRca } from "@/lib/indicadores";

const MISSING = "Falta rodar a migration 0034 no banco (orçamento dos RCAs).";

function missingTable(message: string) {
  return /seller_budgets|relation .* does not exist|schema cache/i.test(message);
}

/** Orçamento geral, por vendedor e por mês (com o gasto real). Só para gestor e admin: nunca vai no snapshot do CRM. */
export async function loadSellerBudgets(): Promise<OrcamentoRca> {
  // Modo demonstração (sem banco): só a base geral combinada.
  if (process.env.NEXT_PUBLIC_TAWPER_USE_SUPABASE !== "true") return { geral: 2500, porVendedor: {}, meses: [] };
  const { data, error } = await getSupabaseAdmin()
    .from("seller_budgets")
    .select("profile_id, month, amount, spent")
    .eq("organization_id", TAWPER_ORG_ID)
    .limit(10000);
  if (error) {
    if (missingTable(error.message)) return { geral: 2500, porVendedor: {}, meses: [], semTabela: true };
    throw new Error(`Falha ao ler o orçamento dos RCAs: ${error.message}`);
  }
  const out: OrcamentoRca = { geral: 2500, porVendedor: {}, meses: [] };
  for (const r of data ?? []) {
    const amount = r.amount === null ? undefined : Number(r.amount);
    const spent = r.spent === null ? undefined : Number(r.spent);
    if (!r.profile_id && !r.month) out.geral = amount ?? 0;
    else if (r.profile_id && !r.month) {
      if (amount !== undefined) out.porVendedor[r.profile_id] = amount;
    } else if (r.profile_id && r.month) out.meses.push({ profileId: r.profile_id, mes: String(r.month).slice(0, 7), orcamento: amount, gasto: spent });
  }
  out.meses.sort((a, b) => a.mes.localeCompare(b.mes));
  return out;
}

export interface BudgetPatch {
  /** Vazio = orçamento geral. */
  profileId?: string;
  /** aaaa-mm; vazio = valor do vendedor (ou geral). */
  mes?: string;
  /** null apaga o valor (volta a valer o de cima). */
  orcamento?: number | null;
  gasto?: number | null;
}

const money = (v: unknown, label: string) => {
  if (v === null || v === undefined) return v as null | undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new Error(`${label} inválido.`);
  return Math.round(n * 100) / 100;
};

/** Grava uma linha do orçamento (procura a existente e atualiza; senão insere). */
export async function saveSellerBudget(patch: BudgetPatch): Promise<void> {
  const sb = getSupabaseAdmin();
  const orcamento = money(patch.orcamento, "Orçamento");
  const gasto = money(patch.gasto, "Gasto");
  if (patch.mes && !/^\d{4}-\d{2}$/.test(patch.mes)) throw new Error("Mês inválido.");
  if (patch.mes && !patch.profileId) throw new Error("Gasto do mês precisa do vendedor.");
  if (!patch.profileId && !patch.mes && (orcamento === null || orcamento === undefined)) throw new Error("Informe o orçamento geral.");
  if (patch.profileId) {
    const { data: member, error } = await sb.from("memberships").select("profile_id").eq("organization_id", TAWPER_ORG_ID).eq("profile_id", patch.profileId).maybeSingle();
    if (error) throw new Error(`Falha ao conferir o vendedor: ${error.message}`);
    if (!member) throw new Error("Vendedor não está na equipe.");
  }
  const month = patch.mes ? `${patch.mes}-01` : null;

  let q = sb.from("seller_budgets").select("id").eq("organization_id", TAWPER_ORG_ID);
  q = patch.profileId ? q.eq("profile_id", patch.profileId) : q.is("profile_id", null);
  q = month ? q.eq("month", month) : q.is("month", null);
  const { data: found, error: findErr } = await q.maybeSingle();
  if (findErr) throw new Error(missingTable(findErr.message) ? MISSING : `Falha ao ler o orçamento: ${findErr.message}`);

  const values: Record<string, unknown> = {};
  if (orcamento !== undefined) values.amount = orcamento;
  if (gasto !== undefined) values.spent = gasto;
  if (!Object.keys(values).length) return;

  if (found) {
    const { error } = await sb.from("seller_budgets").update(values).eq("id", found.id);
    if (error) throw new Error(`Falha ao gravar o orçamento: ${error.message}`);
    return;
  }
  const { error } = await sb.from("seller_budgets").insert({ organization_id: TAWPER_ORG_ID, profile_id: patch.profileId ?? null, month, ...values });
  if (error) throw new Error(missingTable(error.message) ? MISSING : `Falha ao gravar o orçamento: ${error.message}`);
}
