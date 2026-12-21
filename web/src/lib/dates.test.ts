import { describe, expect, it } from "vitest";
import { fmtDate, fmtDateShort, inPeriod, periodError, presetPeriod, weekdayName } from "./dates";

it("conta os dias civis incluindo hoje, em São Paulo", () => {
  const now = new Date("2026-12-19T02:59:59Z");
  expect(presetPeriod("30", now)).toEqual({ from: "2026-11-19", to: "2026-12-18" });
  expect(presetPeriod("90", now)).toEqual({ from: "2026-09-20", to: "2026-12-18" });
  expect(presetPeriod("mes_passado", new Date("2024-03-01T03:00Z")).to).toBe("2024-02-29");
});
it("respeita um dia, limites abertos e rejeita períodos inválidos", () => {
  const p = { from: "2026-12-18", to: "2026-12-18" };
  expect(inPeriod("2026-12-19T02:59:59Z", p)).toBe(true);
  expect(inPeriod("2026-12-19T03:00:00Z", p)).toBe(false);
  expect(inPeriod("2026-12-19", { ...p, to: "" })).toBe(true);
  expect(periodError({ ...p, from: "2026-12-20" })).toBeTruthy();
  expect(inPeriod("2026-12-18", { ...p, from: "2026-02-29" })).toBe(false);
});

describe("data sem horário (planned_date)", () => {
  it("mostra o próprio dia, não o anterior", () => {
    expect(fmtDateShort("2026-12-22")).toBe("22/12");
    expect(fmtDate("2026-12-22")).toBe("22/12/2026");
    expect(weekdayName("2026-12-22")).toBe(weekdayName(new Date(2026, 11, 22, 12).toISOString()));
  });
});

describe("prazo de tarefa em dia útil", () => {
  it("passa sábado, domingo e feriado fixo para o próximo dia útil", async () => {
    const { relUtil } = await import("./dates");
    const domingo = new Date(2026, 11, 20, 15); // domingo 20/12/2026
    expect(new Date(relUtil(7, 9, 0, domingo)).getDate()).toBe(28); // 27/12 é domingo → segunda 28
    expect(new Date(relUtil(1, 9, 0, domingo)).getDate()).toBe(21); // segunda já é útil
    expect(new Date(relUtil(5, 9, 0, domingo)).getDate()).toBe(28); // 25/12 feriado, 26 sábado → 28
    expect(new Date(relUtil(0, 9, 0, domingo)).getDay()).toBe(1); // hoje domingo → segunda
  });
});
