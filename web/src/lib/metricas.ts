/**
 * "Como é calculado": as explicações do "i" das telas e da Ajuda.
 * Os textos ficam em content/metricas.json, fonte única das duas. Mudou uma fórmula? Mude o texto lá
 * e rode docs/manual/montar-manual-equipe.py.
 */
import METRICAS from "@/content/metricas.json";
import { DEFAULT_CARTEIRA, type CarteiraConfig } from "./carteira";
import type { Goals } from "./config";
import { DEFAULT_AWARD_CONFIG } from "./goals";

export type MetricaId = keyof typeof METRICAS;

export interface Metrica {
  /** Artigo da Ajuda que reúne esta e as contas vizinhas. */
  artigo: string;
  titulo: string;
  oque: string;
  como: string[];
  nota?: string;
}

const reais = (n: number) => (n >= 1000 ? `R$ ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : `R$ ${n.toLocaleString("pt-BR")}`);
const numero = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** Os limites que estão valendo agora, para o texto não citar um número que o administrador já mudou. */
export function valoresMetricas(cfg: { carteira?: CarteiraConfig; goals?: Pick<Goals, "premiacao"> | null } = {}): Record<string, string> {
  const c = cfg.carteira ?? DEFAULT_CARTEIRA;
  const a = { ...DEFAULT_AWARD_CONFIG, ...(cfg.goals?.premiacao ?? {}) };
  // A nota é uma média ponderada: se os pesos não somam 100, vale a proporção.
  const total = Math.max(1, a.pesoVendas + a.pesoAtividades + a.pesoRegistros + a.pesoQualidadeIA);
  const peso = (n: number) => numero((n * 100) / total);
  return {
    classeA: reais(c.classeA),
    classeB: reais(c.classeB),
    focoDias: numero(c.focoDias),
    pesoVendas: peso(a.pesoVendas),
    pesoAtividades: peso(a.pesoAtividades),
    pesoRegistros: peso(a.pesoRegistros),
    pesoIa: peso(a.pesoQualidadeIA),
    metaConversas: numero(a.metaConversasWhatsApp),
    minPontualidade: numero(a.metaPontualidade * 0.8),
    minClareza: numero(a.metaQualidadeIA * 0.8),
  };
}

export function metricaTexto(id: MetricaId, valores = valoresMetricas()): Metrica {
  const m = METRICAS[id] as Metrica;
  const fill = (t: string) => t.replace(/\{(\w+)\}/g, (all, key: string) => valores[key] ?? all);
  return { ...m, oque: fill(m.oque), como: m.como.map(fill), nota: m.nota && fill(m.nota) };
}
