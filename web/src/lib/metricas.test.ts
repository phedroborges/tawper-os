import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import METRICAS from "@/content/metricas.json";
import { HELP_CONTENT } from "@/content/help-center.generated";
import { metricaTexto, valoresMetricas, type MetricaId } from "./metricas";
import { riscosPorCliente, type Alert } from "./selectors";

const ids = Object.keys(METRICAS) as MetricaId[];

describe("como é calculado", () => {
  it("toda explicação sai completa, sem chave sobrando", () => {
    for (const id of ids) {
      const m = metricaTexto(id);
      expect(m.oque, id).toBeTruthy();
      expect(m.como.length, id).toBeGreaterThan(0);
      expect(JSON.stringify([m.titulo, m.oque, m.como, m.nota]), id).not.toMatch(/[{}]/);
    }
  });

  it("cita os limites que o administrador configurou", () => {
    const v = valoresMetricas({ carteira: { classeA: 80_000, classeB: 12_500, focoDias: 20 } });
    expect(metricaTexto("classe", v).como).toEqual(["A: potencial a partir de R$ 80 mil por mês.", "B: de R$ 12,5 mil até R$ 80 mil.", "C: abaixo de R$ 12,5 mil."]);
    expect(metricaTexto("conta_foco", v).como.join()).toContain("20 dias");
  });

  it("mostra o peso efetivo quando os pesos não somam 100", () => {
    const premiacao = { pesoVendas: 100, pesoAtividades: 50, pesoRegistros: 50, pesoQualidadeIA: 0, metaQualidadeIA: 80, metaConversasWhatsApp: 15, metaPontualidade: 90 };
    const v = valoresMetricas({ goals: { premiacao } });
    expect([v.pesoVendas, v.pesoAtividades, v.pesoIa, v.minPontualidade]).toEqual(["50", "25", "0", "72"]);
  });

  it("a Ajuda usa os mesmos valores iniciais e traz todas as contas", () => {
    expect(JSON.parse(readFileSync("../docs/manual/valores-padrao.json", "utf8"))).toEqual(valoresMetricas());
    const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    for (const id of ids) {
      const m = metricaTexto(id);
      expect(HELP_CONTENT, id).toContain(`id="${m.artigo}"`);
      for (const linha of m.como) expect(HELP_CONTENT, id).toContain(`<li>${escapar(linha)}</li>`);
    }
  });
});

describe("motivos do risco", () => {
  const alerta = (tipo: Alert["tipo"], companyId: string, titulo: string, texto: string) => ({ id: tipo + companyId, tipo, severidade: "alta", companyId, ownerId: "u", titulo, texto }) as Alert;
  it("junta os motivos por cliente e ignora o que não é risco", () => {
    const r = riscosPorCliente([
      alerta("atraso", "a", "Ligar", "Vencida há 3 dias"),
      alerta("estagnacao", "a", "Parada em Lead", "20 dias na etapa (limite 14)"),
      alerta("dados", "b", "Cadastro incompleto", "5 de 8"),
    ]);
    expect([...r]).toEqual([["a", ["Tarefa “Ligar”: vencida há 3 dias", "Parada em Lead: 20 dias na etapa (limite 14)"]]]);
  });
});
