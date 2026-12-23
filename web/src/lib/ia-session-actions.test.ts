import { afterEach, describe, expect, it, vi } from "vitest";
import { autoEvaluateNotice, sendIaSessionAction } from "./ia-session-actions";

const reply = (status: number, body: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })));

afterEach(() => vi.unstubAllGlobals());

describe("envios do Atendimento IA", () => {
  it("só dá certo quando o servidor confirma", async () => {
    reply(200, { ok: true, learnedRules: [] });
    expect(await sendIaSessionAction({ action: "toggle_rule" })).toEqual({ ok: true, data: { ok: true, learnedRules: [] } });
  });

  it("mostra o motivo da recusa", async () => {
    reply(500, { ok: false, error: "Não foi possível gravar a ação no atendimento." });
    expect(await sendIaSessionAction({ action: "resolve" })).toEqual({ ok: false, error: "Não foi possível gravar a ação no atendimento." });
    reply(403, { error: "Só gestor." });
    expect(await sendIaSessionAction({ action: "resolve" })).toEqual({ ok: false, error: "Só gestor." });
  });

  it("resposta que não confirma a gravação conta como erro", async () => {
    reply(200, "<html>proxy</html>");
    expect(await sendIaSessionAction({ action: "save_rule" })).toMatchObject({ ok: false });
    reply(200, { ok: false });
    expect(await sendIaSessionAction({ action: "save_rule" })).toMatchObject({ ok: false });
  });

  it("queda de rede vira erro, não exceção", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await sendIaSessionAction({ action: "authorize_caller" })).toMatchObject({ ok: false, error: expect.stringContaining("Sem resposta do servidor") });
  });
});

describe("aviso da auto-correção", () => {
  it("sem gravação, diz que nada foi corrigido e por quê", () => {
    expect(autoEvaluateNotice("Fernando", { corrigiu: [], motivo: "A IA não respondeu." })).toEqual({
      text: "Nada foi corrigido no atendimento de Fernando.", tone: "warn", sub: "A IA não respondeu.",
    });
    expect(autoEvaluateNotice("Fernando", undefined).tone).toBe("warn");
  });

  it("com gravação, lista só o que foi gravado", () => {
    const notice = autoEvaluateNotice("Fernando", { corrigiu: ["criar_tarefa"], marcado: true });
    expect(notice).toEqual({ text: "Atendimento de Fernando corrigido pela IA Avaliadora.", tone: "ai", sub: "Gravado no CRM: tarefa criada." });
    expect(autoEvaluateNotice("Fernando", { corrigiu: ["criar_tarefa"], marcado: true, learnedRuleCreated: "x" }).sub).toContain("Regra preventiva");
    expect(autoEvaluateNotice("Fernando", { corrigiu: ["criar_tarefa"], marcado: false })).toMatchObject({ tone: "warn", sub: expect.stringContaining("não ficou marcado") });
  });
});
