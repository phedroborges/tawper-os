import { describe, expect, it } from "vitest";
import { conferirLinhas, dataDaPlanilha, linhasDaPlanilha, valorDaPlanilha } from "./sales-import";

const rows = [
  ["Código da empresa *", "Nome da empresa (automático)", "Data da venda *", "Valor (R$) *", "O que foi vendido *", "Vendedor *", "Conferência (automática)"],
  ["O mesmo código da aba Empresas (ex.: E001).", "Não preencha.", "Uma linha por venda.", "Total da venda.", "Ex.: Kit", "", ""],
  ["EX02", "Agro Modelo Serviços (fictícia)", "45730", "22400", "Primeira compra", "Nilton", "OK"],
  ["TW-0081", "WOODS SOLUCOES EM CORTES", "46023", "1.250,50", "Mangueiras", "Douglas", ""],
  ["", "Fazenda Boa Vista", "10/01/2026", "800", "Terminais", "Fulano", ""],
  ["", "", "", "", "", "", ""],
];

describe("importação da aba Vendas", () => {
  it("datas e valores da planilha", () => {
    expect(dataDaPlanilha("45730")).toBe("2025-03-14");
    expect(dataDaPlanilha("10/01/2026")).toBe("2026-01-10");
    expect(dataDaPlanilha("31/02/2026")).toBeUndefined();
    expect(valorDaPlanilha("1.250,50")).toBe(1250.5);
    expect(valorDaPlanilha("R$ 22400")).toBe(22400);
    expect(valorDaPlanilha("0")).toBeUndefined();
  });

  it("pula cabeçalho, instrução e linha vazia; confere empresa, vendedor e exemplo", () => {
    const brutas = linhasDaPlanilha(rows);
    expect(brutas.map((b) => b.codigo || b.nome)).toEqual(["EX02", "TW-0081", "Fazenda Boa Vista"]);
    const empresas = [{ id: "e1", codigo: "TW-0081", nome: "WOODS SOLUCOES EM CORTES" }, { id: "e2", codigo: "TW-0100", nome: "Fazenda Boa Vista" }];
    const pessoas = [{ id: "p1", nome: "Douglas Ferreira", short: "Douglas" }, { id: "p2", nome: "Nilton", short: "Nilton" }];
    const [ex, ok, semVendedor] = conferirLinhas(brutas, empresas, pessoas, new Set());
    expect(ex.status).toBe("exemplo");
    expect(ok).toMatchObject({ status: "ok", companyId: "e1", sellerId: "p1", data: "2026-01-01", valor: 1250.5 });
    expect(semVendedor.companyId).toBe("e2");
    expect(semVendedor.status).toBe("erro");
    // importada de novo: duplicada
    const again = conferirLinhas(brutas, empresas, pessoas, new Set([ok.ref]));
    expect(again[1].status).toBe("duplicada");
  });
});

it("mantém o valor brasileiro e rejeita data ou agrupamento inválido", () => {
  expect(valorDaPlanilha("R$ 22.400")).toBe(22400);
  expect(valorDaPlanilha("1.234.567,89")).toBe(1234567.89);
  expect(valorDaPlanilha("123.45")).toBe(123.45);
  for(const value of ["1.2.3,45","1e5","1234,567","12,00abc"]) expect(valorDaPlanilha(value)).toBeUndefined();
  for(const day of ["01/13/2026","2026-01-02abc","01/01/26xyz"]) expect(dataDaPlanilha(day)).toBeUndefined();
  expect(() => linhasDaPlanilha([["Empresa","Valor"]])).toThrow();
});
it("duas empresas encontradas pelo nome com a mesma venda não colidem entre si", () => {
  const company = (nome:string) => ({id:nome,codigo:"C-"+nome,nome});
  const row = (nome:string) => ({linha:2,codigo:"",nome,data:"02/01/2025",valor:"1.000",vendedor:"Ana",descricao:"Peça"});
  const results = conferirLinhas([row("A"),row("B"),row("A"),row("C")],[company("A"),company("B"),company("C"),company("C")],[{id:"1",nome:"Ana",short:"Ana"}],new Set());
  expect(results.map(r=>r.status)).toEqual(["ok","ok","duplicada","erro"]);
});
