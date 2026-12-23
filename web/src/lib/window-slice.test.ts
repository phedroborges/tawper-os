import { describe, expect, it } from "vitest";
import { CARTEIRA_PAGE_SIZE, clampVisibleCount, nextVisibleCount, remainingCount } from "./window-slice";

describe("window-slice (Carteira progressiva)", () => {
  it("inicia limitado ao tamanho da página quando há mais itens e respeita listas menores", () => {
    expect(clampVisibleCount(CARTEIRA_PAGE_SIZE, 528)).toBe(50);
    expect(clampVisibleCount(CARTEIRA_PAGE_SIZE, 12)).toBe(12);
    expect(clampVisibleCount(CARTEIRA_PAGE_SIZE, 0)).toBe(0);
  });

  it("incrementa em lotes fixos sem ultrapassar o total", () => {
    expect(nextVisibleCount(50, 528)).toBe(100);
    expect(nextVisibleCount(500, 528)).toBe(528);
    expect(nextVisibleCount(528, 528)).toBe(528);
    expect(nextVisibleCount(0, 0)).toBe(0);
  });

  it("calcula quantos itens restam carregar", () => {
    expect(remainingCount(50, 528)).toBe(478);
    expect(remainingCount(528, 528)).toBe(0);
    expect(remainingCount(600, 528)).toBe(0);
  });
});
