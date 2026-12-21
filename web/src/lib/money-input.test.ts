import { describe, expect, it } from "vitest";
import { formatMoneyInput, parseMoneyInput } from "./money-input";

describe("parseMoneyInput", () => {
  it("entende milhar com ponto e centavos com vírgula", () => {
    expect(parseMoneyInput("49.999,99")).toBe(49999.99);
    expect(parseMoneyInput("49999,99")).toBe(49999.99);
    expect(parseMoneyInput("30.000,00")).toBe(30000);
    expect(parseMoneyInput("R$ 2.400.000")).toBe(2400000);
    expect(parseMoneyInput("1500")).toBe(1500);
    expect(parseMoneyInput("10,5")).toBe(10.5);
  });

  it("não converte formatos ambíguos, sinal ou centavos excedentes", () => {
    for (const raw of ["49999.99", "-100,50", "49,999", "1.0.0", "1,234.56", "1 2", "1.2", "1000000000000"]) {
      expect(parseMoneyInput(raw)).toBeNull();
    }
    expect(parseMoneyInput("0,00")).toBe(0);
  });
  it("aceita o texto no meio da digitação", () => {
    expect(parseMoneyInput("49.999,")).toBe(49999);
    expect(parseMoneyInput(",5")).toBe(0.5);
  });

  it("recusa vazio e texto inválido", () => {
    expect(parseMoneyInput("")).toBeNull();
    expect(parseMoneyInput("abc")).toBeNull();
    expect(parseMoneyInput("1,2,3")).toBeNull();
  });
});

describe("formatMoneyInput", () => {
  it("mostra inteiro sem centavos e fração com duas casas", () => {
    expect(formatMoneyInput(30000)).toBe("30.000");
    expect(formatMoneyInput(49999.9)).toBe("49.999,90");
    expect(formatMoneyInput(0)).toBe("0");
    expect(formatMoneyInput(undefined)).toBe("");
  });
});
