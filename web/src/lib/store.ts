"use client";

// Store da demonstração. Toda a "persistência" é o localStorage do navegador; as ações abaixo
// são o contrato que depois pode ser trocado por chamadas a um backend real (ex.: Supabase).

import { applyStageRules, EMPTY_CONFIG, type AppConfig } from "./config";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { FIELD_LABELS, FUNNELS, getStage, stageIndex } from "./constants";
import { stageKeyToUi } from "./crm-map";
import { fmtDateShort, rel, relUtil } from "./dates";
import { missingCriteria } from "./selectors";
import { buildSeed, DATA_VERSION } from "./seed";
import type {
  Activity,
  ActivityType,
  AISuggestion,
  AuditEntry,
  Company,
  Contact,
  Conversation,
  ConversationSummary,
  Deal,
  DemoData,
  Interaction,
  Message,
  Notification,
  Prioridade,
  Quote,
  RouteStop,
  Standby,
  Strategy,
} from "./types";
import { canonicalWhatsApp, formatCNPJ, storedCNPJ, storedWhatsApp } from "./br-ids";
import { regionForUf } from "./regions";
import { confirmationDue, scheduleRoute } from "./route-schedule";
import { composeRouteDescription, visitConfirmationText, visitRouteDescription } from "./route-text";
import { money, quoteTotals, uid } from "./utils";
import { useUI } from "./ui-store";

export const STORAGE_KEY = "tawper-os-demo";

export interface ActivityDraft {
  companyId: string;
  dealId?: string;
  tipo: ActivityType;
  titulo: string;
  descricao?: string;
  ownerId?: string;
  dueAt: string;
  prioridade?: Prioridade;
  origem?: Activity["origem"];
}

export interface NewCompanyInput {
  company: Partial<Company> & { nome: string };
  contacts: Omit<Contact, "id" | "companyId">[];
  firstActivity: Omit<ActivityDraft, "companyId">;
  conversationId?: string;
}

interface Session {
  currentUserId: string | null;
  /** Regras de etapa e de atividade, metas e lembretes (Configurações). */
  config: AppConfig;
}

interface Actions {
  login: (userId: string) => void;
  logout: () => void;
  hydrateCrm: (snapshot: Partial<DemoData>) => void;
  /** Grava uma parte da configuração (no banco quando ligado) e aplica na hora. */
  saveConfig: <K extends "stageRules" | "activityRules" | "goals" | "proposalStandard" | "remindersEnabled" | "weeklyReportEnabled" | "carteira">(key: K, value: AppConfig[K], revision?: string | null) => Promise<void>;
  setReminder: (enabled: boolean) => Promise<void>;
  adoptSaved: (saved: { company: Company; contacts: Contact[]; deal: Deal; activity: Activity }) => void;
  removeCompany: (id: string) => void;

  createCompany: (input: NewCompanyInput) => string;
  mergeIntoCompany: (existingId: string, input: NewCompanyInput) => Promise<string>;
  updateCompany: (id: string, patch: Partial<Company>, origem?: AuditEntry["origem"]) => void;
  addContact: (c: Omit<Contact, "id">) => string;

  addActivity: (a: ActivityDraft) => string;
  completeActivity: (id: string, input: { resultado: string; next?: ActivityDraft }) => Promise<string | undefined>;
  rescheduleActivity: (id: string, dueAt: string) => Promise<void>;

  /** Estas ações rodam no banco e só voltam depois de gravadas; em caso de recusa, lançam o erro. */
  moveDeal: (
    dealId: string,
    toStageId: string,
    opts?: { checks?: Record<string, boolean>; tarefas?: ActivityDraft[]; nota?: string; origem?: AuditEntry["origem"] },
  ) => Promise<void>;
  autoAdvanceDeal: (dealId: string, opts?: { untilStageId?: string; origem?: AuditEntry["origem"]; ignoreHold?: boolean }) => Promise<number>;
  setChecklist: (dealId: string, checks: Record<string, boolean>, origem?: AuditEntry["origem"]) => void;
  winDeal: (dealId: string, input: { valor: number; obs?: string }) => Promise<{ recurrenceDealId: string; posVendaId: string }>;
  loseDeal: (dealId: string, input: { motivo: string; obs?: string }) => Promise<void>;
  setStandby: (companyId: string, s: Omit<Standby, "inicio">) => Promise<void>;
  resumeStandby: (companyId: string) => Promise<void>;
  /** Cliente perdido volta a ativo, com negócio novo em Qualificação. */
  reopenCompany: (companyId: string) => Promise<void>;
  archiveCompany: (companyId: string, motivo: string) => Promise<void>;
  restoreCompany: (companyId: string) => Promise<void>;

  addInteraction: (i: Omit<Interaction, "id" | "at"> & { at?: string }) => Promise<void>;

  sendMessage: (convId: string, text: string, opts?: { nota?: boolean; attachment?: Message["attachment"] }) => void;
  receiveMessage: (convId: string, text: string) => void;
  markConversationRead: (convId: string) => void;
  setConversationSummary: (convId: string, summary: ConversationSummary) => void;
  startConversation: (companyId: string, contactId: string) => string;

  saveStrategy: (companyId: string, data: Pick<Strategy, "objetivo" | "diagnostico" | "barreira" | "estrategia" | "resultadoEsperado" | "proximaRevisao">, origem?: Strategy["origem"]) => Promise<void>;
  addSuggestion: (s: Omit<AISuggestion, "id" | "createdAt" | "status">) => string;
  decideSuggestion: (id: string, decision: "aprovada" | "descartada", opts?: { criarAcoes?: boolean }) => void;

  /** Coloca no store um orçamento já gravado no banco (a gravação acontece em /api/quotes). */
  upsertQuote: (q: Quote) => void;
  /** Efeitos locais depois que o servidor confirmou o envio: valor do negócio, follow-up e histórico. */
  afterQuoteSent: (q: Quote) => void;

  /** Grava a cobrança no banco (histórico do cliente + sino do vendedor) e só volta depois da resposta. */
  sendCobranca: (input: { companyId: string; toUserId: string; texto: string }) => Promise<void>;
  markNotificationsRead: (userId: string) => void;
  /** Monta um RoutePlan (fluxo 7.8). Com `confirm: true`, já cria as visitas. */
  planRoute: (input: {
    requestId: string;
    regiao: string;
    data: string;
    paradas: RouteStop[];
    kmEstimado: number;
    ownerId?: string;
    confirm?: boolean;
    descricao?: string;
  }) => Promise<string>;
  /** Confirma rota planejada: cria atividades de visita e marca como confirmada. */
  confirmRoute: (routeId: string) => Promise<void>;
  deleteRoute: (routeId: string) => Promise<void>;
}

export type AppState = DemoData & Session & Actions;

const nowIso = () => new Date().toISOString();

function auditEntry(p: Omit<AuditEntry, "id" | "at"> & { at?: string }): AuditEntry {
  return { id: uid("au"), at: p.at ?? nowIso(), ...p };
}

function interaction(p: Omit<Interaction, "id" | "at"> & { at?: string }): Interaction {
  return { id: uid("i"), at: p.at ?? nowIso(), ...p };
}

function fmtField(key: keyof Company, v: unknown, users: DemoData["users"], companies: Company[]) {
  if (v === undefined || v === null || v === "") return undefined;
  if (key === "ownerId") return users.find((u) => u.id === v)?.name ?? String(v);
  if (key === "influenciadoraId") return companies.find((c) => c.id === v)?.nome ?? String(v);
  if (key === "potencialMensal") return money(v as number);
  if (key === "cnpj") return formatCNPJ(String(v));
  if (Array.isArray(v)) return v.length ? v.join(", ") : undefined;
  return String(v);
}

// Sem tela de login: a demo já abre como o gestor (Murilo). O seletor no topo troca de perfil.
export const DEFAULT_USER_ID = "u-murilo";

const USE_SUPABASE = process.env.NEXT_PUBLIC_TAWPER_USE_SUPABASE === "true";

let suppressAdvance = 0;

export function runWithoutAutoAdvance(fn: () => void) {
  suppressAdvance += 1;
  try {
    fn();
  } finally {
    suppressAdvance -= 1;
  }
}

function queueAdvance(get: () => AppState, dealId?: string) {
  if (!dealId || suppressAdvance) return;
  queueMicrotask(async () => {
    const held = get().deals.find((d) => d.id === dealId);
    if (held?.autoAdvanceHold) return;
    const hops = await get().autoAdvanceDeal(dealId).catch(e => { reportError(e, "Confira a etapa atual"); return 0; });
    if (!hops) return;
    const deal = get().deals.find((d) => d.id === dealId);
    if (!deal) return;
    const name = getStage(deal.funnel, deal.stageId).nome;
    useUI.getState().toast(`Etapa alterada para ${name}`, {
      sub: hops > 1 ? "Etapas já cumpridas foram avançadas automaticamente" : "Critérios de saída cumpridos",
    });
  });
}

const actorAlias = new Map<string, string>();

export function setActorAliases(map: Record<string, string>) {
  for (const [from, to] of Object.entries(map)) actorAlias.set(from, to);
}

/** Mostra o erro para quem usou. Nenhuma gravação falha em silêncio. */
export function reportError(e: unknown, prefix = "Não foi possível concluir") {
  const message = e instanceof Error ? e.message : String(e);
  useUI.getState().toast(prefix, { tone: "warn", sub: message });
}

let refreshSeq = 0;
/** Gravações em andamento: enquanto houver, a tela não é trocada pelo banco (evita piscar de volta). */
let inflight = 0;

/** Relê o banco e troca os dados da tela pelo que está gravado. */
/** Sessão vencida, antiga ou acesso desativado no painel Equipe: volta para a tela de login. */
export function goToLogin() {
  if (typeof window === "undefined" || window.location.pathname === "/entrar") return;
  window.location.assign(`/entrar?next=${encodeURIComponent(window.location.pathname)}`);
}

/** Versão (ETag) do último CRM recebido: a releitura periódica só baixa de novo quando algo mudou. */
let snapshotEtag: string | null = null;
let lastPulseRev: string | null = null;
export function rememberSnapshotEtag(etag: string | null) {
  if (etag) snapshotEtag = etag;
}

/** Limpa estado e revisões em memória ao sair ou trocar de conta, evitando herdar dados da sessão anterior. */
export function resetClientSessionCache() {
  snapshotEtag = null;
  lastPulseRev = null;
  refreshSeq += 1;
  actorAlias.clear();
  useStore.setState(emptyCrm());
}

/**
 * Sincronização leve a cada 15 s: consulta `/api/crm/pulse` (~150 bytes) e só dispara
 * `/api/crm/snapshot` quando a revisão do banco ou das notificações realmente mudou.
 */
export async function syncCrmIfChanged(): Promise<boolean> {
  if (!USE_SUPABASE || typeof window === "undefined" || inflight > 0) return false;
  const res = await fetch("/api/crm/pulse", { cache: "no-store" });
  if (res.status === 401) {
    goToLogin();
    return false;
  }
  if (!res.ok) throw new Error(`Pulso respondeu ${res.status}`);
  const pulse = (await res.json()) as { ok?: boolean; rev?: string };
  if (!pulse.ok || !pulse.rev) return refreshCrm({ ifChanged: true });
  if (lastPulseRev === null) {
    // Primeiro pulso após o carregamento inicial: memoriza a revisão sem baixar o snapshot de novo.
    lastPulseRev = pulse.rev;
    return true;
  }
  if (pulse.rev === lastPulseRev) return true;
  const ok = await refreshCrm({ ifChanged: true });
  if (ok) lastPulseRev = pulse.rev;
  return ok;
}

/**
 * Relê o CRM do banco. Depois de uma gravação a leitura é completa (a tela volta ao que está gravado);
 * a releitura periódica passa `ifChanged` e recebe 304, sem corpo, quando nada mudou.
 */
export async function refreshCrm(opts: { ifChanged?: boolean } = {}): Promise<boolean> {
  if (!USE_SUPABASE || typeof window === "undefined" || inflight > 0) return false;
  const mine = ++refreshSeq;
  const headers: Record<string, string> = opts.ifChanged && snapshotEtag ? { "If-None-Match": snapshotEtag } : {};
  const res = await fetch("/api/crm/snapshot", { cache: "no-store", headers });
  if (res.status === 401) {
    goToLogin();
    return false;
  }
  if (res.status === 304) return true;
  rememberSnapshotEtag(res.headers.get("ETag"));
  if (!opts.ifChanged) lastPulseRev = null;
  const body = (await res.json()) as { health?: { ok: boolean; detail?: string; reason?: string }; snapshot?: Partial<DemoData> | null; actorMap?: Record<string, string> | null; config?: AppConfig; sessionUserId?: string };
  if (!body.health?.ok || !body.snapshot) throw new Error(body.health?.detail || "O banco não respondeu.");
  if (body.actorMap) setActorAliases(body.actorMap);
  if (mine === refreshSeq && inflight === 0) {
    if (body.sessionUserId && useStore.getState().currentUserId !== body.sessionUserId) {
      useStore.setState({ currentUserId: body.sessionUserId });
    }
    useStore.getState().hydrateCrm(body.snapshot);
    if (body.config) adoptConfig(body.config);
  }
  return true;
}

/** Envia e só devolve depois da resposta; a recusa do servidor vira erro para a tela mostrar. */
async function postJson<T>(url: string, body: unknown, refused: string): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || refused);
  return data;
}

const postMutate = <T,>(body: unknown) => postJson<T>("/api/crm/mutate", body, "O banco recusou a gravação.");

/**
 * Salva o cadastro da empresa (e, se vier, o contato novo) esperando o banco responder.
 * Erro sobe para a tela; com sucesso, relê o CRM e reaplica as regras de etapa.
 */
export async function saveCompanyCadastro(id: string, patch: Partial<Company>, contact?: Omit<Contact, "id">, advance = true): Promise<void> {
  const clean: Partial<Company> = { ...patch };
  if (clean.cnpj !== undefined) clean.cnpj = storedCNPJ(clean.cnpj);
  if (clean.uf !== undefined) clean.regiao = regionForUf(clean.uf) || undefined;
  if (Object.keys(clean).length) {
    if (!USE_SUPABASE) useStore.getState().updateCompany(id, clean);
    else await postMutate({ action: "updateCompany", id, patch: clean });
  }
  if (contact) {
    const row = { ...contact, whatsapp: storedWhatsApp(contact.whatsapp) };
    if (!USE_SUPABASE) useStore.getState().addContact(row);
    else await postMutate({ action: "addContact", contact: row });
  }
  if (!USE_SUPABASE) return;
  await refreshCrm().catch(() => undefined);
  const get = useStore.getState;
  if (advance) queueAdvance(get, get().deals.find((d) => d.companyId === id && d.status === "aberta")?.id);
}

/** Cria ou edita uma rota (nome, vendedor e empresas). Gestor e admin. */
export async function saveSalesRoute(route: { id?: string; nome: string; ownerId?: string | null; companyIds?: string[] }): Promise<string> {
  const { id } = await postMutate<{ id: string }>({ action: "saveSalesRoute", route });
  await refreshCrm().catch(() => undefined);
  return id;
}

export async function deleteSalesRoute(id: string): Promise<void> {
  await postMutate({ action: "deleteSalesRoute", id });
  await refreshCrm().catch(() => undefined);
}

/** Troca a configuração da tela e reaplica as regras de etapa. */
export function adoptConfig(config: AppConfig) {
  applyStageRules(config.stageRules);
  useStore.setState({ config });
}

async function postConfig(body: Record<string, unknown>) {
  if (!USE_SUPABASE) return null;
  const refused = "Não foi possível salvar a configuração.";
  const data = await postJson<{ error?: string; config?: AppConfig }>("/api/config", body, refused);
  if (!data.config) throw new Error(data.error || refused);
  return data.config;
}

/** Executa uma regra de negócio no banco (transação única) e relê o que ficou gravado. */
async function sendCommand<T = unknown>(body: Record<string, unknown>): Promise<T> {
  inflight += 1;
  let result: T;
  try {
    result = (await postJson<{ result?: T }>("/api/crm/command", body, "Não foi possível concluir a operação.")).result as T;
  } finally {
    inflight -= 1;
  }
  await refreshCrm().catch(() => undefined);
  return result;
}

/**
 * Gravações simples: espera o banco antes de liberar a tela (evita sumiço em refresh no meio).
 * A UI otimista continua; se o banco recusar, volta ao que está gravado.
 */
async function pushMutation(body: unknown) {
  if (!USE_SUPABASE || typeof window === "undefined") return;
  inflight += 1;
  let failed: unknown = null;
  try {
    await postMutate(body);
  } catch (e) {
    failed = e ?? new Error("Falha de rede ao salvar.");
  } finally {
    inflight -= 1;
  }
  if (failed) reportError(failed, "Não foi possível salvar");
  await refreshCrm().catch(() => undefined);
}

function emptyCrm(): DemoData & Session {
  const seed = buildSeed();
  return {
    ...seed,
    companies: [],
    contacts: [],
    deals: [],
    strategies: [],
    strategyHistory: [],
    suggestions: [],
    activities: [],
    interactions: [],
    conversations: [],
    quotes: [],
    audit: [],
    notifications: [],
    routes: [],
    salesRoutes: [],
    vendas: [],
    seq: { codigo: 1, quote: 1 },
    currentUserId: DEFAULT_USER_ID,
    config: EMPTY_CONFIG,
  };
}

function freshState(): DemoData & Session {
  return USE_SUPABASE ? emptyCrm() : { ...buildSeed(), currentUserId: DEFAULT_USER_ID, config: EMPTY_CONFIG };
}

const memoryStorage: Storage = {
  get length() {
    return 0;
  },
  clear() {},
  getItem() {
    return null;
  },
  key() {
    return null;
  },
  removeItem() {},
  setItem() {},
};

function routeNarrative(companies: Company[], paradas: RouteStop[], km: number, aiText?: string) {
  const stops = paradas.map((stop) => {
    const company = companies.find((item) => item.id === stop.companyId);
    return {
      nome: company?.nome ?? "Conta",
      cidade: company?.cidade,
      uf: company?.uf,
      motivo: stop.motivo || stop.objetivo,
    };
  });
  return composeRouteDescription(aiText, stops, km);
}

async function commitRoute(command: { action: string; id: string; ownerId?: string; route?: unknown }) {
  inflight++;
  try {
    const result = await postMutate<{ id: string }>(command);
    if (result.id !== command.id) throw new Error("O banco não confirmou o plano. Confira as rotas antes de repetir.");
  } finally {
    inflight--;
  }
  const synced = await refreshCrm().catch(() => false);
  if (!synced) useUI.getState().toast("Gravado. Recarregue para atualizar as rotas.", { tone: "warn" });
  return command.id;
}

function scheduleRouteVisits(get: () => AppState, route: { ownerId: string; data: string; paradas: RouteStop[]; descricao?: string }) {
  // Rota antiga, sem horário gravado: agenda com 1h de estrada entre as paradas.
  const fallback = scheduleRoute(new Date(route.data), route.paradas.map((stop, i) => ({ id: stop.companyId, driveMinutes: i === 0 ? 0 : 60 })));
  route.paradas.forEach((stop, index) => {
    const s = get();
    const company = s.companies.find((item) => item.id === stop.companyId);
    const nome = company?.nome ?? stop.objetivo.replace(/^Visita:\s*/i, "");
    const visitAt = stop.horario ? new Date(stop.horario) : fallback.stops[index].arrive;
    s.addActivity({
      companyId: stop.companyId,
      ownerId: route.ownerId,
      tipo: "Visita",
      titulo: `Visita: ${nome}`,
      descricao: visitRouteDescription(route.descricao ?? "", index, route.paradas.length),
      dueAt: visitAt.toISOString(),
      prioridade: "Média",
      origem: "ia",
    });
    // Confirmação com o cliente no dia útil anterior: sem ela a viagem pode ser perdida.
    const contato = s.contacts.find((c) => c.companyId === stop.companyId && c.ativo !== false && c.whatsapp) ?? s.contacts.find((c) => c.companyId === stop.companyId);
    const texto = visitConfirmationText(contato?.nome, visitAt, s.users.find((u) => u.id === route.ownerId)?.short);
    const link = contato?.whatsapp ? `\nEnviar: https://wa.me/${canonicalWhatsApp(contato.whatsapp)}?text=${encodeURIComponent(texto)}` : "";
    s.addActivity({
      companyId: stop.companyId,
      ownerId: route.ownerId,
      tipo: "WhatsApp",
      titulo: `Confirmar visita: ${nome}`,
      descricao: `Mensagem pronta para ${contato?.nome ?? "o contato"}:\n"${texto}"${link}`,
      dueAt: confirmationDue(visitAt).toISOString(),
      prioridade: "Alta",
      origem: "regra",
    });
  });
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => {
      const me = () => get().currentUserId ?? DEFAULT_USER_ID;

      return {
        ...freshState(),

        // -------------------------------------------------------------------
        login: (userId) => set({ currentUserId: actorAlias.get(userId) ?? userId }),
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

        // -------------------------------------------------------------------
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
          const contacts: Contact[] = input.contacts.map((c) => ({ ...c, id: uid("ct"), companyId: id, whatsapp: storedWhatsApp(c.whatsapp) }));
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
                c.id === input.conversationId ? { ...c, companyId: id, contactId: contacts[0]?.id, contatoNome: contacts[0]?.nome ?? c.contatoNome } : c,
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
              interaction({ companyId: id, dealId, canal: "Sistema", autorId: actor, kind: "create", titulo: `Empresa cadastrada — origem: ${company.origem}`, conteudo: `Oportunidade criada em Lead desconhecido. Primeiro próximo passo: ${firstAct.titulo}.` }),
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
          await sendCommand({ command: "mergeCompany", existingId, company: input.company, contacts: input.contacts, firstActivity: input.firstActivity, actorId: me() });
          return existingId;
        },

        updateCompany: (id, patch, origem = "usuario") => {
          const s = get();
          const actor = origem === "ia" ? "ia" : me();
          const c = s.companies.find((x) => x.id === id);
          if (!c) return;
          if (patch.cnpj !== undefined) patch = { ...patch, cnpj: storedCNPJ(patch.cnpj) };
          if (patch.uf !== undefined) patch = { ...patch, regiao: regionForUf(patch.uf) || undefined };
          const same = (a: unknown, b: unknown) => (Array.isArray(a) || Array.isArray(b) ? JSON.stringify(a ?? []) === JSON.stringify(b ?? []) : a === b);
          const changed = (Object.keys(patch) as (keyof Company)[]).filter((k) => !same(patch[k], c[k]));
          if (!changed.length) return;
          const entries = changed
            .filter((k) => FIELD_LABELS[k])
            .map((k) =>
              auditEntry({
                autorId: actor, origem, entidade: "Empresa", entidadeId: id, companyId: id, campo: FIELD_LABELS[k]!,
                de: fmtField(k, c[k], s.users, s.companies), para: fmtField(k, patch[k], s.users, s.companies),
              }),
            );
          set({
            companies: s.companies.map((x) => (x.id === id ? { ...x, ...patch, updatedAt: nowIso() } : x)),
            deals: patch.ownerId ? s.deals.map((d) => (d.companyId === id && d.status === "aberta" ? { ...d, ownerId: patch.ownerId! } : d)) : s.deals,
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
            interactions: [interaction({ companyId: c.companyId, canal: "Sistema", autorId: me(), kind: "contact", titulo: `Contato adicionado: ${c.nome}`, conteudo: `${c.cargo} · ${c.papel}` }), ...s.interactions],
            audit: [auditEntry({ autorId: me(), origem: "usuario", entidade: "Contato", entidadeId: id, companyId: c.companyId, campo: "criado", para: c.nome }), ...s.audit],
          });
          pushMutation({ action: "addContact", contact, actorId: me() });
          queueAdvance(get, s.deals.find((d) => d.companyId === c.companyId && d.status === "aberta")?.id);
          return id;
        },

        // -------------------------------------------------------------------
        addActivity: (a) => {
          const s = get();
          const id = uid("a");
          const deal = a.dealId ?? s.deals.find((d) => d.companyId === a.companyId && d.status === "aberta")?.id;
          const company = s.companies.find((c) => c.id === a.companyId);
          const act: Activity = {
            id, status: "pendente", origem: "manual", prioridade: "Média", createdAt: nowIso(), ownerId: company?.ownerId ?? me(), ...a, dealId: deal,
          };
          set({
            activities: [act, ...s.activities],
            audit: [auditEntry({ autorId: act.origem === "ia" ? "ia" : me(), origem: act.origem === "regra" ? "automacao" : act.origem === "ia" ? "ia" : "usuario", entidade: "Atividade", entidadeId: id, companyId: a.companyId, campo: "criada", para: act.titulo }), ...s.audit],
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
          let activities = s.activities.map((x) => (x.id === id ? { ...x, status: "concluida" as const, completedAt: now, resultado } : x));
          const entries = [auditEntry({ autorId: me(), origem: "usuario", entidade: "Atividade", entidadeId: id, companyId: a.companyId, campo: "status", de: "pendente", para: "concluída" })];
          if (next) {
            nextId = uid("a");
            const n: Activity = {
              id: nextId, status: "pendente", origem: "manual", prioridade: "Média", createdAt: now, ownerId: a.ownerId, dealId: a.dealId, ...next,
            };
            activities = [n, ...activities.map((x) => (x.id === id ? { ...x, nextActivityId: nextId } : x))];
            entries.unshift(auditEntry({ autorId: n.origem === "ia" ? "ia" : me(), origem: n.origem === "ia" ? "ia" : "usuario", entidade: "Atividade", entidadeId: nextId, companyId: a.companyId, campo: "próximo passo", para: n.titulo }));
          }
          set({ activities, audit: [...entries, ...s.audit] });
          return nextId;
        },

        rescheduleActivity: async (id, dueAt) => {
          await sendCommand({ command: "reschedule", activityId: id, dueAt, actorId: me() });
        },

        // -------------------------------------------------------------------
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
          if (!company || company.status !== "ativa" || deal.status !== "aberta" || toIdx !== fromIdx+1 || to.terminal)
            throw new Error("Selecione a próxima etapa de uma oportunidade ativa.");
          if (missingCriteria(s, { ...deal, checklist:checks }, company).length) throw new Error("Confira os critérios pendentes.");
          if (USE_SUPABASE) {
            await postMutate({ action:"moveDeal", dealId, toStageId, expectedAt:deal.stageEnteredAt, checks, nota, tarefas:opts.tarefas });
            await refreshCrm();
            if (get().deals.find(d => d.id === dealId)?.stageId !== toStageId) throw new Error("Atualize o funil para conferir a etapa gravada.");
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
            id: uid("a"), status: "pendente", origem: "regra", prioridade: "Média", createdAt: now, ownerId: deal.ownerId, dealId, ...t,
          }));
          const dependents = s.companies.filter((c) => c.influenciadoraId === company.id);
          const depInteractions = dependents.map((d) =>
            interaction({ companyId: d.id, canal: "IA", autorId: "ia", kind: "ai", titulo: `Conta influenciadora avançou: ${company.nome}`, conteudo: `${company.nome} passou de ${from.nome} para ${to.nome}. Condição desta conta: ${d.condicaoDependencia ?? "—"} Reavalie a estratégia.` }),
          );
          const depNotifs: Notification[] = dependents.map((d) => ({
            id: uid("n"), userId: d.ownerId, at: now, lida: false, tipo: "alerta", titulo: `Conta influenciadora avançou`,
            texto: `${company.nome} foi para ${to.nome}. Isso afeta ${d.nome}.`, link: `/empresas/${d.id}`,
          }));
          set({
            deals: s.deals.map((d) => (d.id === dealId ? updated : d)),
            activities: [...newActs, ...s.activities],
            interactions: [
              ...depInteractions,
              interaction({ companyId: deal.companyId, dealId, canal: "Sistema", autorId: actor, kind: "stage", titulo: `Etapa alterada: ${from.nome} → ${to.nome}`, conteudo: nota }),
              ...s.interactions,
            ],
            notifications: [...depNotifs, ...s.notifications],
            audit: [
              auditEntry({ autorId: actor, origem: opts.origem ?? "usuario", entidade: "Oportunidade", entidadeId: dealId, companyId: deal.companyId, campo: "etapa", de: from.nome, para: to.nome }),
              ...newlyChecked.map(([k]) =>
                auditEntry({ autorId: actor, origem: opts.origem ?? "usuario", entidade: "Oportunidade", entidadeId: dealId, companyId: deal.companyId, campo: `critério: ${allCriteria.find((c) => c.id === k)?.label ?? k}`, de: "pendente", para: "cumprido" }),
              ),
              ...newActs.map((a) => auditEntry({ autorId: "sistema", origem: "automacao", entidade: "Atividade", entidadeId: a.id, companyId: deal.companyId, campo: "criada pela regra da etapa", para: a.titulo })),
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
            const ts = willContinue && s.activities.some(a => a.companyId === company.id && a.status === "pendente") ? [] : next.tarefas;
            await get().moveDeal(dealId, next.id, {
              origem: opts.origem,
              tarefas: ts.map((t) => ({ companyId: company.id, dealId, titulo: t.titulo, tipo: t.tipo, dueAt: relUtil(t.prazoDias, 10), ownerId: deal.ownerId, origem: "regra" as const })),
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
                auditEntry({ autorId: origem === "ia" ? "ia" : me(), origem, entidade: "Oportunidade", entidadeId: dealId, companyId: deal.companyId, campo: `critério: ${allCriteria.find((c) => c.id === k)?.label ?? k}`, de: v ? "pendente" : "cumprido", para: v ? "cumprido" : "pendente" }),
              ),
              ...s.audit,
            ],
          });
          queueAdvance(get, dealId);
        },

        winDeal: async (dealId, { valor, obs }) => {
          const r = await sendCommand<{ recurrence_id: string; activity_id: string }>({ command: "winDeal", dealId, valor, obs, actorId: me() });
          return { recurrenceDealId: r.recurrence_id, posVendaId: r.activity_id };
        },

        loseDeal: async (dealId, { motivo, obs }) => {
          await sendCommand({ command: "loseDeal", dealId, motivo, obs, actorId: me() });
        },

        setStandby: async (companyId, sb) => {
          await sendCommand({ command: "setStandby", companyId, motivo: sb.motivo, condicao: sb.condicao, reavaliacao: sb.reavaliacao, responsavelId: sb.responsavelId, actorId: me() });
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
          await sendCommand({ command: "addInteraction", companyId: i.companyId, dealId: i.dealId, canal: i.canal, kind: i.kind, titulo: i.titulo, conteudo: i.conteudo, autorId: i.autorId });
        },

        // -------------------------------------------------------------------
        sendMessage: (convId, text, opts = {}) => {
          const s = get();
          const m: Message = { id: uid("m"), from: opts.nota ? "nota" : "tawper", text, at: nowIso(), autorId: me(), attachment: opts.attachment };
          set({ conversations: s.conversations.map((c) => (c.id === convId ? { ...c, messages: [...c.messages, m], lastAt: m.at } : c)) });
        },

        receiveMessage: (convId, text) => {
          const s = get();
          const m: Message = { id: uid("m"), from: "cliente", text, at: nowIso() };
          set({ conversations: s.conversations.map((c) => (c.id === convId ? { ...c, messages: [...c.messages, m], lastAt: m.at, unread: c.unread + 1 } : c)) });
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
                    companyId: conv.companyId, canal: "IA", autorId: "ia", kind: "ai", titulo: `Resumo da conversa com ${conv.contatoNome}`,
                    conteudo: `Assunto: ${summary.assunto}. Necessidade: ${summary.necessidade}${summary.compromissosCliente.length ? ` Compromisso do cliente: ${summary.compromissosCliente.join("; ")}.` : ""} Próximo passo sugerido: ${summary.proximoPasso}.`,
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
            id, companyId, contactId, contatoNome: contact.nome, telefone: storedWhatsApp(contact.whatsapp) ?? contact.whatsapp ?? "—", ownerId: company.ownerId, messages: [], unread: 0, lastAt: nowIso(),
          };
          set({ conversations: [conv, ...s.conversations] });
          return id;
        },

        // -------------------------------------------------------------------
        saveStrategy: async (companyId, data, origem = "manual") => {
          await sendCommand({ command: "saveStrategy", companyId, data, origem, actorId: me() });
        },

        addSuggestion: (sg) => {
          const s = get();
          const id = uid("s");
          set({
            suggestions: [{ ...sg, id, createdAt: nowIso(), status: "pendente" }, ...s.suggestions.filter((x) => !(x.companyId === sg.companyId && x.status === "pendente" && x.tipo === sg.tipo))],
            audit: [auditEntry({ autorId: "ia", origem: "ia", entidade: "Sugestão", entidadeId: id, companyId: sg.companyId, campo: "sugestão gerada", para: sg.titulo }), ...s.audit],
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
            audit: [auditEntry({ autorId: actor, origem: "usuario", entidade: "Sugestão", entidadeId: id, companyId: sg.companyId, campo: "decisão humana", de: "pendente", para: decision }), ...s.audit],
          });
          if (decision === "aprovada" && sg.detalhes) {
            const d = sg.detalhes;
            get()
              .saveStrategy(sg.companyId, {
                objetivo: d.objetivo, diagnostico: d.diagnostico, barreira: d.barreira, estrategia: d.estrategia, resultadoEsperado: d.resultadoEsperado, proximaRevisao: rel(14),
              }, "ia-aprovada")
              .catch((e) => reportError(e, "Não foi possível salvar a estratégia"));
            if (opts.criarAcoes) {
              const company = get().companies.find((c) => c.id === sg.companyId);
              d.acoes.forEach((a, i) =>
                get().addActivity({ companyId: sg.companyId, tipo: a.tipo, titulo: a.titulo, dueAt: relUtil(a.prazoDias, 9 + i), prioridade: i === 0 ? "Alta" : "Média", origem: "ia", ownerId: company?.ownerId }),
              );
            }
          }
        },

        // -------------------------------------------------------------------
        upsertQuote: (q) => {
          set((s) => ({ quotes: [q, ...s.quotes.filter((x) => x.id !== q.id)].sort((x, y) => y.createdAt.localeCompare(x.createdAt)) }));
        },

        afterQuoteSent: (q) => {
          const s = get();
          const actor = me();
          const now = q.enviadoEm ?? nowIso();
          const { total } = quoteTotals(q.itens, q.desconto);
          const company = s.companies.find((c) => c.id === q.companyId);
          const via = q.enviadoPara?.via === "manual" ? "fora do sistema" : "pelo WhatsApp";
          const followId = get().addActivity({
            companyId: q.companyId, dealId: q.dealId, ownerId: company?.ownerId, tipo: "WhatsApp", titulo: `Follow-up do orçamento ${q.numero}`,
            dueAt: relUtil(3, 10), prioridade: "Média", origem: "regra",
          });
          const follow = get().activities.find((a) => a.id === followId);
          set({
            deals: get().deals.map((d) => (d.id === q.dealId ? { ...d, valor: Math.round(total), checklist: { ...d.checklist, orcamento_enviado: true } } : d)),
            interactions: [
              interaction({ companyId: q.companyId, dealId: q.dealId, canal: "WhatsApp", autorId: actor, kind: "quote", titulo: `Orçamento ${q.numero} enviado — ${money(total)}`, conteudo: `${q.itens.length} itens · ${q.condicao} · validade ${q.validadeDias} dias. Enviado ${via}.${follow ? ` Follow-up agendado para ${fmtDateShort(follow.dueAt)}.` : ""}` }),
              ...get().interactions,
            ],
            audit: [auditEntry({ autorId: actor, origem: "usuario", entidade: "Orçamento", entidadeId: q.id, companyId: q.companyId, campo: "status", de: "rascunho", para: `enviado (${now.slice(0, 10)})` }), ...get().audit],
          });
          queueAdvance(get, q.dealId);
        },

        // -------------------------------------------------------------------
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
              { id: uid("n"), userId: toUserId, at: nowIso(), lida: false, tipo: "cobranca", deId: actor, titulo: `${from?.short ?? "Gestor"} comentou em ${company?.nome ?? "uma conta"}`, texto, link: `/empresas/${companyId}` },
              ...s.notifications,
            ],
            interactions: [interaction({ companyId, canal: "Nota", autorId: actor, kind: "cobranca", titulo: "Comentário do gestor", conteudo: texto }), ...s.interactions],
            audit: [auditEntry({ autorId: actor, origem: "usuario", entidade: "Comentário", entidadeId: companyId, companyId, campo: "cobrança", para: texto }), ...s.audit],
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
          if (USE_SUPABASE) return commitRoute({ action: "saveRoute", id: input.requestId, ownerId, route: { ...input, descricao } });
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
          if (USE_SUPABASE) { await commitRoute({ action: "confirmRoute", id: routeId }); return; }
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
          if (USE_SUPABASE) { await commitRoute({ action: "deleteRoute", id: routeId }); return; }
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
    },
    {
      name: STORAGE_KEY,
      version: DATA_VERSION,
      storage: createJSONStorage(() => (USE_SUPABASE ? memoryStorage : localStorage)),
      partialize: (s) => {
        const out: Record<string, unknown> = {};
        Object.entries(s).forEach(([k, v]) => {
          if (typeof v !== "function") out[k] = v;
        });
        return out as unknown as AppState;
      },
      migrate: () => freshState() as unknown as AppState,
      onRehydrateStorage: () => (state) => {
        if (state?.config) applyStageRules(state.config.stageRules);
      },
    },
  ),
);

/** Voltar etapa não existe: só o aviso, sem abrir tela nenhuma. */
export function warnNoBack(dealId: string) {
  const s = useStore.getState();
  const deal = s.deals.find((d) => d.id === dealId);
  const company = deal && s.companies.find((c) => c.id === deal.companyId);
  const etapa = deal ? getStage(deal.funnel, deal.stageId).nome : "esta etapa";
  useUI.getState().toast(`Você já chegou em ${etapa} com ${company?.nome ?? "este cliente"}`, {
    tone: "warn",
    sub: "Não é possível voltar etapas. Só um cliente perdido e reaberto recomeça, em Qualificação.",
  });
}

export function useCurrentUser() {
  return useStore((s) => s.users.find((u) => u.id === (s.currentUserId ?? DEFAULT_USER_ID)) ?? s.users[0]);
}
