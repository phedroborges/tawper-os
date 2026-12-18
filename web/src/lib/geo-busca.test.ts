import { describe, expect, it } from "vitest";
import { cidadesDoCadastro, mesmaCidade, nomeBuscavelSemCidade } from "./geo-busca";

describe("localização automática", () => {
  it("tira a UF do fim da cidade e separa duas cidades", () => {
    expect(cidadesDoCadastro("Maringá - Pr", "PR")).toEqual(["Maringá"]);
    expect(cidadesDoCadastro("Bauru / Pederneiras", "SP")).toEqual(["Bauru", "Pederneiras"]);
    expect(cidadesDoCadastro("Mirassol D'Oeste", "MT")).toEqual(["Mirassol D'Oeste"]);
    expect(cidadesDoCadastro("Es", "ES")).toEqual([]);
    expect(cidadesDoCadastro(null, "SP")).toEqual([]);
  });

  it("compara cidade sem acento e sem de/do/da, mas não confunde cidades", () => {
    expect(mesmaCidade("Cachoeiro Itapemirim", "Cachoeiro de Itapemirim")).toBe(true);
    expect(mesmaCidade("Agua Boa", "Água Boa")).toBe(true);
    expect(mesmaCidade("Rio Verde", "Lucas do Rio Verde")).toBe(false);
    expect(mesmaCidade("", "")).toBe(false);
  });

  it("sem cidade, recusa nome curto demais para procurar", () => {
    expect(nomeBuscavelSemCidade("APA")).toBe(false);
    expect(nomeBuscavelSemCidade("Marta")).toBe(false);
    expect(nomeBuscavelSemCidade("J.O LTDA")).toBe(false);
    expect(nomeBuscavelSemCidade("USINA PETRIBU S/A")).toBe(true);
  });
});
