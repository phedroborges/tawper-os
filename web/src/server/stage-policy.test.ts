import { expect, it } from "vitest";
import { dealRisks, isStagnant, type Data } from "@/lib/selectors";
import type { Deal } from "@/lib/types";
import { checklistFromRequirements } from "@/lib/crm-map";
import { validateTransition } from "./stage-policy";

it("duas etapas históricas, uma coluna, sem inventar confirmações", () => {
  for (const stage of ["apresentacao_empresa","apresentacao_tecnica"]) {
    expect(validateTransition("aquisicao",stage,"cadastro",{}).map(c => c.id)).toEqual(["apresentacao_realizada","interesse_tecnico"]);
    expect(() => validateTransition("aquisicao",stage,"homologacao",{})).toThrow();
    expect(() => validateTransition("aquisicao",stage,"lead",{})).toThrow();
  }
  const checks = checklistFromRequirements([{ key:"presentation_done",isMet:true },{key:"interest_confirmed",isMet:false}]);
  expect(checks.apresentacao_realizada).toBe(true);
  expect(checks.interesse_tecnico).toBeUndefined();
  expect(checks.technical_need).toBeUndefined();
});

it("considera a configuração vigente sem modificar regras de outras sessões", () => {
  const criteria = validateTransition("aquisicao","apresentacao","cadastro",{
    "aquisicao:apresentacao":{ removidos:["interesse_tecnico"],extras:[{id:"e1",label:"Novo critério"}] },
  });
  expect(criteria.map(c => c.id)).toEqual(["apresentacao_realizada","e1"]);
  expect(validateTransition("aquisicao","apresentacao","cadastro",{}).at(-1)?.id).toBe("interesse_tecnico");
});

it("prazo de 21 dias, dependências e espera", () => {
  const deal = { status:"aberta",companyId:"c",stageEnteredAt:"2026-01-01T12:00Z",stageId:"apresentacao",funnel:"aquisicao" } as Deal;
  const now = new Date("2026-01-23T12:00Z");
  expect(isStagnant(deal,new Date("2026-01-22T12:00Z"))).toBe(false);
  expect(isStagnant(deal,now)).toBe(true);
  const data = { companies:[{id:"c",status:"ativa"},{id:"i"}], activities:[] } as unknown as Data;
  expect(dealRisks(data,deal,now)).toEqual(["Sem próximo passo","Etapa acima do prazo"]);
  data.companies[0].influenciadoraId="i";
  expect(dealRisks(data,deal,now)).toEqual(["Sem próximo passo"]);
  data.companies[0].status="espera";
  expect(dealRisks(data,deal,now)).toEqual([]);
});
