import { expect, it } from "vitest";
import { cadastroOf, hasRegistrationPhone } from "./cadastro";
import { classeOf, compareOwner } from "./carteira";
import { cadastroOfCompany, companiesWithPhone } from "./selectors";
import type { Company, Contact } from "./types";

const c = { id: "a", cnpj: "11222333000181", cidade: "Londrina", uf: "PR", latitude: -23, longitude: -51, ramo: "Agrícola", compra: "Não", potencialMensal: 10000, rotaIds: ["1", "2"] } as Company;
it("cada requisito ausente bloqueia a proposta sem alterar o cadastro", () => {
  expect(cadastroOf(c,true)).toMatchObject({ done: 8, total: 8, complete: true });
  for (const patch of [{cnpj: ""}, {cidade: ""}, {geoPrecisao: "cidade"}, {ramo: ""}, {compra: "Não sei"}, {potencialMensal: 0}, {rotaIds: []}]) {
    expect(cadastroOf({...c,...patch}, true)).toMatchObject({ done: 7, complete: false });
  }
  expect(cadastroOf(c, false).done).toBe(7);
  expect(cadastroOf(c,true, ["Londrina"]).checks.cidade).toBe(false);
});
it("a validação em lote e a de ficha concordam sobre telefones antigos e inativos", () => {
  for (const ativo of [true,false]) for (const whatsapp of ["", "123", "(43) 3333-9999", "5543999991234"]) {
    const d = { contacts: [{ativo, whatsapp, companyId: "a"} as Contact] };
    expect(cadastroOfCompany(d,c,companiesWithPhone(d))).toEqual(cadastroOfCompany(d,c));
    expect(cadastroOfCompany(d,c).complete).toBe(ativo && hasRegistrationPhone(whatsapp));
  }
});
it("potencial ausente não é C e limites são inclusivos", () => {
  expect([0, NaN, Infinity, 9999, 10000, 49999, 50000].map(v => classeOf(v))).toEqual([undefined,undefined,undefined,"C","B","B","A"]);
});

it("ordena por responsável em pt-BR, desempata por ID e deixa ausentes ao fim nos dois sentidos", () => {
  const names = new Map([["1","Ágata"],["2","Bruno"],["3","Agata"]]);
  const rows = ["4","2","3","1","1"].map((ownerId,index) => ({ ownerId, id:String(index) }));
  const ids = (dir:number) => [...rows].sort((a,b) => compareOwner(a,b,names,dir)).map(r => r.id);
  expect(ids(1)).toEqual(["3","4","2","1","0"]);
  expect(ids(-1)).toEqual(["1","3","4","2","0"]);
});

it("exige um par de coordenadas válido sem alterar o cadastro antigo", () => {
  for (const patch of [{longitude: undefined}, {longitude: 181}, {latitude: -91}, {latitude: 0, longitude: 0}])
    expect(cadastroOf({...c, ...patch}, true).checks.local).toBe(false);
  expect(cadastroOf(c, true).checks.local).toBe(true);
});
