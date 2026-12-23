import type { AppConfig } from "../config";
import type {
  Activity,
  ActivityType,
  AISuggestion,
  AuditEntry,
  Company,
  Contact,
  ConversationSummary,
  Deal,
  DemoData,
  Interaction,
  Message,
  Prioridade,
  Quote,
  RouteStop,
  Standby,
  Strategy,
} from "../types";

export const STORAGE_KEY = "tawper-os-demo";

// Sem tela de login: a demo já abre como o gestor (Murilo). O seletor no topo troca de perfil.
export const DEFAULT_USER_ID = "u-murilo";

export const USE_SUPABASE = process.env.NEXT_PUBLIC_TAWPER_USE_SUPABASE === "true";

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

export interface Session {
  currentUserId: string | null;
  /** Regras de etapa e de atividade, metas e lembretes (Configurações). */
  config: AppConfig;
}

export interface Actions {
  login: (userId: string) => void;
  logout: () => void;
  hydrateCrm: (snapshot: Partial<DemoData>) => void;
  /** Grava uma parte da configuração (no banco quando ligado) e aplica na hora. */
  saveConfig: <K extends "stageRules" | "activityRules" | "goals" | "proposalStandard" | "remindersEnabled" | "weeklyReportEnabled" | "carteira">(
    key: K,
    value: AppConfig[K],
    revision?: string | null,
  ) => Promise<void>;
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

  saveStrategy: (
    companyId: string,
    data: Pick<Strategy, "objetivo" | "diagnostico" | "barreira" | "estrategia" | "resultadoEsperado" | "proximaRevisao">,
    origem?: Strategy["origem"],
  ) => Promise<void>;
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

export type StoreSet = (
  partial: Partial<AppState> | ((state: AppState) => Partial<AppState>),
) => void;

export type StoreGet = () => AppState;
