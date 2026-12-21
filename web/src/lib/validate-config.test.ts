import { it, expect } from "vitest";
import { validateConfig } from "./validate-config";
import { DEFAULT_PROPOSAL_STANDARD as standard, stageRuleKey } from "./config";
import { FUNNELS } from "./constants";

it("configuração da carteira exige limites estritos e prazo inteiro", () => {
  const cfg = { classeA: 50000, classeB: 10000, focoDias: 15 };
  expect(validateConfig("carteira",cfg)).toBeNull();
  for (const v of [null, {}, { ...cfg,classeA:10000 },{ ...cfg,classeB:0 },{ ...cfg,focoDias:1.1 },{ ...cfg,classeA:Infinity }]) {
    expect(validateConfig("carteira",v)).toBeTruthy();
  }
});
it("padrões comerciais precisam pertencer às listas", () => {
  expect(validateConfig("proposalStandard", standard)).toBeNull();
  for (const patch of [{validadeDias:0},{opcoesEntrega:[]},{frete:"fora"},{condicoesPagamento:[]}]) {
    expect(validateConfig("proposalStandard",{...standard,...patch})).toBeTruthy();
  }
});
it("valida o tipo e o prazo de tarefas, requisitos adicionais e etapas reais", () => {
  const stage = Object.values(FUNNELS)[0].stages[0];
  const id = stageRuleKey(stage.funnel, stage.id);
  const task = { titulo:"Visitar", tipo:"Visita", prazoDias: 0 };
  expect(validateConfig("stageRules",{[id]:{limiteDias:21,tarefas:[task]}})).toBeNull();
  for (const v of [{limiteDias:0},{removidos:["sem-id"]},{extras:[{}]},{tarefas:[{...task,titulo:" "}]}]) {
    expect(validateConfig("stageRules",{[id]:v})).toBeTruthy();
  }
  // A mensagem diz a etapa e a tarefa com problema.
  expect(validateConfig("stageRules",{[id]:{tarefas:[task,{...task,titulo:" "}]}})).toBe(`${stage.nome}, tarefa 2: dê um título à tarefa.`);
  expect(validateConfig("stageRules",{[id]:{tarefas:[{...task,prazoDias:91}]}})).toBe(`${stage.nome}, tarefa 1 ("Visitar"): o prazo vai de 0 a 90 dias.`);
  const rule = { exigeResultado:false,exigeProximo:true,proximoPrazoDias:90 };
  expect(validateConfig("activityRules",{Visita:rule})).toBeNull();
  expect(validateConfig("activityRules",{Visita:{...rule,proximoPrazoDias:91}})).toBeTruthy();
  expect(validateConfig("activityRules",{OutroTipo:rule})).toBeTruthy();
});
