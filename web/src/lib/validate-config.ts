import { validAmount } from "@/lib/money-input";
import { ACTIVITY_TYPES, FUNNELS } from "./constants";
import { baseStage, stageRuleKey, type AppConfig } from "./config";

const object = (v: unknown): v is Record<string,unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const integer = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const types = new Set<string>(ACTIVITY_TYPES);
const stages = new Map(Object.values(FUNNELS).flatMap(f => f.stages.map(s => [stageRuleKey(s.funnel,s.id), baseStage(s.funnel,s.id)] as const)));
const stageNames = new Map(Object.values(FUNNELS).flatMap(f => f.stages.map(s => [stageRuleKey(s.funnel,s.id), s.nome] as const)));

export function validateConfig(key: keyof AppConfig, v: unknown): string | null {
  if (key === "remindersEnabled") return typeof v === "boolean" ? null : "Opção inválida.";
  if (!object(v)) return "Configuração inválida.";
  if (key === "carteira") {
    const {classeA:a,classeB:b,focoDias} = v;
    if (typeof a !== "number" || typeof b !== "number" || !validAmount(a) || !validAmount(b) || b <= 0 || a <= b)
      return "A classe B deve ter limite positivo e menor que o da classe A.";
    if (!Number.isSafeInteger(focoDias) || Number(focoDias) < 1) return "Informe um número inteiro positivo de dias.";
  }
  if (key === "proposalStandard") {
    for (const [list,selected] of [["condicoesPagamento","condicaoPagamento"],["opcoesEntrega","prazoEntrega"],["opcoesFrete","frete"],["validadesDias","validadeDias"]]) {
      const options = v[list];
      if (!Array.isArray(options) || !options.length || !options.includes(v[selected]) ||
          new Set(options).size !== options.length || !options.every(o => list === "validadesDias" ? integer(o,1,365) : text(o))) {
        return "Revise as condições comerciais. Cada padrão deve estar entre as opções válidas.";
      }
    }
    if (typeof v.mostrarValores !== "boolean" || typeof v.incluirInstitucional !== "boolean" || typeof v.observacoesPadrao !== "string") return "Revise o padrão da proposta.";
  }
  if (key === "activityRules") {
    for (const [kind,r] of Object.entries(v)) {
      if (!types.has(kind) || !object(r) || typeof r.exigeResultado !== "boolean" || typeof r.exigeProximo !== "boolean" ||
          (r.proximoTipo !== undefined && (!text(r.proximoTipo) || !types.has(r.proximoTipo))) ||
          (r.proximoPrazoDias !== undefined && !integer(r.proximoPrazoDias,0,90))) return "Confira os requisitos e o prazo de cada atividade.";
    }
  }
  if (key === "stageRules") {
    for (const [id,r] of Object.entries(v)) {
      const base = stages.get(id);
      if (!base || !object(r) || (r.limiteDias !== undefined && !integer(r.limiteDias,1,365))) return "Confira a etapa e o prazo de 1 a 365 dias.";
      const known = new Set(base.criterios.map(c => c.id));
      if (r.removidos !== undefined && (!Array.isArray(r.removidos) || r.removidos.some(k => !known.has(k)))) return "Critério desconhecido para a etapa.";
      if (r.extras !== undefined) {
        if (!Array.isArray(r.extras)) return "Revise os critérios adicionais.";
        for (const e of r.extras) {
          if (!object(e) || !text(e.id) || !text(e.label) || known.has(e.id)) return "Informe critérios completos e sem repetição.";
          known.add(e.id);
        }
      }
      if (r.tarefas !== undefined) {
        if (!Array.isArray(r.tarefas)) return "Revise as tarefas da etapa.";
        // Diz qual etapa e qual tarefa está incompleta (antes a mensagem não dizia onde estava o erro).
        const i = r.tarefas.findIndex(t => !object(t) || !text(t.titulo) || !text(t.tipo) || !types.has(t.tipo) || !integer(t.prazoDias,0,90));
        if (i >= 0) {
          const t = r.tarefas[i] as Record<string, unknown>;
          const onde = `${stageNames.get(id) ?? "Etapa"}, tarefa ${i + 1}${object(t) && text(t.titulo) ? ` ("${String(t.titulo).trim()}")` : ""}`;
          if (!object(t) || !text(t.titulo)) return `${onde}: dê um título à tarefa.`;
          if (!integer(t.prazoDias,0,90)) return `${onde}: o prazo vai de 0 a 90 dias.`;
          return `${onde}: escolha o tipo da tarefa.`;
        }
      }
    }
  }
  return null;
}
