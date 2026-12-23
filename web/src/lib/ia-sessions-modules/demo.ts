import { ACTION_LABEL } from "../registros";
import type { Activity, Company, Interaction, User } from "../types";
import { analyzeRunWithEvaluator, orderQualityOf } from "./evaluation";
import { classifySessionIntervention } from "./summary";
import type { ExternalCallerBlock, IaMessageItem, IaRunAudit, IaSessionBlock, OrderQualityExample } from "./types";

/** Contatos de demonstração fora da lista de acesso quando não há banco conectado. */
export function buildDemoExternalCallers(companies: Company[], now = new Date()): ExternalCallerBlock[] {
  const c1 = companies[0];
  const t1 = new Date(now.getTime() - 42 * 60_000).toISOString();
  const t2 = new Date(now.getTime() - 3 * 3_600_000).toISOString();
  return [
    {
      peer: "5534998761234",
      contactName: "Roberto Manutenção (Usina)",
      lastMessageAt: t1,
      lastMessageBody: "Bom dia! Vocês têm mangueira 4SH de 1 polegada pronta entrega para colhedora Case?",
      messagesCount: 2,
      unreadCount: 2,
      matchedCompanyId: c1?.id,
      matchedCompanyName: c1?.nome ?? "Agroindustrial Rio das Pedras",
      messages: [
        {
          id: "ext-1",
          at: new Date(now.getTime() - 45 * 60_000).toISOString(),
          direction: "in",
          body: "Olá, consegui esse número com o representante de vocês.",
        },
        {
          id: "ext-2",
          at: t1,
          direction: "in",
          body: "Bom dia! Vocês têm mangueira 4SH de 1 polegada pronta entrega para colhedora Case?",
        },
      ],
    },
    {
      peer: "5516991234567",
      contactName: "Lucas (Representante Novo)",
      lastMessageAt: t2,
      lastMessageBody: "Oi! Sou o Lucas da região de Ribeirão, o Murilo pediu pra mandar mensagem aqui pra liberar meu acesso na IA.",
      messagesCount: 1,
      unreadCount: 1,
      messages: [
        {
          id: "ext-3",
          at: t2,
          direction: "in",
          body: "Oi! Sou o Lucas da região de Ribeirão, o Murilo pediu pra mandar mensagem aqui pra liberar meu acesso na IA.",
        },
      ],
    },
  ];
}

/** Fallback para visualização local quando não há sessão de WhatsApp IA gravada no Supabase. */
export function buildDemoIaSessions(input: {
  users: User[];
  interactions: Interaction[];
  activities: Activity[];
  companies: Company[];
  now?: Date;
}): IaSessionBlock[] {
  const now = input.now ?? new Date();
  const team = input.users.filter((u) => u.role === "vendedor" || u.role === "representante");

  const blocks: IaSessionBlock[] = team.map((u, idx) => {
    const mineInts = input.interactions
      .filter((i) => i.autorId === u.id && i.kind !== "cobranca")
      .sort((a, b) => b.at.localeCompare(a.at));

    const comp1 = mineInts[0]
      ? input.companies.find((c) => c.id === mineInts[0].companyId)
      : input.companies[idx % Math.max(1, input.companies.length)];
    const comp2 = input.companies[(idx + 1) % Math.max(1, input.companies.length)];

    const tNow = new Date(now.getTime() - (idx + 1) * 28 * 60_000).toISOString();
    const tPrev1 = new Date(now.getTime() - (idx + 1) * 28 * 60_000 - 4 * 60_000).toISOString();
    const tPrev2 = new Date(now.getTime() - (idx + 1) * 28 * 60_000 - 9 * 60_000).toISOString();
    const tPrev3 = new Date(now.getTime() - (idx + 1) * 28 * 60_000 - 15 * 60_000).toISOString();

    // Cenário 0: Vendedor com erro auto-corrigido pela IA Avaliadora + conversa completa
    // Cenário 1: Vendedor que mandou pedido vago e deixou pergunta da IA em aberto (Pendência da Equipe)
    // Cenário 2+: Vendedor com atendimento fluido e fechado com sucesso
    const isAutoHealedScenario = idx === 0;
    const isTeamPendingScenario = idx === 1;

    const runs: IaRunAudit[] = isAutoHealedScenario
      ? [
          {
            id: `demo-run-${u.id}-2`,
            at: tNow,
            status: "completed",
            model: "gpt-5.6-luna",
            caminho: "ferramentas",
            latencyMs: 1320,
            tokens: 940,
            pergunta: "Errou, faltou agendar a entrega do kit de teste para sexta-feira na Rio das Pedras!",
            resposta:
              "✅ Revisão automática da IA Avaliadora: criei a tarefa 'Entregar kit de teste para homologação' para sexta-feira em Agroindustrial Rio das Pedras.",
            audio: false,
            companyId: comp1?.id,
            companyName: comp1?.nome,
            gravou: ["criar_tarefa"],
            marcas: [
              "errou",
              "auto_corrigido:Tarefa 'Entregar kit de teste para homologação' criada automaticamente pela IA Avaliadora",
              "acao_corretora:criar_tarefa",
              "auto_corrigido_avisado_whatsapp",
              "regra_aprendida:Sempre que o vendedor mencionar entrega de kit com dia da semana no relato de visita, criar a tarefa correspondente na mesma rodada.",
            ],
            steps: [
              {
                stepNumber: 1,
                kind: "tool",
                toolName: "buscar_cliente",
                status: "completed",
                durationMs: 280,
                requestSummary: `busca: "${comp1?.nome ?? "Rio das Pedras"}"`,
                responseSummary: `1 empresa localizada (${comp1?.nome ?? "Agroindustrial Rio das Pedras"})`,
              },
              {
                stepNumber: 2,
                kind: "tool",
                toolName: "criar_tarefa",
                status: "completed",
                durationMs: 410,
                requestSummary: `tipo: "Visita", titulo: "Entregar kit de teste", prazo: "sexta-feira"`,
                responseSummary: `ok: true · tarefa agendada no CRM`,
              },
            ],
          },
          {
            id: `demo-run-${u.id}-1`,
            at: tPrev2,
            status: "completed",
            model: "gpt-5.6-luna",
            caminho: "ferramentas",
            latencyMs: 1480,
            tokens: 860,
            pergunta: `Acabei de sair da ${comp1?.nome ?? "Agroindustrial Rio das Pedras"}, falei com o chefe da manutenção sobre as mangueiras das 24 colhedoras Case e combinei de levar o kit de teste na sexta-feira.`,
            resposta: `✅ Visita registrada em ${comp1?.nome ?? "Agroindustrial Rio das Pedras"} com resumo da conversa na manutenção.`,
            audio: true,
            companyId: comp1?.id,
            companyName: comp1?.nome,
            gravou: ["registrar_atividade", "atualizar_cliente"],
            marcas: [],
            steps: [
              {
                stepNumber: 1,
                kind: "tool",
                toolName: "registrar_atividade",
                status: "completed",
                durationMs: 520,
                requestSummary: `tipo: "Visita", cliente: "${comp1?.nome ?? "Rio das Pedras"}"`,
                responseSummary: `ok: true · visita salva no histórico`,
              },
            ],
          },
        ]
      : isTeamPendingScenario
        ? [
            {
              id: `demo-run-${u.id}-1`,
              at: tNow,
              status: "completed",
              model: "gpt-5.6-luna",
              caminho: "ferramentas",
              latencyMs: 1180,
              tokens: 640,
              pergunta: "Falei com o comprador agora há pouco, disse que semana que vem libera o pedido.",
              resposta: `Qual é a usina/empresa desse comprador e para qual dia da semana que vem devo agendar o retorno?`,
              audio: true,
              companyId: undefined,
              gravou: [],
              marcas: ["recusado:cliente_nao_identificado"],
              steps: [
                {
                  stepNumber: 1,
                  kind: "model",
                  status: "completed",
                  durationMs: 680,
                  requestSummary: "Análise do relato de áudio sem nome de empresa",
                  responseSummary: "Solicitado nome da empresa e dia do retorno ao vendedor",
                },
              ],
            },
            {
              id: `demo-run-${u.id}-0`,
              at: tPrev3,
              status: "completed",
              model: "gpt-5.6-luna",
              caminho: "ferramentas",
              latencyMs: 1290,
              tokens: 790,
              pergunta: `Liguei na ${comp2?.nome ?? "Usina Santa Helena"} para o Marcos, confirmei medidas dos terminais e agendei visita técnica para quinta-feira às 09h.`,
              resposta: `✅ Ligação registrada em ${comp2?.nome ?? "Usina Santa Helena"} · 📅 Visita técnica agendada para quinta-feira às 09:00.`,
              audio: false,
              companyId: comp2?.id,
              companyName: comp2?.nome,
              gravou: ["registrar_atividade", "criar_tarefa"],
              marcas: [],
              steps: [
                {
                  stepNumber: 1,
                  kind: "tool",
                  toolName: "registrar_atividade",
                  status: "completed",
                  durationMs: 490,
                  requestSummary: `tipo: "Ligação", proximo_passo: "Visita técnica quinta 09h"`,
                  responseSummary: `ok: true · atividade e tarefa gravadas`,
                },
              ],
            },
          ]
        : [
            {
              id: `demo-run-${u.id}-1`,
              at: tNow,
              status: "completed",
              model: "gpt-5.6-luna",
              caminho: "ferramentas",
              latencyMs: 1250,
              tokens: 780,
              pergunta: `Visitei a ${comp1?.nome ?? "Usina Boa Vista"}, apresentei a linha de mangueiras 4SH para o supervisor agrícola e agendei retorno para segunda-feira.`,
              resposta: `✅ Visita registrada em ${comp1?.nome ?? "Usina Boa Vista"} · 📅 Retorno agendado para segunda-feira.`,
              audio: idx % 2 === 0,
              companyId: comp1?.id,
              companyName: comp1?.nome,
              gravou: ["registrar_atividade", "criar_tarefa"],
              marcas: [],
              steps: [
                {
                  stepNumber: 1,
                  kind: "tool",
                  toolName: "registrar_atividade",
                  status: "completed",
                  durationMs: 430,
                  requestSummary: `tipo: "Visita", cliente: "${comp1?.nome ?? "Usina Boa Vista"}"`,
                  responseSummary: `ok: true · visita e retorno gravados`,
                },
              ],
            },
          ];

    for (const r of runs) {
      r.orderQuality = orderQualityOf(r);
      r.evaluator = analyzeRunWithEvaluator(r, r.companyName);
    }

    const messages: IaMessageItem[] = isAutoHealedScenario
      ? [
          {
            id: `m-${u.id}-1`,
            at: tPrev2,
            direction: "in",
            body: runs[1].pergunta,
            audio: true,
          },
          {
            id: `m-${u.id}-2`,
            at: tPrev1,
            direction: "out",
            body: runs[1].resposta,
            gravou: ["registrar_atividade", "atualizar_cliente"],
          },
          {
            id: `m-${u.id}-3`,
            at: tNow,
            direction: "in",
            body: runs[0].pergunta,
            audio: false,
          },
          {
            id: `m-${u.id}-4`,
            at: tNow,
            direction: "out",
            body: runs[0].resposta,
            gravou: ["criar_tarefa"],
            fromEvaluator: true,
          },
        ]
      : isTeamPendingScenario
        ? [
            {
              id: `m-${u.id}-0a`,
              at: tPrev3,
              direction: "in",
              body: runs[1].pergunta,
            },
            {
              id: `m-${u.id}-0b`,
              at: tPrev3,
              direction: "out",
              body: runs[1].resposta,
              gravou: ["registrar_atividade", "criar_tarefa"],
            },
            {
              id: `m-${u.id}-1`,
              at: tNow,
              direction: "in",
              body: runs[0].pergunta,
              audio: true,
            },
            {
              id: `m-${u.id}-2`,
              at: tNow,
              direction: "out",
              body: runs[0].resposta,
              actionPending: true,
            },
          ]
        : [
            {
              id: `m-${u.id}-1`,
              at: tNow,
              direction: "in",
              body: runs[0].pergunta,
              audio: idx % 2 === 0,
            },
            {
              id: `m-${u.id}-2`,
              at: tNow,
              direction: "out",
              body: runs[0].resposta,
              gravou: ["registrar_atividade", "criar_tarefa"],
            },
          ];

    const diag = classifySessionIntervention({ runs, messages, nowMs: now.getTime() });

    const goodOrderExamples: OrderQualityExample[] = [];
    const badOrderExamples: OrderQualityExample[] = [];
    for (const r of runs) {
      if (!r.orderQuality) continue;
      const ex: OrderQualityExample = {
        id: r.id,
        at: r.at,
        question: r.pergunta,
        audio: r.audio,
        companyName: r.companyName,
        grade: r.orderQuality.grade,
        score: r.orderQuality.score,
        missing: r.orderQuality.missing,
        outcome:
          r.gravou.length > 0
            ? `Gravou: ${r.gravou.map((g) => ACTION_LABEL[g] ?? g).join(", ")}`
            : r.evaluator?.autoHealed
              ? "Auto-corrigido pela IA Avaliadora"
              : "Ficou pendente de complemento do vendedor",
      };
      if (r.orderQuality.grade === "completo") {
        goodOrderExamples.push(ex);
      } else {
        badOrderExamples.push(ex);
      }
    }

    const companiesMentioned = [
      ...(comp1 ? [{ id: comp1.id, nome: comp1.nome }] : []),
      ...(isTeamPendingScenario && comp2 && comp2.id !== comp1?.id
        ? [{ id: comp2.id, nome: comp2.nome }]
        : []),
    ];

    const topicsSummary = isAutoHealedScenario
      ? `Visita técnica em ${comp1?.nome ?? "Agroindustrial Rio das Pedras"} (24 colhedoras Case) + entrega de kit de teste agendada após auto-correção da IA Avaliadora.`
      : isTeamPendingScenario
        ? `Ligação concluída em ${comp2?.nome ?? "Usina Santa Helena"} e 1 relato em aberto aguardando ${u.short} informar qual é a usina do comprador.`
        : `Visita de apresentação e agendamento de retorno em ${comp1?.nome ?? "Usina Boa Vista"}.`;

    return {
      id: `demo-session-${u.id}`,
      sellerId: u.id,
      sellerName: u.name,
      sellerShort: u.short,
      phone: u.phone || "",
      status: "active",
      attendant:
        diag.autoHealedCount > 0
          ? "IA Avaliadora (Auto-corrigido)"
          : diag.level === "intervencao"
            ? "IA Avaliadora / Gestor"
            : "Agente Tawper IA",
      modelLabel: "gpt-5.6-luna",
      intervention: diag.level,
      interventionReasons: diag.reasons,
      messagesTotal: messages.length,
      messagesFromSeller: messages.filter((m) => m.direction === "in").length,
      messagesFromIa: messages.filter((m) => m.direction === "out").length,
      audioCount: runs.filter((r) => r.audio).length,
      writesCount: diag.writesCount,
      consultsCount: diag.consultsCount,
      errorsCount: diag.errorsCount,
      pendingActionsCount: diag.pendingActionsCount,
      iaScorePct: diag.iaScorePct,
      avgLatencyMs: diag.avgLatencyMs,
      lastActivityAt: tNow,
      lastQuestion: runs[0].pergunta,
      lastReply: runs[0].resposta,
      lastGravou: runs[0].gravou,
      runs,
      messages,
      conversationState: diag.conversationState,
      pendingOwner: diag.pendingOwner,
      fluencyScorePct: diag.fluencyScorePct,
      turnsPerClosure: diag.turnsPerClosure,
      disconnectionsCount: diag.disconnectionsCount,
      topicsSummary,
      companiesMentioned,
      sellerOrderScorePct: diag.sellerOrderScorePct,
      goodOrderExamples,
      badOrderExamples,
      autoHealedCount: diag.autoHealedCount,
      evaluatorSummary: runs[0].evaluator,
    };
  });

  const weight = { intervencao: 0, atencao: 1, normal: 2, revisado: 3 };
  return blocks.sort(
    (a, b) => weight[a.intervention] - weight[b.intervention] || b.lastActivityAt.localeCompare(a.lastActivityAt),
  );
}
