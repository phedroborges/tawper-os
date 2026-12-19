// Indicadores comerciais do Painel (só gestor e admin): receita, ticket, clientes novos/ativos/perdidos, custo dos RCAs, CAC, ROI e LTV.
// Puro: recebe as vendas (funil + importadas) e o orçamento dos RCAs.

import type { Deal, User, Venda } from "./types";

/** Um gestor entra por orçamento próprio, nunca por ter meta de vendas. */
export function budgetUsers(users: User[], orc: OrcamentoRca | null) {
  return users.filter(u => u.role === "vendedor" || u.role === "representante" ||
    (orc && (orc.porVendedor[u.id] !== undefined || orc.meses.some(m => m.profileId === u.id))));
}

export function previstoDoMes(orc: OrcamentoRca, id: string, mes: string) {
  return orc.meses.find(m => m.profileId === id && m.mes === mes)?.orcamento ?? orc.porVendedor[id] ?? orc.geral;
}

export interface OrcamentoMes {
  profileId: string;
  /** aaaa-mm */
  mes: string;
  orcamento?: number;
  gasto?: number;
}

export interface OrcamentoRca {
  /** R$ por RCA por mês, quando o vendedor não tem valor próprio. */
  geral: number;
  porVendedor: Record<string, number>;
  meses: OrcamentoMes[];
  /** A migration 0034 ainda não foi aplicada. */
  semTabela?: boolean;
}

/** Cliente sem compra há mais que isso conta como perdido; com compra dentro disso, como ativo. */
export const DIAS_ATIVO = 180;
/** LTV só aparece com pelo menos esse histórico de vendas. */
export const MESES_MIN_LTV = 3;

export const mesKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Custo de um vendedor num mês: o gasto real informado; sem ele, o orçamento do mês, o do vendedor ou o geral. */
export function custoDoMes(orc: OrcamentoRca, profileId: string, mes: string): { valor: number; real: boolean } {
  const m = orc.meses.find((x) => x.profileId === profileId && x.mes === mes);
  if (m?.gasto !== undefined) return { valor: m.gasto, real: true };
  return { valor: previstoDoMes(orc, profileId, mes), real: false };
}

/** Vendas da tabela `sales` + negócios ganhos que ainda não têm linha lá (modo demonstração). */
export function vendasConsolidadas(vendas: Venda[], deals: Deal[]): Venda[] {
  const comLinha = new Set(vendas.map((v) => v.dealId).filter(Boolean));
  const extras: Venda[] = deals
    .filter((d) => d.status === "ganha" && d.closedAt && !comLinha.has(d.id))
    .map((d) => ({ id: `deal-${d.id}`, companyId: d.companyId, dealId: d.id, sellerId: d.ownerId, valor: d.valorRealizado ?? d.valor ?? 0, at: d.closedAt!, tipo: d.funnel === "aquisicao" ? "primeira" : "recompra", origem: "funil" }));
  return [...vendas, ...extras].filter(v => Number.isFinite(v.valor) && v.valor > 0 && Number.isFinite(Date.parse(v.at)));
}

export interface Indicadores {
  receita: number;
  vendas: number;
  ticketMedio: number;
  clientesNovos: number;
  clientesAtivos: number;
  clientesPerdidos: number;
  previsto: number;
  gastoInformado: number | null;
  custo: number;
  /** Quantos meses × vendedor usaram o gasto real (o resto é orçamento). */
  mesesComGastoReal: number;
  mesesDeCusto: number;
  cac: number | null;
  roi: number | null;
  /** Receita de 12 meses de um cliente comprador; null com menos de 3 meses de histórico. */
  ltv: number | null;
  mesesHistorico: number;
}

function monthsBetween(a: Date, b: Date) {
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
}

/**
 * Indicadores de [from, to). `sellers` = quem tem custo de RCA. Com `sellerId`, tudo no recorte daquela pessoa:
 * receita dela, clientes que ela trouxe (primeira compra feita com ela) e só o custo dela.
 */
export function indicadoresDoPeriodo(p: { vendas: Venda[]; sellers: string[]; orcamento: OrcamentoRca; from: Date; to: Date; now: Date; sellerId?: string }): Indicadores {
  const all = p.vendas.filter((v) => v.valor > 0 && !Number.isNaN(new Date(v.at).getTime())).sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id));
  const mine = p.sellerId ? all.filter((v) => v.sellerId === p.sellerId) : all;
  const inRange = (v: Venda) => {
    const t = new Date(v.at);
    return t >= p.from && t < p.to;
  };
  const periodo = mine.filter(inRange);
  const receita = periodo.reduce((s, v) => s + v.valor, 0);

  // Primeira compra de cada cliente (em toda a base), para saber quem é novo no período.
  const primeira = new Map<string, Venda>();
  for (const v of all) if (!primeira.has(v.companyId)) primeira.set(v.companyId, v);
  const clientesNovos = [...primeira.values()].filter((v) => inRange(v) && (!p.sellerId || v.sellerId === p.sellerId)).length;

  const ref = p.to < p.now ? p.to : p.now;
  const ultima = new Map<string, Date>();
  for (const v of mine) {
    const t = new Date(v.at);
    if (t < ref) ultima.set(v.companyId, t);
  }
  const limite = new Date(ref.getTime() - DIAS_ATIVO * 86_400_000);
  let clientesAtivos = 0;
  let clientesPerdidos = 0;
  for (const t of ultima.values()) {
    if (t >= limite) clientesAtivos++;
    else clientesPerdidos++;
  }

  // Custo: meses do período até o mês atual, a partir do primeiro mês com venda registrada.
  const firstSale = all[0] ? new Date(all[0].at) : undefined;
  const sellers = p.sellers.filter(id => !p.sellerId || id === p.sellerId);
  // Orçamento independe do início da série de vendas. O custo elegível preserva o corte anterior.
  let previsto = 0;
  let gastoInformado: number | null = null;
  for (let d = new Date(p.from.getFullYear(), p.from.getMonth(), 1); d < p.to && d <= p.now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    for (const id of sellers) {
      const mes = mesKey(d);
      previsto += previstoDoMes(p.orcamento, id, mes);
      const cost = custoDoMes(p.orcamento, id, mes);
      if (cost.real) gastoInformado = (gastoInformado ?? 0) + cost.valor;
    }
  }
  let custo = 0;
  let mesesComGastoReal = 0;
  let mesesDeCusto = 0;
  if (firstSale) {
    const start = new Date(Math.max(p.from.getTime(), new Date(firstSale.getFullYear(), firstSale.getMonth(), 1).getTime()));
    for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d < p.to && d <= p.now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      for (const s of sellers) {
        const c = custoDoMes(p.orcamento, s, mesKey(d));
        custo += c.valor;
        mesesDeCusto++;
        if (c.real) mesesComGastoReal++;
      }
    }
  }

  const mesesHistorico = firstSale && firstSale < ref ? monthsBetween(firstSale, new Date(+ref - 1)) + 1 : 0;
  const historico = mine.filter((v) => new Date(v.at) < ref);
  const compradores = new Set(historico.map((v) => v.companyId)).size;
  const ltv = mesesHistorico >= MESES_MIN_LTV && compradores > 0 ? (historico.reduce((s, v) => s + v.valor, 0) / compradores / mesesHistorico) * 12 : null;

  return {
    receita, previsto, gastoInformado,
    vendas: periodo.length,
    ticketMedio: periodo.length ? receita / periodo.length : 0,
    clientesNovos,
    clientesAtivos,
    clientesPerdidos,
    custo,
    mesesComGastoReal,
    mesesDeCusto,
    cac: clientesNovos > 0 && custo > 0 ? custo / clientesNovos : null,
    roi: custo > 0 ? (receita - custo) / custo : null,
    ltv,
    mesesHistorico,
  };
}

export type FaixaIndicadores = "mes" | "mes-passado" | "3m" | "ano";
export const FAIXA_LABEL: Record<FaixaIndicadores, string> = { mes: "Este mês", "mes-passado": "Mês passado", "3m": "Últimos 3 meses", ano: "Este ano" };

export function faixaRange(f: FaixaIndicadores, now: Date): { from: Date; to: Date } {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (f === "mes-passado") return { from: new Date(y, m - 1, 1), to: new Date(y, m, 1) };
  if (f === "3m") return { from: new Date(y, m - 2, 1), to: new Date(y, m + 1, 1) };
  if (f === "ano") return { from: new Date(y, 0, 1), to: new Date(y + 1, 0, 1) };
  return { from: new Date(y, m, 1), to: new Date(y, m + 1, 1) };
}
