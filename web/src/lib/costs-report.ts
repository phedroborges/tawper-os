// Gasto, orçamento, CAC e ROI dos RCAs para a IA responder ao gestor. Mesma conta do quadro de indicadores do Painel.
// O orçamento só chega aqui para gestor e admin: a rota e o servidor não o entregam a vendedor.

import { isManager } from "./constants";
import { inBrazil, type GoalsData } from "./goals-report";
import { budgetUsers, FAIXA_LABEL, faixaRange, indicadoresDoPeriodo, vendasConsolidadas, type FaixaIndicadores, type Indicadores, type OrcamentoRca } from "./indicadores";
import type { User } from "./types";
import { money, normalize } from "./utils";

export type CostsData = GoalsData & { orcamento?: OrcamentoRca };

const SEM_DADO = "O orçamento dos RCAs não pôde ser lido agora. Diga isso; não estime gasto, CAC nem ROI.";
const SO_GESTOR = "Gasto, orçamento e CAC dos RCAs só aparecem para gestor e administrador.";
const pct = (value: number) => `${Math.round(value * 100).toLocaleString("pt-BR")}%`;

function periodOf(d: CostsData & { orcamento: OrcamentoRca }, faixa: FaixaIndicadores, at: Date) {
  const now = inBrazil(at);
  const sellers = budgetUsers(d.users, d.orcamento);
  const base = {
    vendas: vendasConsolidadas(d.vendas ?? [], d.deals).map((venda) => ({ ...venda, at: inBrazil(new Date(venda.at)).toISOString() })),
    sellers: sellers.map((seller) => seller.id),
    orcamento: d.orcamento,
    ...faixaRange(faixa, now),
    now,
  };
  return { empresa: indicadoresDoPeriodo(base), pessoas: sellers.map((user) => ({ user, ind: indicadoresDoPeriodo({ ...base, sellerId: user.id }) })) };
}

const custoUsado = (ind: Indicadores) =>
  !ind.mesesDeCusto ? "ainda não há mês com venda para calcular" : `${money(ind.custo)} (${ind.mesesComGastoReal === ind.mesesDeCusto ? "gasto real" : ind.mesesComGastoReal ? "parte real, parte orçada" : "pelo orçamento"})`;
const cac = (ind: Indicadores) => (ind.cac !== null ? money(ind.cac) : ind.clientesNovos === 0 ? "sem cliente novo no período" : "sem custo no período");

const show = (ind: Indicadores) => ({
  orcamentoPrevisto: money(ind.previsto),
  gastoInformado: ind.gastoInformado === null ? "nenhum gasto lançado" : money(ind.gastoInformado),
  receita: money(ind.receita),
  clientesNovos: ind.clientesNovos,
  custoUsadoNoCac: custoUsado(ind),
  cac: cac(ind),
  ...(ind.roi !== null ? { roi: pct(ind.roi) } : {}),
});

/** Entra no contexto do modelo só para gestor; vendedor não recebe nem o campo. */
export function costsContext(d: CostsData, user: User, now = new Date()) {
  if (!isManager(user)) return undefined;
  if (!d.orcamento || d.orcamento.semTabela) return { regra: SEM_DADO };
  const orcamento = d.orcamento;
  return {
    regra: "CAC = custo dos RCAs ÷ clientes novos. O custo de cada mês é o gasto real lançado; sem lançamento, vale o orçamento. Quando o custo vier do orçamento, avise que é previsão, não gasto real.",
    periodos: (Object.keys(FAIXA_LABEL) as FaixaIndicadores[]).map((faixa) => {
      const { empresa, pessoas } = periodOf({ ...d, orcamento }, faixa, now);
      return {
        periodo: FAIXA_LABEL[faixa],
        empresa: { ...show(empresa), ticketMedio: empresa.vendas ? money(empresa.ticketMedio) : undefined, clientesAtivos: empresa.clientesAtivos, clientesPerdidos: empresa.clientesPerdidos, ltv12Meses: empresa.ltv === null ? "ainda sem 3 meses de venda" : money(empresa.ltv) },
        rcas: pessoas.map(({ user: person, ind }) => ({ nome: person.short, ...show(ind) })),
      };
    }),
  };
}

export const asksAboutCosts = (question: string) => /\b(cac|roi|ltv)\b|\bgast(o|os|ou|aram|ando)\b|\bcustos?\b|\borcamentos? d\w+ (rcas?|vendedor\w*|representantes?)\b/.test(normalize(question));

/** Resposta pronta, com os mesmos números, para quando a IA está fora do ar. */
export function costsAnswer(d: CostsData, user: User, now = new Date()): string {
  if (!isManager(user)) return SO_GESTOR;
  if (!d.orcamento || d.orcamento.semTabela) return "Não consegui ler o orçamento dos RCAs agora. Tente de novo em instantes.";
  const { empresa, pessoas } = periodOf({ ...d, orcamento: d.orcamento }, "mes", now);
  const line = (nome: string, ind: Indicadores) => `• ${nome}: orçamento ${money(ind.previsto)}, gasto ${ind.gastoInformado === null ? "não lançado" : money(ind.gastoInformado)}, CAC ${cac(ind)}`;
  return ["Custos dos RCAs neste mês:", line("Equipe", empresa), ...pessoas.map(({ user: person, ind }) => line(person.short, ind)), "", "Sem gasto lançado, o CAC usa o orçamento."].join("\n");
}
