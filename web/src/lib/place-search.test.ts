import { describe, expect, it } from "vitest";
import { combinaComNome, juntarLocais, type PlaceHit } from "./place-search";

const hit = (nome: string, lat: number, extra: Partial<PlaceHit> = {}): PlaceHit => ({ nome, endereco: "", lat, lng: -48.3, uf: "SP", cidade: "Jaboticabal", ...extra });

describe("local pelo nome", () => {
  it("só aceita lugar com o nome próprio digitado", () => {
    expect(combinaComNome("Usina São Martinho", "Usina São Martinho, Pradópolis")).toBe(true);
    expect(combinaComNome("Fazenda Santa Rita", "Santa Rita - Lusitânia")).toBe(true);
    expect(combinaComNome("Usina São Martinho", "Usina São João")).toBe(false);
    expect(combinaComNome("Fazenda Santa Rita", "Fazenda Santa Helena")).toBe(false);
    // Nome só com palavras comuns ainda pode ser procurado.
    expect(combinaComNome("Usina Santa", "Usina Santa Fé")).toBe(true);
  });

  it("tira repetido, ponto inválido e centro do país", () => {
    const found = juntarLocais("Fazenda Santa Rita", [
      hit("Fazenda Santa Rita", -21.2), hit("Santa Rita", -21.2005), hit("Fazenda Santa Rita", 0, { lng: 0 }), hit("Santa Rita", -14.235004, { lng: -51.92528 }),
    ]);
    expect(found).toHaveLength(1);
  });

  it("põe a cidade informada primeiro e só sai da UF se não houver nada nela", () => {
    const hits = [hit("Santa Rita GO", -17, { uf: "GO", cidade: "Rio Verde" }), hit("Santa Rita A", -22, { cidade: "Assis" }), hit("Santa Rita B", -21.2)];
    expect(juntarLocais("Santa Rita", hits, { cidade: "Jaboticabal", uf: "SP" }).map((h) => h.nome)).toEqual(["Santa Rita B", "Santa Rita A"]);
    expect(juntarLocais("Santa Rita", hits, { uf: "MG" })).toHaveLength(3);
  });
});
