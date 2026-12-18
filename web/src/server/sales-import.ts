import "server-only";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { conferirLinhas, linhasDaPlanilha, type EmpresaRef, type LinhaVenda, type PessoaRef } from "@/lib/sales-import";
import { readXlsxSheet, xlsxSheetNames } from "@/server/xlsx-lite";

const SOURCE = "planilha";

async function referencias() {
  const sb = getSupabaseAdmin();
  const empresas: EmpresaRef[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb
      .from("companies")
      .select("id, code, trade_name, legal_name, owner_id")
      .eq("organization_id", TAWPER_ORG_ID)
      .neq("status", "merged")
      .order("created_at")
      .range(from, from + 999);
    if (error) throw new Error(`Falha ao ler as empresas: ${error.message}`);
    for (const r of data ?? []) empresas.push({ id: r.id, codigo: r.code ?? "", nome: r.trade_name ?? "", razaoSocial: r.legal_name ?? undefined, ownerId: r.owner_id ?? undefined });
    if ((data ?? []).length < 1000) break;
  }
  const { data: members, error: mErr } = await sb.from("memberships").select("profile_id").eq("organization_id", TAWPER_ORG_ID).eq("is_active", true);
  if (mErr) throw new Error(`Falha ao ler a equipe: ${mErr.message}`);
  const ids = (members ?? []).map((m) => m.profile_id as string);
  const { data: profiles, error: pErr } = ids.length ? await sb.from("profiles").select("id, full_name, short_name").in("id", ids) : { data: [], error: null };
  if (pErr) throw new Error(`Falha ao ler a equipe: ${pErr.message}`);
  const pessoas: PessoaRef[] = (profiles ?? []).map((p) => ({ id: p.id, nome: p.full_name ?? p.short_name ?? "", short: p.short_name ?? p.full_name ?? "" }));

  const refs = new Set<string>();
  const { data: existing, error: sErr } = await sb.from("sales").select("external_ref").eq("organization_id", TAWPER_ORG_ID).eq("source_system", SOURCE).limit(20000);
  if (sErr) throw new Error(`Falha ao ler as vendas já importadas: ${sErr.message}`);
  for (const r of existing ?? []) if (r.external_ref) refs.add(r.external_ref as string);
  return { empresas, pessoas, refs };
}

/** Lê a planilha (arquivo .xlsx ou texto colado do Excel) e confere cada linha, sem gravar nada. */
export async function conferirVendas(input: { arquivoBase64?: string; texto?: string }): Promise<{ aba?: string; linhas: LinhaVenda[] }> {
  let rows: string[][];
  let aba: string | undefined;
  if (input.arquivoBase64) {
    const buf = Buffer.from(input.arquivoBase64, "base64");
    if (buf.length > 15 * 1024 * 1024) throw new Error("Planilha grande demais (máximo 15 MB).");
    const names = xlsxSheetNames(buf);
    aba = names.find((n) => n.trim().toLowerCase() === "vendas") ?? names[0];
    rows = readXlsxSheet(buf, aba);
  } else if (input.texto?.trim()) {
    const sep = input.texto.includes("\t") ? "\t" : ";";
    rows = input.texto.split(/\r?\n/).map((l) => l.split(sep));
  } else {
    throw new Error("Envie a planilha ou cole as linhas da aba Vendas.");
  }
  const brutas = linhasDaPlanilha(rows);
  const { empresas, pessoas, refs } = await referencias();
  return { aba, linhas: conferirLinhas(brutas, empresas, pessoas, refs) };
}

export interface VendaParaGravar {
  companyId: string;
  sellerId: string;
  data: string;
  valor: number;
  descricao?: string;
  ref: string;
}

/** Grava as vendas conferidas. Primeira venda da empresa vira "first_sale"; as demais, recompra. */
export async function gravarVendas(vendas: VendaParaGravar[], actorId: string): Promise<{ gravadas: number; jaExistiam: number }> {
  if (!vendas.length) throw new Error("Nenhuma venda para gravar.");
  if (vendas.length > 5000) throw new Error("No máximo 5.000 vendas por vez.");
  const sb = getSupabaseAdmin();
  const { empresas, pessoas, refs } = await referencias();
  const empresaIds = new Set(empresas.map((e) => e.id));
  const pessoaIds = new Set(pessoas.map((p) => p.id));
  for (const v of vendas) {
    if (!empresaIds.has(v.companyId)) throw new Error("Uma das vendas aponta para uma empresa que não existe mais. Confira de novo.");
    if (!pessoaIds.has(v.sellerId)) throw new Error("Uma das vendas aponta para um vendedor que não está na equipe. Confira de novo.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.data) || !(v.valor > 0)) throw new Error("Há venda sem data ou valor válido. Confira de novo.");
  }
  const novas = vendas.filter((v, i) => !refs.has(v.ref) && vendas.findIndex((x) => x.ref === v.ref) === i);

  // Quem já comprou antes (no banco) não tem "primeira venda" de novo.
  const companies = [...new Set(novas.map((v) => v.companyId))];
  const firstSaleAt = new Map<string, string>();
  for (let i = 0; i < companies.length; i += 200) {
    const { data, error } = await sb.from("sales").select("company_id, sold_at").in("company_id", companies.slice(i, i + 200)).order("sold_at").limit(20000);
    if (error) throw new Error(`Falha ao ler as vendas: ${error.message}`);
    for (const r of data ?? []) if (!firstSaleAt.has(r.company_id)) firstSaleAt.set(r.company_id, r.sold_at);
  }
  const ordered = [...novas].sort((a, b) => a.data.localeCompare(b.data));
  const firstInBatch = new Map<string, string>();
  for (const v of ordered) if (!firstInBatch.has(v.companyId)) firstInBatch.set(v.companyId, v.ref);

  const rows = ordered.map((v) => {
    const prior = firstSaleAt.get(v.companyId);
    const first = firstInBatch.get(v.companyId) === v.ref && (!prior || prior.slice(0, 10) > v.data);
    return {
      organization_id: TAWPER_ORG_ID,
      company_id: v.companyId,
      opportunity_id: null,
      kind: first ? "first_sale" : "repurchase",
      amount: v.valor,
      sold_at: `${v.data}T12:00:00-03:00`,
      registered_by: actorId,
      seller_id: v.sellerId,
      source_system: SOURCE,
      external_ref: v.ref,
      notes: v.descricao?.trim() || null,
    };
  });
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from("sales").insert(rows.slice(i, i + 500));
    if (error) {
      if (/opportunity_id|seller_id|not-null|null value/i.test(error.message)) throw new Error("Falta rodar a migration 0034 no banco antes de importar vendas.");
      throw new Error(`Falha ao gravar as vendas (${i} já gravadas): ${error.message}`);
    }
  }
  return { gravadas: rows.length, jaExistiam: vendas.length - rows.length };
}
