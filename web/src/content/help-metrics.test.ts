import { describe, expect, it } from "vitest";
import { FUNNELS } from "@/lib/constants";
import { dealRisks, stagnationLevel, type Data } from "@/lib/selectors";
import { indicadoresDoPeriodo, DIAS_ATIVO, MESES_MIN_LTV } from "@/lib/indicadores";
import { DEFAULT_CARTEIRA } from "@/lib/carteira";
import { DEFAULT_AWARD_CONFIG, DEFAULT_RECORD_GOAL, salesPath } from "@/lib/goals";
import type { Activity, Company, Deal, Venda } from "@/lib/types";
import { HELP_CONTENT } from "./help-center.generated";

const article = (id: string) => {
  const html = HELP_CONTENT.split('<article class="help-article" id="' + id + '"')[1]?.split("</article>")[0];
  if (!html) throw new Error("Artigo ausente na Ajuda integrada " + id);
  return html;
};

const now = new Date(2026, 5, 20, 12);
const elapsed = (days: number) => new Date(+now - days * 86400000).toISOString();
const deal = (stageId: string, days: number, funnel: Deal["funnel"] = "aquisicao") =>
  ({ companyId: "a", status: "aberta", stageId, funnel, stageEnteredAt: elapsed(days) }) as Deal;

describe("Ajuda integrada · regras e exemplos publicados", () => {
  it("confere os dias da tabela com a sinalização de todas as etapas", () => {
    const html = article("atencao-etapas");
    const rows = Object.values(FUNNELS).flatMap(f => f.stages.filter(s => !s.terminal).map(s => {
      const limit = s.limiteDias;
      const first = Math.ceil(limit * 0.75);
      const level = (n: number) => stagnationLevel(deal(s.id, n, f.id), now);
      expect([level(first - 1), level(first), level(limit), level(limit + 1)])
        .toEqual(["ok", "atencao", "atencao", "estagnada"]);
      return [f.nome + " · " + s.nome, first, limit];
    }));
    expect(html.split("<tbody>")[1]?.split("</tbody>")[0].match(/<tr>/g)).toHaveLength(rows.length);
    for (const [name, first, limit] of rows) {
      expect(html).toContain(`<td>${name}</td><td>${limit}</td><td>${first}</td><td>${Number(limit) + 1}</td>`);
    }
  });

  it("separa atenção, risco da conta ativa, dependência e espera", () => {
    const company = { id: "a", status: "ativa" } as Company;
    const task = { companyId: "a", status: "pendente", dueAt: elapsed(0) } as Activity;
    const data = { companies: [company], activities: [task] } as Data;
    const reasons = (days: number) => dealRisks(data, deal("orcamento", days), now);
    expect(reasons(8)).toEqual([]);
    expect(reasons(11)).toEqual(["Etapa acima do prazo"]);
    data.activities = [];
    expect(reasons(11)).toEqual(["Sem próximo passo", "Etapa acima do prazo"]);
    company.influenciadoraId = "b";
    data.companies.push({ id: "b" } as Company);
    expect(reasons(11)).toEqual(["Sem próximo passo"]);
    company.status = "espera";
    expect(reasons(11)).toEqual([]);
    data.activities = [{ ...task, dueAt: elapsed(1) }];
    expect(reasons(11)).toEqual(["Tarefa atrasada"]);
    expect(article("negocios-em-risco")).toContain("dois motivos");
  });

  it("reproduz o CAC com custo real e previsto, o ROI e o LTV", () => {
    const calc = (count: number, price: number, cost: number, start: number) => {
      const vendas: Venda[] = Array.from({ length: count }, (_, i) => ({
        id: String(i), companyId: String(i), sellerId: "a", valor: price, tipo: "primeira", origem: "importada",
        at: new Date(2026, start, 2, 12).toISOString(),
      }));
      return indicadoresDoPeriodo({ vendas, now, sellers: ["a", "b"], from: new Date(2026, start, 1), to: new Date(2026, 6, 1),
        orcamento: { geral: 2000, porVendedor: {}, meses: [{ mes: "2026-06", profileId: "a", gasto: cost }] } });
    };
    expect(calc(12, 2000, 4000, 5)).toMatchObject({ clientesNovos: 12, custo: 6000, cac: 500, ltv: null });
    expect(calc(3, 10000, 8000, 5).roi).toBe(2);
    expect(calc(30, 3000, 2000, 0)).toMatchObject({ mesesHistorico: 6, ltv: 6000 });
    expect(article("cac")).toContain("R$ 500");
    expect(article("custo-retorno")).toContain("200%");
    expect(article("ltv")).toContain("R$ 6.000");
    expect(article("ltv")).toContain(`${MESES_MIN_LTV} meses`);
    expect(article("clientes-compradores")).toContain(`${DIAS_ATIVO} dias`);
  });

  it("mantém os valores padrão de carteira, metas e caminho de vendas alinhados", () => {
    const text = article("carteira-cadastro");
    for (const limit of [DEFAULT_CARTEIRA.classeA, DEFAULT_CARTEIRA.classeB])
      expect(text).toContain("R$ " + limit.toLocaleString("pt-BR"));
    expect(text).toContain(DEFAULT_CARTEIRA.focoDias + " dias");
    expect(article("ritmo-registros")).toContain(DEFAULT_RECORD_GOAL.meta + " por mês");
    expect(article("ranking-premiacao")).toContain(DEFAULT_AWARD_CONFIG.metaConversasWhatsApp + " por mês");
    expect(salesPath(60000, [])).toMatchObject({ vendas: 3, orcamentos: 8, conversao: 0.4, ticketMedio: 25000 });
    expect(article("caminho-meta")).toContain("8 orçamentos");
  });
});
