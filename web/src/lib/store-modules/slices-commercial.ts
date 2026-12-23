import { storedWhatsApp } from "../br-ids";
import { FUNNELS, getStage, stageIndex } from "../constants";
import { stageKeyToUi } from "../crm-map";
import { fmtDateShort, rel, relUtil } from "../dates";
import { missingCriteria } from "../selectors";
import type { Activity, Conversation, Deal, Message, Notification } from "../types";
import { money, quoteTotals, uid } from "../utils";
import { auditEntry, interaction, nowIso, reportError, routeNarrative, scheduleRouteVisits } from "./helpers";
import { commitRoute, postMutate, pushMutation, queueAdvance, refreshCrm, sendCommand } from "./sync";
import { DEFAULT_USER_ID, USE_SUPABASE, type Actions, type StoreGet, type StoreSet } from "./types";

type CommercialActionKeys =
  | "moveDeal"
  | "autoAdvanceDeal"
  | "setChecklist"
  | "winDeal"
  | "loseDeal"
  | "setStandby"
  | "resumeStandby"
  | "reopenCompany"
  | "archiveCompany"
  | "restoreCompany"
  | "addInteraction"
  | "sendMessage"
  | "receiveMessage"
  | "markConversationRead"
  | "setConversationSummary"
  | "startConversation"
  | "saveStrategy"
  | "addSuggestion"
  | "decideSuggestion"
  | "upsertQuote"
  | "afterQuoteSent"
  | "sendCobranca"
  | "markNotificationsRead"
  | "planRoute"
  | "confirmRoute"
  | "deleteRoute";

export function createCommercialActions(set: StoreSet, get: StoreGet): Pick<Actions, CommercialActionKeys> {
  const me = () => get().currentUserId ?? DEFAULT_USER_ID;

  return {
    moveDeal: async (dealId, toStageId, opts = {}) => {
      const s = get();
      const deal = s.deals.find((d) => d.id === dealId);
      if (!deal || stageKeyToUi(deal.stageId) === stageKeyToUi(toStageId)) return;
      const actor = opts.origem === "ia" ? "ia" : me();
      const now = nowIso();
      const from = getStage(deal.funnel, deal.stageId);
      const to = getStage(deal.funnel, toStageId);
      const fromIdx = stageIndex(deal.funnel, deal.stageId);
      const toIdx = stageIndex(deal.funnel, toStageId);
      if (toIdx >= 0 && fromIdx >= 0 && toIdx < fromIdx) return;
      const nota = opts.nota;
      const company = s.companies.find((c) => c.id === deal.companyId)!;
      const checks = { ...deal.checklist, ...(opts.checks ?? {}) };
      if (!company || company.status !== "ativa" || deal.status !== "aberta" || toIdx !== fromIdx + 1 || to.terminal) {
        throw new Error("Selecione a próxima etapa de uma oportunidade ativa.");
      }
      if (missingCriteria(s, { ...deal, checklist: checks }, company).length) {
        throw new Error("Confira os critérios pendentes.");
      }
      if (USE_SUPABASE) {
        await postMutate({
          action: "moveDeal",
          dealId,
          toStageId,
          expectedAt: deal.stageEnteredAt,
          checks,
          nota,
          tarefas: opts.tarefas,
        });
        await refreshCrm();
        if (get().deals.find((d) => d.id === dealId)?.stageId !== toStageId) {
          throw new Error("Atualize o funil para conferir a etapa gravada.");
        }
        return;
      }
      const allCriteria = FUNNELS[deal.funnel].stages.flatMap((st) => st.criterios);
      const newlyChecked = Object.entries(opts.checks ?? {}).filter(([k, v]) => v && !deal.checklist[k]);
      const updated: Deal = {
        ...deal,
        stageId: toStageId,
        stageEnteredAt: now,
        probabilidade: to.probabilidade,
        checklist: checks,
        history: [...deal.history.map((h) => (h.leftAt ? h : { ...h, leftAt: now })), { stageId: toStageId, enteredAt: now, byId: actor }],
      };
      const newActs: Activity[] = (opts.tarefas ?? []).map((t) => ({
        id: uid("a"),
        status: "pendente",
        origem: "regra",
        prioridade: "Média",
        createdAt: now,
        ownerId: deal.ownerId,
        dealId,
        ...t,
      }));
      const dependents = s.companies.filter((c) => c.influenciadoraId === company.id);
      const depInteractions = dependents.map((d) =>
        interaction({
          companyId: d.id,
          canal: "IA",
          autorId: "ia",
          kind: "ai",
          titulo: `Conta influenciadora avançou: ${company.nome}`,
          conteudo: `${company.nome} passou de ${from.nome} para ${to.nome}. Condição desta conta: ${d.condicaoDependencia ?? "—"} Reavalie a estratégia.`,
        }),
      );
      const depNotifs: Notification[] = dependents.map((d) => ({
        id: uid("n"),
        userId: d.ownerId,
        at: now,
        lida: false,
        tipo: "alerta",
        titulo: `Conta influenciadora avançou`,
        texto: `${company.nome} foi para ${to.nome}. Isso afeta ${d.nome}.`,
        link: `/empresas/${d.id}`,
      }));
      set({
        deals: s.deals.map((d) => (d.id === dealId ? updated : d)),
        activities: [...newActs, ...s.activities],
        interactions: [
          ...depInteractions,
          interaction({
            companyId: deal.companyId,
            dealId,
            canal: "Sistema",
            autorId: actor,
            kind: "stage",
            titulo: `Etapa alterada: ${from.nome} → ${to.nome}`,
            conteudo: nota,
          }),
          ...s.interactions,
        ],
        notifications: [...depNotifs, ...s.notifications],
        audit: [
          auditEntry({
            autorId: actor,
            origem: opts.origem ?? "usuario",
            entidade: "Oportunidade",
            entidadeId: dealId,
            companyId: deal.companyId,
            campo: "etapa",
            de: from.nome,
            para: to.nome,
          }),
          ...newlyChecked.map(([k]) =>
            auditEntry({
              autorId: actor,
              origem: opts.origem ?? "usuario",
              entidade: "Oportunidade",
              entidadeId: dealId,
              companyId: deal.companyId,
              campo: `critério: ${allCriteria.find((c) => c.id === k)?.label ?? k}`,
              de: "pendente",
              para: "cumprido",
            }),
          ),
          ...newActs.map((a) =>
            auditEntry({
              autorId: "sistema",
              origem: "automacao",
              entidade: "Atividade",
              entidadeId: a.id,
              companyId: deal.companyId,
              campo: "criada pela regra da etapa",
              para: a.titulo,
            }),
          ),
          ...s.audit,
        ],
      });
    },

    autoAdvanceDeal: async (dealId, opts = {}) => {
      const until = opts.untilStageId ? stageKeyToUi(opts.untilStageId) : undefined;
      let hops = 0;
      while (hops < 12) {
        const s = get();
        const deal = s.deals.find((d) => d.id === dealId);
        if (!deal || deal.status !== "aberta") break;
        if (deal.autoAdvanceHold && !opts.ignoreHold) break;
        const company = s.companies.find((c) => c.id === deal.companyId);
        if (!company || company.status !== "ativa") break;
        const stages = FUNNELS[deal.funnel].stages;
        const idx = stageIndex(deal.funnel, deal.stageId);
        if (idx < 0) break;
        const next = stages[idx + 1];
        if (!next || next.terminal) break;
        const untilIdx = until ? stageIndex(deal.funnel, until) : -1;
        if (untilIdx >= 0 && idx >= untilIdx) break;
        if (missingCriteria(s, deal, company).length) break;

        const after = { ...deal, stageId: next.id };
        const nextAlsoDone = missingCriteria(s, after, company).length === 0;
        const nextNext = stages[idx + 2];
        const nextIdx = stageIndex(deal.funnel, next.id);
        const willContinue = nextAlsoDone && Boolean(nextNext) && !nextNext.terminal && (untilIdx < 0 || nextIdx < untilIdx);
        // Todas as tarefas configuradas para a etapa, como no diálogo de mudança (antes só a primeira).
        const ts = willContinue && s.activities.some((a) => a.companyId === company.id && a.status === "pendente") ? [] : next.tarefas;
        await get().moveDeal(dealId, next.id, {
          origem: opts.origem,
          tarefas: ts.map((t) => ({
            companyId: company.id,
            dealId,
            titulo: t.titulo,
            tipo: t.tipo,
            dueAt: relUtil(t.prazoDias, 10),
            ownerId: deal.ownerId,
            origem: "regra" as const,
          })),
        });
        hops += 1;
      }
      return hops;
    },

    setChecklist: (dealId, checks, origem = "usuario") => {
      const s = get();
      const deal = s.deals.find((d) => d.id === dealId);
      if (!deal) return;
      const allCriteria = FUNNELS[deal.funnel].stages.flatMap((st) => st.criterios);
      const changed = Object.entries(checks).filter(([k, v]) => Boolean(deal.checklist[k]) !== v);
      if (!changed.length) return;
      set({
        deals: s.deals.map((d) => (d.id === dealId ? { ...d, checklist: { ...d.checklist, ...checks } } : d)),
        audit: [
          ...changed.map(([k, v]) =>
            auditEntry({
              autorId: origem === "ia" ? "ia" : me(),
              origem,
              entidade: "Oportunidade",
              entidadeId: dealId,
              companyId: deal.companyId,
              campo: `critério: ${allCriteria.find((c) => c.id === k)?.label ?? k}`,
              de: v ? "pendente" : "cumprido",
              para: v ? "cumprido" : "pendente",
            }),
          ),
          ...s.audit,
        ],
      });
      queueAdvance(get, dealId);
    },

    winDeal: async (dealId, { valor, obs }) => {
      const r = await sendCommand<{ recurrence_id: string; activity_id: string }>({
        command: "winDeal",
        dealId,
        valor,
        obs,
        actorId: me(),
      });
      return { recurrenceDealId: r.recurrence_id, posVendaId: r.activity_id };
    },

    loseDeal: async (dealId, { motivo, obs }) => {
      await sendCommand({ command: "loseDeal", dealId, motivo, obs, actorId: me() });
    },

    setStandby: async (companyId, sb) => {
      await sendCommand({
        command: "setStandby",
        companyId,
        motivo: sb.motivo,
        condicao: sb.condicao,
        reavaliacao: sb.reavaliacao,
        responsavelId: sb.responsavelId,
        actorId: me(),
      });
    },

    resumeStandby: async (companyId) => {
      await sendCommand({ command: "resumeStandby", companyId, actorId: me() });
    },

    reopenCompany: async (companyId) => {
      await sendCommand({ command: "reopenCompany", companyId, actorId: me() });
    },

    archiveCompany: async (companyId, motivo) => {
      await sendCommand({ command: "archiveCompany", companyId, motivo, actorId: me() });
    },

    restoreCompany: async (companyId) => {
      await sendCommand({ command: "restoreCompany", companyId, actorId: me() });
    },

    addInteraction: async (i) => {
      await sendCommand({
        command: "addInteraction",
        companyId: i.companyId,
        dealId: i.dealId,
        canal: i.canal,
        kind: i.kind,
        titulo: i.titulo,
        conteudo: i.conteudo,
        autorId: i.autorId,
      });
    },

    sendMessage: (convId, text, opts = {}) => {
      const s = get();
      const m: Message = {
        id: uid("m"),
        from: opts.nota ? "nota" : "tawper",
        text,
        at: nowIso(),
        autorId: me(),
        attachment: opts.attachment,
      };
      set({
        conversations: s.conversations.map((c) => (c.id === convId ? { ...c, messages: [...c.messages, m], lastAt: m.at } : c)),
      });
    },

    receiveMessage: (convId, text) => {
      const s = get();
      const m: Message = { id: uid("m"), from: "cliente", text, at: nowIso() };
      set({
        conversations: s.conversations.map((c) =>
          c.id === convId ? { ...c, messages: [...c.messages, m], lastAt: m.at, unread: c.unread + 1 } : c,
        ),
      });
    },

    markConversationRead: (convId) => {
      const s = get();
      if (!s.conversations.find((c) => c.id === convId)?.unread) return;
      set({ conversations: s.conversations.map((c) => (c.id === convId ? { ...c, unread: 0 } : c)) });
    },

    setConversationSummary: (convId, summary) => {
      const s = get();
      const conv = s.conversations.find((c) => c.id === convId);
      set({
        conversations: s.conversations.map((c) => (c.id === convId ? { ...c, summary } : c)),
        interactions: conv?.companyId
          ? [
              interaction({
                companyId: conv.companyId,
                canal: "IA",
                autorId: "ia",
                kind: "ai",
                titulo: `Resumo da conversa com ${conv.contatoNome}`,
                conteudo: `Assunto: ${summary.assunto}. Necessidade: ${summary.necessidade}${
                  summary.compromissosCliente.length ? ` Compromisso do cliente: ${summary.compromissosCliente.join("; ")}.` : ""
                } Próximo passo sugerido: ${summary.proximoPasso}.`,
              }),
              ...s.interactions,
            ]
          : s.interactions,
      });
    },

    startConversation: (companyId, contactId) => {
      const s = get();
      const existing = s.conversations.find((c) => c.contactId === contactId);
      if (existing) return existing.id;
      const contact = s.contacts.find((c) => c.id === contactId)!;
      const company = s.companies.find((c) => c.id === companyId)!;
      const id = uid("conv");
      const conv: Conversation = {
        id,
        companyId,
        contactId,
        contatoNome: contact.nome,
        telefone: storedWhatsApp(contact.whatsapp) ?? contact.whatsapp ?? "—",
        ownerId: company.ownerId,
        messages: [],
        unread: 0,
        lastAt: nowIso(),
      };
      set({ conversations: [conv, ...s.conversations] });
      return id;
    },

    saveStrategy: async (companyId, data, origem = "manual") => {
      await sendCommand({ command: "saveStrategy", companyId, data, origem, actorId: me() });
    },

    addSuggestion: (sg) => {
      const s = get();
      const id = uid("s");
      set({
        suggestions: [
          { ...sg, id, createdAt: nowIso(), status: "pendente" },
          ...s.suggestions.filter((x) => !(x.companyId === sg.companyId && x.status === "pendente" && x.tipo === sg.tipo)),
        ],
        audit: [
          auditEntry({
            autorId: "ia",
            origem: "ia",
            entidade: "Sugestão",
            entidadeId: id,
            companyId: sg.companyId,
            campo: "sugestão gerada",
            para: sg.titulo,
          }),
          ...s.audit,
        ],
      });
      return id;
    },

    decideSuggestion: (id, decision, opts = {}) => {
      const s = get();
      const sg = s.suggestions.find((x) => x.id === id);
      if (!sg) return;
      const actor = me();
      const now = nowIso();
      set({
        suggestions: s.suggestions.map((x) => (x.id === id ? { ...x, status: decision, decididoPorId: actor, decididoEm: now } : x)),
        audit: [
          auditEntry({
            autorId: actor,
            origem: "usuario",
            entidade: "Sugestão",
            entidadeId: id,
            companyId: sg.companyId,
            campo: "decisão humana",
            de: "pendente",
            para: decision,
          }),
          ...s.audit,
        ],
      });
      if (decision === "aprovada" && sg.detalhes) {
        const d = sg.detalhes;
        get()
          .saveStrategy(
            sg.companyId,
            {
              objetivo: d.objetivo,
              diagnostico: d.diagnostico,
              barreira: d.barreira,
              estrategia: d.estrategia,
              resultadoEsperado: d.resultadoEsperado,
              proximaRevisao: rel(14),
            },
            "ia-aprovada",
          )
          .catch((e) => reportError(e, "Não foi possível salvar a estratégia"));
        if (opts.criarAcoes) {
          const company = get().companies.find((c) => c.id === sg.companyId);
          d.acoes.forEach((a, i) =>
            get().addActivity({
              companyId: sg.companyId,
              tipo: a.tipo,
              titulo: a.titulo,
              dueAt: relUtil(a.prazoDias, 9 + i),
              prioridade: i === 0 ? "Alta" : "Média",
              origem: "ia",
              ownerId: company?.ownerId,
            }),
          );
        }
      }
    },

    upsertQuote: (q) => {
      set((s) => ({
        quotes: [q, ...s.quotes.filter((x) => x.id !== q.id)].sort((x, y) => y.createdAt.localeCompare(x.createdAt)),
      }));
    },

    afterQuoteSent: (q) => {
      const s = get();
      const actor = me();
      const now = q.enviadoEm ?? nowIso();
      const { total } = quoteTotals(q.itens, q.desconto);
      const company = s.companies.find((c) => c.id === q.companyId);
      const via = q.enviadoPara?.via === "manual" ? "fora do sistema" : "pelo WhatsApp";
      const followId = get().addActivity({
        companyId: q.companyId,
        dealId: q.dealId,
        ownerId: company?.ownerId,
        tipo: "WhatsApp",
        titulo: `Follow-up do orçamento ${q.numero}`,
        dueAt: relUtil(3, 10),
        prioridade: "Média",
        origem: "regra",
      });
      const follow = get().activities.find((a) => a.id === followId);
      set({
        deals: get().deals.map((d) =>
          d.id === q.dealId ? { ...d, valor: Math.round(total), checklist: { ...d.checklist, orcamento_enviado: true } } : d,
        ),
        interactions: [
          interaction({
            companyId: q.companyId,
            dealId: q.dealId,
            canal: "WhatsApp",
            autorId: actor,
            kind: "quote",
            titulo: `Orçamento ${q.numero} enviado — ${money(total)}`,
            conteudo: `${q.itens.length} itens · ${q.condicao} · validade ${q.validadeDias} dias. Enviado ${via}.${
              follow ? ` Follow-up agendado para ${fmtDateShort(follow.dueAt)}.` : ""
            }`,
          }),
          ...get().interactions,
        ],
        audit: [
          auditEntry({
            autorId: actor,
            origem: "usuario",
            entidade: "Orçamento",
            entidadeId: q.id,
            companyId: q.companyId,
            campo: "status",
            de: "rascunho",
            para: `enviado (${now.slice(0, 10)})`,
          }),
          ...get().audit,
        ],
      });
      queueAdvance(get, q.dealId);
    },

    sendCobranca: async ({ companyId, toUserId, texto }) => {
      if (USE_SUPABASE) {
        await postMutate({ action: "sendCobranca", companyId, toUserId, texto });
        await refreshCrm().catch(() => undefined);
        return;
      }
      const s = get();
      const actor = me();
      const company = s.companies.find((c) => c.id === companyId);
      const from = s.users.find((u) => u.id === actor);
      set({
        notifications: [
          {
            id: uid("n"),
            userId: toUserId,
            at: nowIso(),
            lida: false,
            tipo: "cobranca",
            deId: actor,
            titulo: `${from?.short ?? "Gestor"} comentou em ${company?.nome ?? "uma conta"}`,
            texto,
            link: `/empresas/${companyId}`,
          },
          ...s.notifications,
        ],
        interactions: [
          interaction({ companyId, canal: "Nota", autorId: actor, kind: "cobranca", titulo: "Comentário do gestor", conteudo: texto }),
          ...s.interactions,
        ],
        audit: [
          auditEntry({ autorId: actor, origem: "usuario", entidade: "Comentário", entidadeId: companyId, companyId, campo: "cobrança", para: texto }),
          ...s.audit,
        ],
      });
    },

    markNotificationsRead: (userId) => {
      const s = get();
      if (!s.notifications.some((n) => n.userId === userId && !n.lida)) return;
      set({ notifications: s.notifications.map((n) => (n.userId === userId ? { ...n, lida: true } : n)) });
      if (USE_SUPABASE) void pushMutation({ action: "markNotificationsRead" });
    },

    planRoute: async (input) => {
      const s = get();
      const id = uid("r");
      const ownerId = input.ownerId ?? me();
      const status = input.confirm ? "confirmada" : "planejada";
      const descricao = routeNarrative(s.companies, input.paradas, input.kmEstimado, input.descricao);
      if (USE_SUPABASE) {
        return commitRoute({ action: "saveRoute", id: input.requestId, ownerId, route: { ...input, descricao } });
      }
      const route = {
        id,
        ownerId,
        regiao: input.regiao,
        data: input.data,
        paradas: input.paradas,
        kmEstimado: input.kmEstimado,
        status: status as "planejada" | "confirmada",
        descricao,
      };
      set({
        routes: [route, ...s.routes],
        audit: [
          auditEntry({
            autorId: me(),
            origem: "usuario",
            entidade: "Rota",
            entidadeId: id,
            campo: "status",
            para: input.confirm ? `confirmada (${input.paradas.length} visitas)` : `planejada (${input.paradas.length} paradas)`,
          }),
          ...s.audit,
        ],
      });
      if (input.confirm) scheduleRouteVisits(get, route);
      return id;
    },

    confirmRoute: async (routeId) => {
      if (USE_SUPABASE) {
        await commitRoute({ action: "confirmRoute", id: routeId });
        return;
      }
      const s = get();
      const r = s.routes.find((x) => x.id === routeId);
      if (!r || r.status === "confirmada") return;
      const descricao = r.descricao || routeNarrative(s.companies, r.paradas, r.kmEstimado);
      const route = { ...r, descricao };
      set({
        routes: s.routes.map((x) => (x.id === routeId ? { ...x, status: "confirmada", descricao } : x)),
        audit: [
          auditEntry({
            autorId: me(),
            origem: "usuario",
            entidade: "Rota",
            entidadeId: routeId,
            campo: "status",
            de: "planejada",
            para: `confirmada (${r.paradas.length} visitas)`,
          }),
          ...s.audit,
        ],
      });
      scheduleRouteVisits(get, route);
    },

    deleteRoute: async (routeId) => {
      if (USE_SUPABASE) {
        await commitRoute({ action: "deleteRoute", id: routeId });
        return;
      }
      const s = get();
      const r = s.routes.find((x) => x.id === routeId);
      if (!r || r.status !== "planejada") return;
      set({
        routes: s.routes.filter((x) => x.id !== routeId),
        audit: [
          auditEntry({
            autorId: me(),
            origem: "usuario",
            entidade: "Rota",
            entidadeId: routeId,
            campo: "status",
            de: "planejada",
            para: "excluída",
          }),
          ...s.audit,
        ],
      });
    },
  };
}
