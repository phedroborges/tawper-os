import { storedCNPJ, storedWhatsApp } from "../br-ids";
import { FIELD_LABELS, getStage } from "../constants";
import { regionForUf } from "../regions";
import type { Activity, Company, Contact, Deal } from "../types";
import { uid } from "../utils";
import { auditEntry, fmtField, interaction, nowIso } from "./helpers";
import {
  adoptConfig,
  postConfig,
  postMutate,
  pushMutation,
  queueAdvance,
  refreshCrm,
  resolveActorAlias,
  sendCommand,
} from "./sync";
import { DEFAULT_USER_ID, USE_SUPABASE, type Actions, type StoreGet, type StoreSet } from "./types";

type CoreActionKeys =
  | "login"
  | "logout"
  | "hydrateCrm"
  | "saveConfig"
  | "setReminder"
  | "adoptSaved"
  | "removeCompany"
  | "createCompany"
  | "mergeIntoCompany"
  | "updateCompany"
  | "addContact"
  | "addActivity"
  | "completeActivity"
  | "rescheduleActivity";

export function createCoreActions(set: StoreSet, get: StoreGet): Pick<Actions, CoreActionKeys> {
  const me = () => get().currentUserId ?? DEFAULT_USER_ID;

  return {
    login: (userId) => set({ currentUserId: resolveActorAlias(userId) }),
    logout: () => set({ currentUserId: DEFAULT_USER_ID }),

    hydrateCrm: (snapshot) => {
      // O banco é a única fonte: o que a tela mostra é substituído pelo que está gravado.
      const localDeals = new Map(get().deals.map((d) => [d.id, d]));
      set((s) => ({
        companies: snapshot.companies ?? s.companies,
        contacts: snapshot.contacts ?? s.contacts,
        deals: snapshot.deals
          ? snapshot.deals.map((server) => {
              const local = localDeals.get(server.id);
              return local ? { ...server, checklist: { ...server.checklist, ...local.checklist } } : server;
            })
          : s.deals,
        activities: snapshot.activities ?? s.activities,
        quotes: snapshot.quotes ?? s.quotes,
        routes: snapshot.routes ?? s.routes,
        salesRoutes: snapshot.salesRoutes ?? s.salesRoutes,
        vendas: snapshot.vendas ?? s.vendas,
        interactions: snapshot.interactions ?? s.interactions,
        audit: snapshot.audit ?? s.audit,
        strategies: snapshot.strategies ?? s.strategies,
        strategyHistory: snapshot.strategyHistory ?? s.strategyHistory,
        users: snapshot.users?.length ? snapshot.users : s.users,
        notifications: snapshot.notifications ?? s.notifications,
      }));
    },

    saveConfig: async (key, value, revision = get().config.revisions?.[key] ?? null) => {
      const saved = await postConfig({ key, value, revision });
      adoptConfig(saved ?? { ...get().config, [key]: value });
    },

    setReminder: async (enabled) => {
      const saved = await postConfig({ key: "reminder", enabled });
      const off = get().config.remindersOff.filter((id) => id !== me());
      adoptConfig(saved ?? { ...get().config, remindersOff: enabled ? off : [...off, me()] });
    },

    adoptSaved: ({ company, contacts, deal, activity }) => {
      set((s) => ({
        companies: [company, ...s.companies.filter((c) => c.id !== company.id)],
        contacts: [...contacts, ...s.contacts],
        deals: [deal, ...s.deals],
        activities: [activity, ...s.activities],
      }));
    },

    removeCompany: (id) => {
      set((s) => ({
        companies: s.companies.filter((c) => c.id !== id),
        contacts: s.contacts.filter((c) => c.companyId !== id),
        deals: s.deals.filter((d) => d.companyId !== id),
        activities: s.activities.filter((a) => a.companyId !== id),
        interactions: s.interactions.filter((i) => i.companyId !== id),
        conversations: s.conversations.filter((c) => c.companyId !== id),
        quotes: s.quotes.filter((q) => q.companyId !== id),
        suggestions: s.suggestions.filter((x) => x.companyId !== id),
        strategies: s.strategies.filter((x) => x.companyId !== id),
      }));
    },

    createCompany: (input) => {
      const s = get();
      const actor = me();
      const id = uid("c");
      const codigo = `TW-0${s.seq.codigo}`;
      const now = nowIso();
      const ownerId = input.company.ownerId ?? actor;
      const company: Company = {
        urgencia: "Média",
        origem: "WhatsApp",
        ...input.company,
        id,
        codigo,
        razaoSocial: input.company.razaoSocial || input.company.nome,
        cnpj: storedCNPJ(input.company.cnpj),
        regiao: regionForUf(input.company.uf) || undefined,
        status: "ativa",
        ownerId,
        createdAt: now,
        updatedAt: now,
      };
      const contacts: Contact[] = input.contacts.map((c) => ({
        ...c,
        id: uid("ct"),
        companyId: id,
        whatsapp: storedWhatsApp(c.whatsapp),
      }));
      const dealId = uid("d");
      const deal: Deal = {
        id: dealId,
        companyId: id,
        ownerId,
        funnel: "aquisicao",
        stageId: "lead",
        titulo: `Prospecção — ${company.nome}`,
        status: "aberta",
        probabilidade: getStage("aquisicao", "lead").probabilidade,
        createdAt: now,
        stageEnteredAt: now,
        checklist: {},
        history: [{ stageId: "lead", enteredAt: now, byId: actor }],
        ciclo: 1,
      };
      const firstAct: Activity = {
        id: uid("a"),
        companyId: id,
        dealId,
        ownerId,
        status: "pendente",
        origem: "manual",
        prioridade: "Média",
        createdAt: now,
        ...input.firstActivity,
      };
      const convs = input.conversationId
        ? s.conversations.map((c) =>
            c.id === input.conversationId
              ? { ...c, companyId: id, contactId: contacts[0]?.id, contatoNome: contacts[0]?.nome ?? c.contatoNome }
              : c,
          )
        : s.conversations;
      set({
        seq: { ...s.seq, codigo: s.seq.codigo + 1 },
        companies: [company, ...s.companies],
        contacts: [...contacts, ...s.contacts],
        deals: [deal, ...s.deals],
        activities: [firstAct, ...s.activities],
        conversations: convs,
        interactions: [
          interaction({
            companyId: id,
            dealId,
            canal: "Sistema",
            autorId: actor,
            kind: "create",
            titulo: `Empresa cadastrada — origem: ${company.origem}`,
            conteudo: `Oportunidade criada em Lead desconhecido. Primeiro próximo passo: ${firstAct.titulo}.`,
          }),
          ...s.interactions,
        ],
        audit: [
          auditEntry({ autorId: actor, origem: "usuario", entidade: "Empresa", entidadeId: id, companyId: id, campo: "criada", para: company.nome }),
          auditEntry({ autorId: actor, origem: "usuario", entidade: "Oportunidade", entidadeId: dealId, companyId: id, campo: "etapa", para: "Lead desconhecido" }),
          auditEntry({ autorId: actor, origem: "usuario", entidade: "Atividade", entidadeId: firstAct.id, companyId: id, campo: "criada", para: firstAct.titulo }),
          ...s.audit,
        ],
      });
      queueAdvance(get, dealId);
      return id;
    },

    mergeIntoCompany: async (existingId, input) => {
      await sendCommand({
        command: "mergeCompany",
        existingId,
        company: input.company,
        contacts: input.contacts,
        firstActivity: input.firstActivity,
        actorId: me(),
      });
      return existingId;
    },

    updateCompany: (id, patch, origem = "usuario") => {
      const s = get();
      const actor = origem === "ia" ? "ia" : me();
      const c = s.companies.find((x) => x.id === id);
      if (!c) return;
      if (patch.cnpj !== undefined) patch = { ...patch, cnpj: storedCNPJ(patch.cnpj) };
      if (patch.uf !== undefined) patch = { ...patch, regiao: regionForUf(patch.uf) || undefined };
      const same = (a: unknown, b: unknown) =>
        Array.isArray(a) || Array.isArray(b) ? JSON.stringify(a ?? []) === JSON.stringify(b ?? []) : a === b;
      const changed = (Object.keys(patch) as (keyof Company)[]).filter((k) => !same(patch[k], c[k]));
      if (!changed.length) return;
      const entries = changed
        .filter((k) => FIELD_LABELS[k])
        .map((k) =>
          auditEntry({
            autorId: actor,
            origem,
            entidade: "Empresa",
            entidadeId: id,
            companyId: id,
            campo: FIELD_LABELS[k]!,
            de: fmtField(k, c[k], s.users, s.companies),
            para: fmtField(k, patch[k], s.users, s.companies),
          }),
        );
      set({
        companies: s.companies.map((x) => (x.id === id ? { ...x, ...patch, updatedAt: nowIso() } : x)),
        deals: patch.ownerId
          ? s.deals.map((d) => (d.companyId === id && d.status === "aberta" ? { ...d, ownerId: patch.ownerId! } : d))
          : s.deals,
        audit: [...entries, ...s.audit],
      });
      pushMutation({ action: "updateCompany", id, patch, actorId: me() });
      queueAdvance(get, s.deals.find((d) => d.companyId === id && d.status === "aberta")?.id);
    },

    addContact: (c) => {
      const s = get();
      const id = uid("ct");
      const contact = { ...c, id, whatsapp: storedWhatsApp(c.whatsapp) };
      set({
        contacts: [contact, ...s.contacts],
        interactions: [
          interaction({
            companyId: c.companyId,
            canal: "Sistema",
            autorId: me(),
            kind: "contact",
            titulo: `Contato adicionado: ${c.nome}`,
            conteudo: `${c.cargo} · ${c.papel}`,
          }),
          ...s.interactions,
        ],
        audit: [
          auditEntry({ autorId: me(), origem: "usuario", entidade: "Contato", entidadeId: id, companyId: c.companyId, campo: "criado", para: c.nome }),
          ...s.audit,
        ],
      });
      pushMutation({ action: "addContact", contact, actorId: me() });
      queueAdvance(get, s.deals.find((d) => d.companyId === c.companyId && d.status === "aberta")?.id);
      return id;
    },

    addActivity: (a) => {
      const s = get();
      const id = uid("a");
      const deal = a.dealId ?? s.deals.find((d) => d.companyId === a.companyId && d.status === "aberta")?.id;
      const company = s.companies.find((c) => c.id === a.companyId);
      const act: Activity = {
        id,
        status: "pendente",
        origem: "manual",
        prioridade: "Média",
        createdAt: nowIso(),
        ownerId: company?.ownerId ?? me(),
        ...a,
        dealId: deal,
      };
      set({
        activities: [act, ...s.activities],
        audit: [
          auditEntry({
            autorId: act.origem === "ia" ? "ia" : me(),
            origem: act.origem === "regra" ? "automacao" : act.origem === "ia" ? "ia" : "usuario",
            entidade: "Atividade",
            entidadeId: id,
            companyId: a.companyId,
            campo: "criada",
            para: act.titulo,
          }),
          ...s.audit,
        ],
      });
      pushMutation({ action: "addActivity", activity: { ...a, dealId: deal, ownerId: act.ownerId } });
      return id;
    },

    completeActivity: async (id, { resultado, next }) => {
      const s = get();
      const a = s.activities.find((x) => x.id === id);
      if (!a || a.status !== "pendente") throw new Error("A atividade não está mais pendente.");
      if (USE_SUPABASE) {
        const response = await postMutate<{ nextId?: string }>({ action: "completeActivity", id, resultado, next });
        await refreshCrm().catch(() => undefined);
        return response.nextId || undefined;
      }
      const now = nowIso();
      let nextId: string | undefined;
      let activities = s.activities.map((x) =>
        x.id === id ? { ...x, status: "concluida" as const, completedAt: now, resultado } : x,
      );
      const entries = [
        auditEntry({
          autorId: me(),
          origem: "usuario",
          entidade: "Atividade",
          entidadeId: id,
          companyId: a.companyId,
          campo: "status",
          de: "pendente",
          para: "concluída",
        }),
      ];
      if (next) {
        nextId = uid("a");
        const n: Activity = {
          id: nextId,
          status: "pendente",
          origem: "manual",
          prioridade: "Média",
          createdAt: now,
          ownerId: a.ownerId,
          dealId: a.dealId,
          ...next,
        };
        activities = [n, ...activities.map((x) => (x.id === id ? { ...x, nextActivityId: nextId } : x))];
        entries.unshift(
          auditEntry({
            autorId: n.origem === "ia" ? "ia" : me(),
            origem: n.origem === "ia" ? "ia" : "usuario",
            entidade: "Atividade",
            entidadeId: nextId,
            companyId: a.companyId,
            campo: "próximo passo",
            para: n.titulo,
          }),
        );
      }
      set({ activities, audit: [...entries, ...s.audit] });
      return nextId;
    },

    rescheduleActivity: async (id, dueAt) => {
      await sendCommand({ command: "reschedule", activityId: id, dueAt, actorId: me() });
    },
  };
}
