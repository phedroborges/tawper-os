import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  toolsOn: vi.fn(() => true),
  runTool: vi.fn(),
  send: vi.fn(),
  append: vi.fn(),
  update: vi.fn(),
  filters: [] as unknown[][],
  rows: { data: [] as unknown[], error: null as { message: string } | null },
  updateError: null as { message: string } | null,
}));

vi.mock("@/lib/supabase/admin", () => ({
  TAWPER_ORG_ID: "org",
  getSupabaseAdmin: () => ({
    from: () => {
      let updating = false;
      const query = {
        select: () => query,
        order: () => query,
        limit: () => query,
        eq: (...args: unknown[]) => { mocks.filters.push(args); return query; },
        update: (value: unknown) => { updating = true; mocks.update(value); return query; },
        maybeSingle: async () => ({ data: { id: RUN, output_summary: { gravou: [], marcas: ["errou"] } }, error: null }),
        then: (done: (value: unknown) => unknown) => done(updating ? { error: mocks.updateError } : mocks.rows),
      };
      return query;
    },
  }),
}));
vi.mock("@/server/auth/team", () => ({ supabaseOn: () => true }));
vi.mock("@/server/crm", () => ({ loadCrmSnapshot: vi.fn(async () => ({ users: [], companies: [] })) }));
vi.mock("../agent", () => ({ agentToolsEnabled: mocks.toolsOn, runToolAgent: mocks.runTool }));
vi.mock("./learned-rules", () => ({ appendLearnedRule: mocks.append }));
vi.mock("./stevo", () => ({ sendWhatsAppAgentText: mocks.send }));

import { evaluateAndAutoHealRun, evaluateSessionById, sessionRunsFilter } from "./evaluator";

const RUN = "11111111-1111-4111-8111-111111111111";
const PROFILE = "22222222-2222-4222-8222-222222222222";
const heal = (over: Partial<Parameters<typeof evaluateAndAutoHealRun>[0]> = {}) =>
  evaluateAndAutoHealRun({
    runId: RUN,
    actor: { id: PROFILE, short: "Fernando" } as User,
    senderPhone: "5534999990001",
    question: "Visitei a Usina Santa Helena, retorno sexta",
    reply: "Registrado",
    gravou: [],
    marcas: ["errou"],
    feltByTeam: true,
    ...over,
  });

function expectNothingClaimed(result: Awaited<ReturnType<typeof heal>>) {
  expect(result.corrigiu).toEqual([]);
  expect(result.motivo).toBeTruthy();
  expect(result.report.autoHealed).toBe(false);
  expect(result.learnedRuleCreated).toBeUndefined();
  expect(mocks.send).not.toHaveBeenCalled();
  expect(mocks.append).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  mocks.toolsOn.mockReturnValue(true);
  mocks.append.mockResolvedValue({ id: "rule-1" });
  mocks.filters.length = 0;
  mocks.rows = { data: [], error: null };
  mocks.updateError = null;
});

describe("IA Avaliadora sem gravação", () => {
  it("a IA respondeu mas não gravou: não marca, não cria regra e não avisa", async () => {
    mocks.runTool.mockResolvedValue({ gravou: [], texto: "Qual cliente?" });
    const result = await heal();
    expectNothingClaimed(result);
    expect(result.motivo).toContain("Qual cliente?");
  });

  it("não usa o que a primeira tentativa gravou como se fosse correção", async () => {
    mocks.runTool.mockResolvedValue({ gravou: [], texto: "" });
    expectNothingClaimed(await heal({ gravou: ["registrar_atividade"] }));
  });

  it("modelo fora do ar, erro, ferramentas desligadas ou vendedor desconhecido", async () => {
    mocks.runTool.mockResolvedValue(null);
    expectNothingClaimed(await heal());
    mocks.runTool.mockRejectedValue(new Error("caiu"));
    expectNothingClaimed(await heal());
    expectNothingClaimed(await heal({ actor: undefined }));
    mocks.toolsOn.mockReturnValue(false);
    expectNothingClaimed(await heal());
  });
});

describe("IA Avaliadora com gravação", () => {
  beforeEach(() => mocks.runTool.mockResolvedValue({ gravou: ["criar_tarefa", "criar_tarefa"], texto: "📅 Tarefa criada" }));

  it("marca, cria a regra e avisa só o que foi gravado", async () => {
    const result = await heal();
    expect(result).toMatchObject({ corrigiu: ["criar_tarefa"], marcado: true, report: { autoHealed: true, autoHealNotifiedWhatsapp: true } });
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.send.mock.calls[0][1]).toContain("(tarefa criada)");
    expect(mocks.update.mock.calls[0][0].output_summary.gravou).toEqual(["criar_tarefa"]);
  });

  it("regra, aviso ou marca que falharam não são dados como feitos", async () => {
    mocks.append.mockRejectedValue(new Error("sem banco"));
    mocks.send.mockRejectedValue(new Error("Stevo fora"));
    mocks.updateError = { message: "recusado" };
    const result = await heal();
    expect(result).toMatchObject({ corrigiu: ["criar_tarefa"], marcado: false, report: { autoHealNotifiedWhatsapp: false } });
    expect(result.learnedRuleCreated).toBeUndefined();
    expect(result.report.learnedRuleText).toBeUndefined();
  });
});

describe("escolha do atendimento", () => {
  it("bloco sem sessão busca só os atendimentos daquele vendedor", async () => {
    expect(sessionRunsFilter(`profile-${PROFILE}`)).toEqual({ column: "actor_profile_id", value: PROFILE });
    expect(sessionRunsFilter(RUN)).toEqual({ column: "session_id", value: RUN });
    expect(await evaluateSessionById(`profile-${PROFILE}`)).toBeNull();
    expect(mocks.filters).toContainEqual(["actor_profile_id", PROFILE]);
  });

  it("id desconhecido não pega o atendimento de outra pessoa", async () => {
    expect(await evaluateSessionById("qualquer")).toBeNull();
    expect(mocks.filters).toEqual([]);
  });

  it("erro de consulta não vira 'sem atendimento'", async () => {
    mocks.rows = { data: [], error: { message: "timeout" } };
    await expect(evaluateSessionById(RUN)).rejects.toThrow("timeout");
  });
});
